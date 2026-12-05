import { expect, test } from "bun:test";
import { attentionFacts, attentionLines } from "../hooks/attention.ts";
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

test("notification edges reuse proven facts while the band retains its exact command", () => {
  const current = attentionFacts(reading, root, 100);
  expect([...current.keys()]).toEqual(["held:codex", "budget:codex", "permission"]);
  expect(attentionLines(reading, root, 100).every(text => text.endsWith(`Terminal: ahub --project '${root}' console`))).toBe(true);
  expect(diffAttention(new Set(current.keys()), current)).toEqual({ raised: [], cleared: [] });
  expect(diffAttention(new Set(current.keys()), attentionFacts(reading, root, 500)).cleared).toEqual(["permission"]);
});

function fixture(options: Record<string, string>, send: () => boolean | Promise<boolean> = () => true, cancel: () => boolean | Promise<boolean> = () => true) {
  type Handler = (host: any, event: any, next: (event: any) => any) => any;
  const hooks = new Map<string, Handler>();
  function reload(nextOptions: Record<string, string>) {
    hooks.clear();
    register(((name: string, matcher: any, handler?: Handler) => {
      hooks.set(matcher?.component ?? name, handler ?? matcher);
    }) as Parameters<typeof register>[0], nextOptions);
  }
  reload(options);
  const argv: string[][] = [], statuses: (string | undefined)[] = [], raised: string[] = [], cleared: string[] = [];
  const messages: string[] = [];
  const values = new Map<string, unknown>();
  let processGate: Promise<void> | undefined;
  let processError: Error | undefined, drawing = false, refuseSignals = false, statusGate: Promise<void> | undefined;
  const writes: string[] = [];
  let payload: unknown = { cwd: root, projectId: "fixture", version: "0.52.0", peers: { codex: { state: "idle", attached: true, needsReview: 1 } }, tasks: { in_review: 1 } };
  const host = {
    command: { register: async () => {} },
    session: { root: async () => root },
    fs: { stat: async () => ({ kind: "dir", realPath: root }) },
    process: { run: async (args: string[]) => {
      argv.push(args);
      await processGate;
      if (processError) throw processError;
      return { stdout: JSON.stringify(payload), stderr: "", exitCode: 0 };
    } },
    state: { get: async ({ key }: { key: string }) => ({ value: structuredClone(values.get(key)) }), set: async ({ key }: { key: string }, next: unknown) => {
      // The host refuses $.state.set while a ui.render hook draws.
      if (drawing) { writes.push(`refused ${key}`); throw new Error("refused while drawing"); }
      if (key === "signals" && refuseSignals) throw new Error("write refused");
      writes.push(key); values.set(key, structuredClone(next));
    } },
    ui: {
      panes: async () => [{ id: "agent-hub", isPlaced: false }],
      status: async (text: string | undefined) => { statuses.push(text); await statusGate; },
      notify: async (text: string, { key }: { key: string }) => { raised.push(key); messages.push(text); return { isSent: await send() }; },
      cancelNotify: async (key: string) => { cleared.push(key); return { isSent: await cancel() }; },
    },
  };
  return {
    invoke: async (name: string, event: unknown = {}) => {
      drawing = name === "AbovePrompt";
      try { return await hooks.get(name)!(host, event, () => undefined); } finally { drawing = false; }
    },
    // Signals run after the hook returns; one macrotask lets the fake host's settled effects finish.
    settle: () => new Promise(resolve => setTimeout(resolve, 0)),
    argv, statuses, raised, cleared, messages, writes,
    refuseSignals: (refuse: boolean) => { refuseSignals = refuse; },
    holdStatus: (gate: Promise<void> | undefined) => { statusGate = gate; },
    holdProcess: (gate: Promise<void> | undefined) => { processGate = gate; },
    reload,
    failProcess: (error: Error) => { processError = error; },
    reading: () => values.get("reading") as Reading | undefined,
    replace: (next: unknown) => { payload = next; },
    age: () => { const value = values.get("reading") as Reading | undefined; if (value?.fetchedAt !== undefined) value.fetchedAt -= 61000; },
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
    await host.invoke("session.end", { reason: "exit" }); await host.settle();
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

test("notification text has no project folder and clear or exit cancels sent keys", async () => {
  for (const reason of ["clear", "exit"]) {
    const host = fixture(enabled);
    await host.invoke("session.start");
    expect(host.messages).toEqual(["Held deliveries need review. Run /hub console."]);
    expect(host.messages[0]).not.toContain(root);
    await host.invoke("session.end", { reason }); await host.settle();
    expect(host.cleared).toEqual(["held:codex"]);
  }
});

test("a notification sent during session exit is cancelled when the send completes", async () => {
  let finish!: (sent: boolean) => void;
  let entered!: () => void;
  const enteredSend = new Promise<void>(resolve => { entered = resolve; });
  const result = new Promise<boolean>(resolve => { finish = resolve; });
  const host = fixture(enabled, () => { entered(); return result; });
  const starting = host.invoke("session.start");
  await enteredSend;
  await host.invoke("session.end", { reason: "exit" }); await host.settle();
  finish(true);
  await starting;
  await host.settle();
  expect(host.cleared).toEqual(["held:codex"]);
});

test("a send no host took is not repeated: the person's Notification hooks already ran", async () => {
  const originalNow = Date.now;
  let now = 100000;
  try {
    Date.now = () => now;
    for (const send of [() => false, () => { throw new Error("write failed"); }]) {
      const host = fixture(enabled, send);
      await host.invoke("session.start"); await host.settle();
      now += 1000;
      await host.invoke("turn.complete"); await host.settle();
      expect(host.raised).toEqual(["held:codex"]);
    }
  } finally { Date.now = originalNow; }
});

test("configuration reload retains sent signals and turning both settings off clears them", async () => {
  const host = fixture(enabled);
  await host.invoke("session.start"); await host.settle();
  host.reload(enabled);
  await host.invoke("session.start"); await host.settle();
  expect(host.raised).toEqual(["held:codex"]);
  // A reload is a settings change: its session.start applies the settings to the fresh reading and reads nothing.
  expect(host.argv).toHaveLength(1);
  host.reload({});
  const before = host.argv.length;
  await host.invoke("AbovePrompt", { surface: "terminal", props: { hasSurvey: true } });
  expect(host.statuses.at(-1)).toBeUndefined();
  // The band only takes down the status line; the next event cancels, where the cancellation can be recorded.
  expect(host.cleared).toEqual([]);
  expect(host.argv).toHaveLength(before);
  await host.invoke("session.start"); await host.settle();
  expect(host.cleared).toEqual(["held:codex"]);
  host.reload(enabled);
  await host.invoke("session.start"); await host.settle();
  // Turned back on: the cancellation was recorded, so the unchanged fact is raised again.
  expect(host.raised).toEqual(["held:codex", "held:codex"]);
});

test("partial evidence preserves sent keys; a cancel no host takes still lets the fact rise again", async () => {
  const clock = Date.now;
  let now = 100000;
  try {
    Date.now = () => now;
    // A terminal has no notification host: every cancel answers isSent false.
    const host = fixture(enabled, () => true, () => false);
    const base = { cwd: root, projectId: "fixture", version: "0.52.0", tasks: {} };
    const pending = () => ({ ...base, peers: { codex: { state: "paused", paused: "budget: retained", needsReview: 1 } }, needs: { first: { kind: "approval", level: "act", until: now + 10000 } } });
    host.replace(pending());
    await host.invoke("session.start"); await host.settle();
    expect(host.raised).toEqual(["held:codex", "budget:codex", "permission"]);
    for (const partial of [{ ...base }, { ...base, peers: { codex: { state: "paused", needsReview: "unknown" } }, needs: { first: { kind: "approval", level: "act" } } }]) {
      host.replace(partial);
      now += 1000;
      await host.invoke("turn.complete"); await host.settle();
      expect(host.cleared).toEqual([]);
    }
    // An expired first approval proves nothing about later ones: the permission notification stays.
    host.replace({ ...pending(), needs: { first: { kind: "approval", level: "act", until: now } } });
    now += 1000;
    await host.invoke("turn.complete"); await host.settle();
    expect(host.cleared).toEqual([]);
    // The contract omits needsReview when it is zero: an idle peer without it has cleared its held deliveries.
    host.replace({ ...base, peers: { codex: { state: "idle" } }, needs: {} });
    now += 1000;
    await host.invoke("turn.complete"); await host.settle();
    expect(host.cleared).toEqual(["held:codex", "budget:codex", "permission"]);
    host.replace(pending());
    now += 1000;
    await host.invoke("turn.complete"); await host.settle();
    expect(host.raised).toEqual(["held:codex", "budget:codex", "permission", "held:codex", "budget:codex", "permission"]);
  } finally { Date.now = clock; }
});

test("a notification that never settles does not hold the turn open", async () => {
  const clock = Date.now;
  let now = 100000;
  try {
    Date.now = () => now;
    const host = fixture(enabled, () => new Promise<boolean>(() => {}));
    await host.invoke("session.start");
    expect(host.raised).toEqual(["held:codex"]);
    now += 1000;
    expect(await host.invoke("turn.complete")).toBeUndefined();
    expect(host.argv).toHaveLength(2);
    expect(host.reading()?.fetchedAt).toBe(now);
  } finally { Date.now = clock; }
});

test("the summary counts a hub without reviews as 0 and a peer of unknown state as unknown", () => {
  expect(statusSummary({ ...reading, tasks: [] }, 100)).toContain("· 0 review ·");
  expect(statusSummary({ ...reading, peers: [...reading.peers!, { id: "x", state: "unknown", needsReview: 0 }] }, 100)).toContain("?/2 peers");
});

test("doctor points a missing configured executable back to ahubPath", async () => {
  const host = fixture(enabled);
  host.failProcess(Object.assign(new Error("executable not found"), { code: "ENOENT" }));
  const { text } = await host.invoke("command.run", { args: "doctor", origin: { kind: "composer" } });
  expect(host.reading()?.state).toBe("missing_path");
  expect(text).toContain("The ahubPath setting points to no executable.");
  expect(text).toContain("Correct ahubPath in the plugin configuration or clear it to use PATH.");
  expect(text).not.toContain(enabled.ahubPath);
});

// The rejection Claude Code 2.1.337 gives for a missing executable: no code, the cause only in the message (#30).
const hostError = (message: string) => Object.assign(new Error(message), { name: "HooksError" });
test("the host's own missing-executable rejection reads as missing_path or missing_cli; another one stays unknown", async () => {
  const configured = fixture(enabled);
  configured.failProcess(hostError(`agent-hub-companion: $.process.run(${enabled.ahubPath}) failed to start: ENOENT: no such file or directory, posix_spawn '${enabled.ahubPath}'`));
  expect((await configured.invoke("command.run", { args: "doctor", origin: { kind: "composer" } })).text).toContain("Executable setting: The ahubPath setting points to no executable.");
  expect(configured.reading()?.state).toBe("missing_path");
  const onPath = fixture({});
  onPath.failProcess(hostError('agent-hub-companion: $.process.run(ahub) failed to start: ENOENT: Executable not found in $PATH: "ahub"'));
  expect((await onPath.invoke("command.run", { args: "doctor", origin: { kind: "composer" } })).text).toContain("ahub executable: not found. Fix:");
  expect(onPath.reading()?.state).toBe("missing_cli");
  const other = fixture({});
  other.failProcess(hostError("agent-hub-companion: $.process.run(ahub) failed to start: EACCES: permission denied"));
  await other.invoke("command.run", { args: "doctor", origin: { kind: "composer" } });
  expect(other.reading()?.state).toBe("unknown");
  // The phrase inside a valid configured path is not the cause: the host's own cause after the path is.
  const path = "/fixture/bin/hub failed to start: ENOENT: x";
  const tricky = fixture({ ...enabled, ahubPath: path });
  tricky.failProcess(hostError(`agent-hub-companion: $.process.run(${path}) failed to start: EACCES: permission denied`));
  await tricky.invoke("command.run", { args: "doctor", origin: { kind: "composer" } });
  expect(tricky.reading()?.state).toBe("unknown");
});

test("the band never writes state; a status line it retires is recorded by the next event", async () => {
  const host = fixture({ statusLine: "summary" });
  await host.invoke("session.start"); await host.settle();
  host.age();
  const before = host.writes.length;
  await host.invoke("AbovePrompt", { surface: "terminal", props: { hasSurvey: false } });
  expect(host.statuses.at(-1)).toBeUndefined();
  expect(host.writes).toHaveLength(before);
  host.failProcess(new Error("down"));
  await host.invoke("turn.complete");
  expect(host.writes).toContain("signals");
  expect(host.statuses.filter(text => text === undefined)).toHaveLength(1);
});

test("a refused bookkeeping write neither re-raises a sent notification nor loses it at exit", async () => {
  const originalNow = Date.now;
  let now = 100000;
  try {
    Date.now = () => now;
    const host = fixture(enabled);
    host.refuseSignals(true);
    await host.invoke("session.start");
    now += 1000;
    await host.invoke("turn.complete");
    expect(host.raised).toEqual(["held:codex"]);
    await host.invoke("session.end", { reason: "exit" }); await host.settle();
    expect(host.cleared).toEqual(["held:codex"]);
  } finally { Date.now = originalNow; }
});

test("a publish while the band retires a status line is reconciled, not dropped", async () => {
  const originalNow = Date.now;
  let now = 100000, release!: () => void;
  try {
    Date.now = () => now;
    const host = fixture(enabled);
    await host.invoke("session.start");
    host.age();
    host.holdStatus(new Promise<void>(resolve => { release = resolve; }));
    const shown = host.statuses.length;
    const band = host.invoke("AbovePrompt", { surface: "terminal", props: { hasSurvey: false } });
    for (let spin = 0; host.statuses.length === shown && spin < 100; spin++) await Promise.resolve();
    expect(host.statuses).toHaveLength(shown + 1); // The band is inside its status call.
    host.holdStatus(undefined);
    host.replace({ cwd: root, projectId: "fixture", version: "0.52.0", peers: { codex: { state: "paused", paused: "budget: retained", needsReview: 1 } }, tasks: {} });
    now += 1000;
    await host.invoke("turn.complete");
    release();
    await band;
    expect(host.raised).toEqual(["held:codex", "budget:codex"]);
  } finally { Date.now = originalNow; }
});

test("a stale clear from the band never removes a fresher summary", async () => {
  const originalNow = Date.now;
  let now = 100000, release!: () => void;
  try {
    Date.now = () => now;
    const host = fixture({ statusLine: "summary" });
    await host.invoke("session.start"); await host.settle();
    host.age();
    host.holdStatus(new Promise<void>(resolve => { release = resolve; }));
    const band = host.invoke("AbovePrompt", { surface: "terminal", props: { hasSurvey: false } });
    await host.settle();
    host.holdStatus(undefined);
    now += 1000;
    await host.invoke("turn.complete"); await host.settle();
    release(); await band; await host.settle();
    expect(host.statuses.at(-1)).toContain("peers");
    // Still known as shown: the next stale band clears it.
    host.age();
    await host.invoke("AbovePrompt", { surface: "terminal", props: { hasSurvey: false } });
    expect(host.statuses.at(-1)).toBeUndefined();
  } finally { Date.now = originalNow; }
});

test("a notification that never settles does not stop later status lines or notifications", async () => {
  const originalNow = Date.now;
  let now = 100000, sends = 0;
  try {
    Date.now = () => now;
    const host = fixture(enabled, () => ++sends === 1 ? new Promise<boolean>(() => {}) : true);
    await host.invoke("session.start"); await host.settle();
    host.replace({ cwd: root, projectId: "fixture", version: "0.52.0", peers: { codex: { state: "paused", paused: "budget: retained", needsReview: 3 } }, tasks: {} });
    now += 1000;
    await host.invoke("turn.complete"); await host.settle();
    expect(host.raised).toEqual(["held:codex", "budget:codex"]);
    expect(host.statuses.at(-1)).toContain("3 held");
  } finally { Date.now = originalNow; }
});

test("a send still pending when a fresh reading proves its fact gone is cancelled once it is out", async () => {
  const originalNow = Date.now;
  let now = 100000, finish!: (sent: boolean) => void;
  try {
    Date.now = () => now;
    const host = fixture(enabled, () => new Promise<boolean>(resolve => { finish = resolve; }));
    await host.invoke("session.start"); await host.settle();
    expect(host.raised).toEqual(["held:codex"]);
    host.replace({ cwd: root, projectId: "fixture", version: "0.52.0", peers: { codex: { state: "idle" } }, tasks: {}, needs: {} });
    now += 1000;
    await host.invoke("turn.complete"); await host.settle();
    expect(host.cleared).toEqual([]);
    finish(true); await host.settle();
    expect(host.cleared).toEqual(["held:codex"]);
    await host.invoke("session.end", { reason: "exit" }); await host.settle();
    expect(host.cleared).toEqual(["held:codex"]);
  } finally { Date.now = originalNow; }
});

test("a send that settles after a reload turned notify off is taken back by the new activation", async () => {
  const originalNow = Date.now;
  let now = 100000, finish!: (sent: boolean) => void;
  try {
    Date.now = () => now;
    const host = fixture(enabled, () => new Promise<boolean>(resolve => { finish = resolve; }));
    await host.invoke("session.start"); await host.settle();
    host.reload({});
    await host.invoke("session.start"); await host.settle();
    finish(true); await host.settle();
    expect(host.cleared).toEqual([]);
    now += 1000;
    await host.invoke("turn.complete"); await host.settle();
    expect(host.cleared).toEqual(["held:codex"]);
  } finally { Date.now = originalNow; }
});

test("a fact that rises again while its cancellation is pending is raised again", async () => {
  const originalNow = Date.now;
  let now = 100000, release!: (sent: boolean) => void, cancels = 0;
  try {
    Date.now = () => now;
    const host = fixture(enabled, () => true, () => ++cancels === 1 ? new Promise<boolean>(resolve => { release = resolve; }) : true);
    await host.invoke("session.start"); await host.settle();
    const held = { cwd: root, projectId: "fixture", version: "0.52.0", tasks: {}, needs: {} };
    host.replace({ ...held, peers: { codex: { state: "idle" } } });
    now += 1000;
    await host.invoke("turn.complete"); await host.settle();
    expect(host.cleared).toEqual(["held:codex"]);
    host.replace({ ...held, peers: { codex: { state: "idle", needsReview: 2 } } });
    now += 1000;
    await host.invoke("turn.complete"); await host.settle();
    release(true); await host.settle();
    expect(host.raised).toEqual(["held:codex", "held:codex"]);
  } finally { Date.now = originalNow; }
});

test("a read that finishes after a reload turned signals off neither shows nor raises anything", async () => {
  const originalNow = Date.now;
  let now = 100000, release!: () => void;
  try {
    Date.now = () => now;
    const host = fixture(enabled);
    await host.invoke("session.start"); await host.settle();
    host.replace({ cwd: root, projectId: "fixture", version: "0.52.0", peers: { codex: { state: "paused", paused: "budget: retained", needsReview: 1 } }, tasks: {} });
    host.holdProcess(new Promise<void>(resolve => { release = resolve; }));
    now += 1000;
    const oldTurn = host.invoke("turn.complete");
    await host.settle();
    host.holdProcess(undefined);
    host.reload({});
    await host.invoke("session.start"); await host.settle();
    const statuses = host.statuses.length;
    release(); await oldTurn; await host.settle();
    expect(host.raised).toEqual(["held:codex"]);
    expect(host.statuses).toHaveLength(statuses);
  } finally { Date.now = originalNow; }
});

test("a send held across a reload and a real exit is taken back when it goes out", async () => {
  const pending: ((sent: boolean) => void)[] = [];
  const host = fixture(enabled, () => new Promise<boolean>(resolve => { pending.push(resolve); }));
  await host.invoke("session.start"); await host.settle();
  host.reload(enabled);
  await host.invoke("session.start"); await host.settle();
  // The new activation cannot know of the old activation's pending send, so it raises the fact as well.
  expect(pending).toHaveLength(2);
  await host.invoke("session.end", { reason: "exit" }); await host.settle();
  for (const finish of pending) finish(true);
  await host.settle();
  expect(host.cleared).toEqual(["held:codex", "held:codex"]);
});
