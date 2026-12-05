import { expect, test } from "bun:test";
import { attentionLines } from "../hooks/attention.ts";
import { LIMITS, paneRows, parse, projectReading } from "../hooks/status.ts";

// #10: the module's own cost, measured on the source with a fake host. Budgets are many times the measured figures
// (PRINCIPLES.md records them): they catch a change of kind (a quadratic scan, work added to every tool call), not of degree; extra reads are the
// status tests' to catch, since the fake host here has no process API. Not a native
// receipt, and not the host's or the ahub process's share.
const root = "/fixture/cost root";
const binding = { root, projectId: "p_cost" };
function boundedStatus(): string {
  const peers = Object.fromEntries(Array.from({ length: LIMITS.maxRows }, (_, i) => [`peer${i}`, { state: ["idle", "busy", "paused", "offline"][i % 4], queued: i % 7, attached: i % 3 > 0, needsReview: i % 5 === 0 ? 1 : 0, paused: i % 4 === 2 ? "budget: x" : undefined, context: { used: (i % 100) / 100, freshness: "fresh" } }]));
  const base = { cwd: root, projectId: binding.projectId, version: "0.52.0", peers, tasks: { in_review: 3, in_progress: 5 }, needs: { first: { kind: "approval", level: "act", until: Date.now() + 60000, peer: "peer0" } } };
  // Pad to exactly the byte limit: measure with an empty padding field, then fill the remainder with ASCII.
  const size = new TextEncoder().encode(JSON.stringify({ ...base, padding: "" })).length;
  return JSON.stringify({ ...base, padding: "x".repeat(LIMITS.maxOutputBytes - size) });
}
function measure(title: string, budgetMs: number, iterations: number, body: () => unknown | Promise<unknown>, setup?: () => Promise<void>) {
  test(title, async () => {
    // A case with a setup gets it again before every run, so each timed run starts from the same history.
    await setup?.();
    for (let i = 0; i < iterations; i++) await body(); // warm-up
    const runs: number[] = [];
    for (let run = 0; run < 3; run++) {
      await setup?.();
      const start = performance.now();
      for (let i = 0; i < iterations; i++) await body();
      runs.push((performance.now() - start) / iterations);
    }
    const figure = Math.max(...runs);
    console.log(`COST ${title}: ${figure.toFixed(4)} ms (budget ${budgetMs} ms)`);
    expect(figure, `${title}: measured ${figure.toFixed(4)} ms. A change of kind, not noise: find the regression, or re-measure with bun test test/cost.test.ts and update the figures and budget in PRINCIPLES.md`).toBeLessThan(budgetMs);
  });
}

const raw = boundedStatus();
// Render cases draw at the reading's own time, so the fixture never ages into a stale reading mid-run.
const at = Date.now(), reading = projectReading(parse(raw), binding, at);
test("the bounded payload is at the byte and row limits", () => {
  expect(new TextEncoder().encode(raw).length).toBeLessThanOrEqual(LIMITS.maxOutputBytes);
  expect(new TextEncoder().encode(raw).length).toBeGreaterThan(LIMITS.maxOutputBytes - 64);
  expect(reading.peers).toHaveLength(LIMITS.maxRows);
});
measure("cost: parse and project a 262144-byte, 256-peer status stays within 20 ms", 20, 20, () => projectReading(parse(raw), binding, Date.now()));
measure("cost: pane rows for 256 peers stay within 5 ms", 5, 50, () => paneRows(reading, at, root));
measure("cost: attention lines for 256 peers stay within 5 ms", 5, 50, () => attentionLines(reading, root, at));

// Each tool-call case registers its own module instance, so the 300-call history belongs to the second case only.
async function toolHook() {
  const { register } = await import(`../hooks/register.tsx?instance=${Math.random()}`);
  type Handler = (host: unknown, event: any, next: (event: any) => Promise<any>) => Promise<any>;
  let tool: Handler | undefined;
  register((name: string, matcher: unknown, handler?: Handler) => { if (name === "tool.call") tool = (handler ?? matcher) as Handler; }, {});
  const result = { result: "unchanged" };
  return () => tool!({}, { tool: "Read", tool_use_id: "toolu_cost" }, async () => result);
}
let fresh: () => Promise<unknown> = async () => {}, used: () => Promise<unknown> = async () => {};
measure("cost: non-hub tool calls average within 1 ms over the first 200 on a freshly registered hook", 1, 200, () => fresh(), async () => { fresh = await toolHook(); });
measure("cost: non-hub tool calls average within 1 ms over the 200 after 300 earlier calls", 1, 200, () => used(), async () => { used = await toolHook(); for (let i = 0; i < 300; i++) await used(); });
