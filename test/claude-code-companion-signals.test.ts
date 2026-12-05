import { expect, test } from "bun:test";
import { attentionFacts } from "../hooks/attention.ts";
import { register } from "../hooks/register.tsx";
import { diffAttention, signalSettings, statusSummary } from "../hooks/signals.ts";
import type { Reading } from "../hooks/status.ts";

const root = "/fixture/project with spaces";
const enabled = { statusLine: "summary", notify: "attention", ahubPath: "/fixture/bin/hub executable" };
const reading: Reading = {
  state: "partial", fetchedAt: 100, version: "0.52.0",
  peers: [{ id: "codex", state: "paused", attached: true, needsReview: 2, budgetPaused: true }],
  tasks: [{ state: "in_review", count: 3 }],
  permission: { until: 500, peer: "codex" },
};

test("settings default to off and summaries require fresh readings", () => {
  expect(signalSettings({ statusLine: "invalid", notify: "invalid" })).toEqual({ statusLine: "off", notify: "off", ahubPath: "" });
  expect(signalSettings(enabled)).toEqual(enabled);
  expect(statusSummary(reading, 100)).toBe("ahub 0.52.0 · 1/1 peers · 3 review · 2 held");
  expect(statusSummary(reading, 60101)).toBeUndefined();
  expect(statusSummary({ ...reading, state: "binding" }, 100)).toBeUndefined();
  expect(statusSummary({ ...reading, peers: undefined, tasks: undefined }, 100)).toContain("?/? peers");
});

test("notification edges reuse the attention band facts and their exact command", () => {
  const current = attentionFacts(reading, root, 100);
  expect([...current.keys()]).toEqual(["held:codex", "budget:codex", "permission"]);
  expect([...current.values()].every(text => text.endsWith(`Terminal: ahub --project '${root}' console`))).toBe(true);
  expect(diffAttention(new Set(current.keys()), current)).toEqual({ raised: [], cleared: [] });
  expect(diffAttention(new Set(current.keys()), attentionFacts(reading, root, 500)).cleared).toEqual(["permission"]);
});

function fixture(options: Record<string, string>) {
  type Handler = (host: any, event: any, next: (event: any) => any) => any;
  const hooks = new Map<string, Handler>();
  register(((name: string, matcher: any, handler?: Handler) => {
    hooks.set(matcher?.component ?? name, handler ?? matcher);
  }) as Parameters<typeof register>[0], options);
  const argv: string[][] = [], statuses: (string | undefined)[] = [], raised: string[] = [], cleared: string[] = [];
  let value: Reading | undefined;
  let payload: unknown = { cwd: root, projectId: "fixture", version: "0.52.0", peers: { codex: { state: "idle", attached: true, needsReview: 1 } }, tasks: { in_review: 1 } };
  const host = {
    command: { register: async () => {} },
    session: { root: async () => root },
    fs: { stat: async () => ({ kind: "dir", realPath: root }) },
    process: { run: async (args: string[]) => {
      argv.push(args);
      return { stdout: JSON.stringify(payload), stderr: "", exitCode: 0 };
    } },
    state: { get: async () => ({ value }), set: async (_ref: unknown, next: Reading) => { value = next; } },
    ui: {
      panes: async () => [{ id: "agent-hub", isPlaced: false }],
      status: async (text: string | undefined) => { statuses.push(text); },
      notify: async (_text: string, { key }: { key: string }) => { raised.push(key); },
      cancelNotify: async (key: string) => { cleared.push(key); },
    },
  };
  return {
    invoke: (name: string, event: unknown = {}) => hooks.get(name)!(host, event, () => undefined),
    argv, statuses, raised, cleared,
    reading: () => value,
    replace: (next: unknown) => { payload = next; },
    age: () => { if (value?.fetchedAt !== undefined) value.fetchedAt -= 61000; },
  };
}

test("registered signals neither reread nor cancel on stale or refused data", async () => {
  const originalNow = Date.now;
  let now = 100000;
  try {
    Date.now = () => now;
    const host = fixture(enabled);
    await host.invoke("session.start");
    expect(host.argv).toEqual([[enabled.ahubPath, "--project", root, "status", "--json"]]);
    expect(host.statuses.at(-1)).toBe("ahub 0.52.0 · 1/1 peers · 1 review · 1 held");
    expect(host.raised).toEqual(["held:codex"]);
    now += 1000;
    await host.invoke("turn.complete");
    expect(host.raised).toEqual(["held:codex"]);
    host.age();
    await host.invoke("AbovePrompt", { surface: "terminal", props: { hasSurvey: false } });
    expect(host.statuses.at(-1)).toBeUndefined();
    expect(host.argv).toHaveLength(2);
    expect(host.cleared).toEqual([]);
    host.replace({ cwd: "/wrong" });
    now += 1000;
    await host.invoke("turn.complete");
    expect(host.reading()?.state).toBe("binding");
    expect(host.statuses.at(-1)).toBeUndefined();
    expect(host.cleared).toEqual([]);
    host.replace({ cwd: root, projectId: "fixture", version: "0.52.0", peers: {}, tasks: { in_review: 0 } });
    now += 1000;
    await host.invoke("turn.complete");
    expect(host.cleared).toEqual(["held:codex"]);
    expect(host.argv).toHaveLength(4);
    expect(host.statuses.at(-1)).toContain("0/0 peers");
    await host.invoke("session.end", { reason: "exit" });
    expect(host.statuses.at(-1)).toBeUndefined();
  } finally { Date.now = originalNow; }
});

test("invalid executable settings refuse before spawning", async () => {
  for (const ahubPath of ["bin/hub", "/fixture/hub\n", "/" + "x".repeat(1024)]) {
    const host = fixture({ ahubPath });
    await host.invoke("session.start");
    expect(host.argv).toEqual([]);
    expect(host.reading()?.state).toBe("invalid_path");
  }
});

test("doctor reports settings without exposing the executable path and preserves live placement", async () => {
  for (const [settings, expected] of [[{}, "statusLine off, notify off, ahubPath unset"], [enabled, "statusLine summary, notify attention, ahubPath set"]] as const) {
    const host = fixture(settings);
    const { text } = await host.invoke("command.run", { args: "doctor", origin: { kind: "composer" } });
    expect(text).toContain(`Settings: ${expected}.`);
    expect(text).toContain("Pane: not shown: it waits undrawn");
    expect(text).not.toContain(enabled.ahubPath);
    expect(host.argv).toHaveLength(1);
  }
});
