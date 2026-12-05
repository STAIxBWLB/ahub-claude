import { expect, test } from "bun:test";
import { attentionLines } from "../hooks/attention.ts";
import { LIMITS, paneRows, parse, projectReading } from "../hooks/status.ts";

// #10: the module's own cost, measured on the source with a fake host. Budgets are many times the measured figures
// (PRINCIPLES.md records them): they catch a change of kind (a quadratic scan, a second read), not of degree. Not a native
// receipt, and not the host's or the ahub process's share.
const root = "/fixture/cost root";
const binding = { root, projectId: "p_cost" };
function boundedStatus(): string {
  const peers = Object.fromEntries(Array.from({ length: LIMITS.maxRows }, (_, i) => [`peer${i}`, { state: ["idle", "busy", "paused", "offline"][i % 4], queued: i % 7, attached: i % 3 > 0, needsReview: i % 5 === 0 ? 1 : 0, paused: i % 4 === 2 ? "budget: x" : undefined, context: { used: (i % 100) / 100, freshness: "fresh" } }]));
  const base = { cwd: root, projectId: binding.projectId, version: "0.52.0", peers, tasks: { in_review: 3, in_progress: 5 }, needs: { first: { kind: "approval", level: "act", until: Date.now() + 60000, peer: "peer0" } } };
  const size = new TextEncoder().encode(JSON.stringify(base)).length;
  return JSON.stringify({ ...base, padding: "x".repeat(LIMITS.maxOutputBytes - size - 20) });
}
function measure(name: string, budgetMs: number, iterations: number, body: () => unknown | Promise<unknown>) {
  test(`cost: ${name} stays within ${budgetMs} ms`, async () => {
    for (let i = 0; i < iterations; i++) await body(); // warm-up
    const runs: number[] = [];
    for (let run = 0; run < 3; run++) {
      const start = performance.now();
      for (let i = 0; i < iterations; i++) await body();
      runs.push((performance.now() - start) / iterations);
    }
    const figure = Math.max(...runs);
    console.log(`COST ${name} ${figure.toFixed(4)} ms (budget ${budgetMs} ms)`);
    expect(figure).toBeLessThan(budgetMs);
  });
}

const raw = boundedStatus();
const reading = projectReading(parse(raw), binding, Date.now());
test("the bounded payload is at the byte and row limits", () => {
  expect(new TextEncoder().encode(raw).length).toBeLessThanOrEqual(LIMITS.maxOutputBytes);
  expect(new TextEncoder().encode(raw).length).toBeGreaterThan(LIMITS.maxOutputBytes - 64);
  expect(reading.peers).toHaveLength(LIMITS.maxRows);
});
measure("parse and project a 262144-byte, 256-peer status", 20, 20, () => projectReading(parse(raw), binding, Date.now()));
measure("pane rows for 256 peers", 5, 50, () => paneRows(reading, Date.now(), root));
measure("attention lines for 256 peers", 5, 50, () => attentionLines(reading, root, Date.now()));

async function toolHook() {
  const { register } = await import("../hooks/register.tsx");
  type Handler = (host: unknown, event: any, next: (event: any) => Promise<any>) => Promise<any>;
  let tool: Handler | undefined;
  register((name: string, matcher: unknown, handler?: Handler) => { if (name === "tool.call") tool = (handler ?? matcher) as Handler; }, {});
  const result = { result: "unchanged" };
  return () => tool!({}, { tool: "Read", tool_use_id: "toolu_cost" }, async () => result);
}
const call = await toolHook();
measure("one non-hub tool call through the registered hook", 1, 200, call);
for (let i = 0; i < 300; i++) await call();
measure("one non-hub tool call after 300 calls", 1, 200, call);
