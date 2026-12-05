import { expect, test } from "bun:test";
// Keep the host-only TSX modules outside the Bun project compiler's non-JSX universe.
const activityModule = new URL("../hooks/activity.ts", import.meta.url).href;
const { activityLines, closeRow, EMPTY, MAX_ROWS, openRow, viewRows } = await import(activityModule);

type Handler = (host: any, event: any, next: (event: any) => Promise<any>) => any;
type Hook = { name: string; matcher?: Record<string, unknown>; handler: Handler };
const root = "/fixture/activity";
const P = "mcp__plugin_agent-hub_agent-hub__";
const PRIVATE_INPUTS: Record<string, any> = {
  hub_review: { id: 5, verdict: "approved", note: "PRIVATE_NOTE", path: "/PRIVATE/path" },
  hub_task_done: { id: 6, summary: "PRIVATE_SUMMARY", refs: { pr: "PRIVATE_PR", paths: ["PRIVATE_FILE"] } },
  hub_send: { to: ["codex", "kimi"], text: "PRIVATE_MESSAGE", reply_to: "PRIVATE_REPLY" },
  hub_delivery_done: { delivery_id: "PRIVATE_DELIVERY" },
  hub_remember: { kind: "fail", text: "PRIVATE_MEMORY", id: 9 },
};
function elements() { Object.defineProperty(globalThis, "h", { configurable: true, value: (type: unknown, props: any, ...children: unknown[]) => ({ type, props: props ?? {}, children }) }); }
function texts(tree: any): string[] {
  if (!tree || typeof tree !== "object") return typeof tree === "string" ? [tree] : [];
  return [...(tree.type === "Text" ? tree.children.filter((c: unknown) => typeof c === "string") : []), ...(tree.children ?? []).flatMap((c: any) => Array.isArray(c) ? c.flatMap(texts) : texts(c))];
}
async function fake(options: Record<string, unknown>, shared?: Map<string, { value: any; version: number }>) {
  const hooks: Hook[] = [];
  const on = (name: string, matcher: any, handler?: Handler) => hooks.push({ name, ...(handler ? { matcher } : {}), handler: handler ?? matcher });
  const { register } = await import(new URL("../hooks/register.tsx", import.meta.url).href); register(on, options);
  const state = shared ?? new Map<string, { value: any; version: number }>(), runs: unknown[] = [];
  let failState = false, activityGate: Promise<void> | undefined, setGate: Promise<void> | undefined;
  const keyOf = (ref: any) => `${ref.plugin}.${ref.key}`;
  const forbidden = () => { throw new Error("forbidden host operation"); };
  const host = {
    session: { root: async () => root, version: async () => ({ version: "2.1.337" }) }, fs: { stat: async () => ({ kind: "dir", realPath: root }) },
    command: { register: async () => {} },
    process: { run: async (argv: string[]) => { runs.push(argv); return { stdout: JSON.stringify({ cwd: root, projectId: "p", version: "0.52.0", peers: {}, tasks: {} }), stderr: "", exitCode: 0, isStdoutTruncated: false, isStderrTruncated: false }; } },
    state: {
      get: async (ref: any) => { if (ref.key === "activity") await activityGate; if (failState && ref.key === "activity") throw new Error("state fault"); const f = state.get(keyOf(ref)); return { value: f ? structuredClone(f.value) : undefined, version: f?.version ?? 0 }; },
      set: async (ref: any, value: unknown, o?: { ifVersion?: number }) => {
        if (ref.key === "activity" && setGate) { const gate = setGate; setGate = undefined; await gate; }
        if (failState && ref.key === "activity") throw new Error("state fault");
        const k = keyOf(ref), v = state.get(k)?.version ?? 0;
        if (o?.ifVersion !== undefined && o.ifVersion !== v) return { isSet: false, version: v };
        state.set(k, { value: structuredClone(value), version: v + 1 }); return { isSet: true, version: v + 1 };
      },
    },
    ui: { resolve: () => ({ Box: "Box", Text: "Text", Button: "Button" }), panes: async () => [], open: async () => {}, close: async () => {}, log: forbidden },
    store: new Proxy({}, { get: forbidden }), clock: new Proxy({}, { get: forbidden }), prompt: new Proxy({}, { get: forbidden }),
  };
  async function dispatch(name: string, event: any, core: (e: any) => any = e => e): Promise<any> {
    const sel = hooks.filter(h => h.name === name && (!h.matcher || Object.entries(h.matcher).every(([k, v]) => event[k] === v)));
    // As the host: every state.get of one dispatch reads the moment the dispatch began, whatever is written meanwhile.
    const moment = new Map([...state].map(([k, v]) => [k, structuredClone(v)]));
    const view = { ...host, state: { ...host.state, get: async (ref: any) => {
      if (ref.key === "activity") await activityGate;
      if (failState && ref.key === "activity") throw new Error("state fault");
      const f = moment.get(keyOf(ref)); return { value: f ? structuredClone(f.value) : undefined, version: f?.version ?? 0 };
    } } };
    const run = (i: number, v: any): any => i === sel.length ? core(v) : sel[i]!.handler(view, v, n => run(i + 1, n));
    return run(0, event);
  }
  // Row writes are not awaited by the hook: settle them before a test reads the rows, as a later event would.
  const settle = () => new Promise(resolve => setTimeout(resolve, 0));
  const call = async (tool: string, n: number, core: (e: any) => any = () => ({ result: { content: [{ type: "text", text: "PRIVATE_OUTPUT" }] }, text: "PRIVATE_TEXT", ref: "PRIVATE_REF" }), extra: Record<string, unknown> = {}) => {
    try { return await dispatch("tool.call", { tool: P + tool, tool_use_id: `toolu_${n}`, ...structuredClone(PRIVATE_INPUTS[tool] ?? {}), ...extra }, core); } finally { await settle(); }
  };
  const pane = async () => texts(await dispatch("ui.render", { surface: "terminal", component: "Pane", requestId: "agent-hub", props: {} }, () => null));
  return { hooks, state, runs, dispatch, call, pane, activity: () => state.get("agent-hub-companion.activity")?.value, fail: (v: boolean) => { failState = v; }, settle, holdActivity: (gate: Promise<void> | undefined) => { activityGate = gate; }, holdNextSet: (gate: Promise<void>) => { setGate = gate; } };
}

test("AC1: one row per main-loop hub call with closed metadata only; private fields never reach state or pane", async () => {
  elements();
  const host = await fake({ activityRows: "on" }); await host.dispatch("session.start", {});
  let n = 0;
  for (const tool of Object.keys(PRIVATE_INPUTS)) await host.call(tool, n++);
  await host.call("hub_send", n++, () => ({ result: "PRIVATE_ERR", text: "PRIVATE_ERR_TEXT", ref: "r", isError: true }));
  const pane = await host.pane();
  const rows = host.activity().rows.map((r: any) => r.tool);
  expect(rows).toEqual(["hub_review", "hub_task_done", "hub_send", "hub_delivery_done", "hub_remember", "hub_send"]);
  expect(pane.some(t => t.startsWith("hub_review #5: returned (requested approved)"))).toBe(true);
  expect(pane.some(t => t.startsWith("hub_task_done #6: returned"))).toBe(true);
  expect(pane.some(t => t.startsWith("hub_send: error (requested to codex, kimi)"))).toBe(true);
  expect(pane.some(t => t.startsWith("hub_remember: returned"))).toBe(true); // name only, its id is not read
  expect(pane[0]).toContain("1 hub call error");
  expect(JSON.stringify([...host.state.values()]) + pane.join("\n")).not.toContain("PRIVATE");
});

test("AC2: folding, running-row rule and +N marks at 12 rows with 0, 6 and 20 calls still running", () => {
  for (const running of [0, 6, 20]) {
    let a = EMPTY, t = 0;
    for (let i = 0; i < running; i++) a = openRow(a, { tool: "hub_send", to: [`p${i}`] }, `run_${i}`, t++);
    for (let i = 0; i < 30; i++) { a = openRow(a, { tool: "hub_task_done", task: i + 1 }, `done_${i}`, t++); a = closeRow(a, `done_${i}`, "returned", t++); }
    const view = viewRows(a.rows);
    const shownRunning = view.filter((v: any) => v.row.state === "running");
    expect(view.length).toBe(MAX_ROWS);
    expect(shownRunning.length).toBe(Math.min(running, MAX_ROWS / 2));
    expect(a.rows.filter((r: any) => r.state === "running").length).toBe(running); // never evicted
    if (running === 20) expect(shownRunning.at(-1).more).toBe(14); else expect(view.some((v: any) => v.more)).toBe(false);
    expect(view.at(-1).row.task).toBe(30); // newest finished kept
  }
  // Consecutive equal finished rows fold into the newest; different task or recipients do not.
  let a = EMPTY;
  for (let i = 0; i < 5; i++) { a = openRow(a, { tool: "hub_send", to: ["codex"] }, `s${i}`, i); a = closeRow(a, `s${i}`, "returned", i + 1); }
  a = openRow(a, { tool: "hub_send", to: ["kimi"] }, "k", 9); a = closeRow(a, "k", "returned", 10);
  a = openRow(a, { tool: "hub_send", to: ["kimi"] }, "k2", 11); a = closeRow(a, "k2", "error", 12);
  expect(a.rows.map((r: any) => [r.to[0], r.state, r.folded ?? 0])).toEqual([["codex", "returned", 4], ["kimi", "returned", 0], ["kimi", "error", 0]]);
  expect(activityLines(a, 20).rows[0]).toStartWith("hub_send: returned (requested to codex) +4");
  expect(a.errors).toBe(1);
});

test("AC3: row faults are caught and results pass through byte-equal; interruption is rethrown unchanged", async () => {
  elements();
  const host = await fake({ activityRows: "on" }); await host.dispatch("session.start", {});
  const result = { result: { nested: ["x", 1] }, text: "t", ref: "r" };
  host.fail(true);
  expect(await host.call("hub_send", 1, () => result)).toBe(result);
  host.fail(false);
  const boom = new Error("interrupted");
  await expect(host.call("hub_review", 2, () => { throw boom; })).rejects.toBe(boom);
  expect(host.activity().rows.at(-1).state).toBe("interrupted");
  const deny = { deny: "no" };
  expect(await host.call("hub_send", 3, () => deny)).toBe(deny);
  expect(host.activity().rows.at(-1).state).toBe("error"); // a denied call never ran
  const { activityOf } = await import(activityModule);
  expect(activityOf({ rows: [{ id: "a", tool: "hub_send", state: "bogus", startedAt: 1 }, { id: "b", tool: "hub_send", state: "returned", startedAt: 1, text: "PRIVATE_OLD" }], errors: 1 }))
    .toEqual({ rows: [{ id: "b", tool: "hub_send", state: "returned", startedAt: 1 }], errors: 1 });
});

test("AC4/AC5: off stores nothing, pane unchanged, and on/off make the same process.run calls", async () => {
  elements();
  const panes: string[][] = [], runs: unknown[][] = [];
  for (const options of [{}, { activityRows: "off" }, { activityRows: "on" }]) {
    const host = await fake(options); await host.dispatch("session.start", {});
    await host.call("hub_send", 1); await host.call("hub_task_done", 2);
    await host.dispatch("session.end", { reason: "clear" });
    runs.push(host.runs);
    if (options.activityRows !== "on") { expect(host.activity()).toEqual({ rows: [], errors: 0 }); expect(host.hooks.some(h => h.name === "prompt.submit")).toBe(false); }
    const fresh = await fake(options); await fresh.dispatch("session.start", {}); await fresh.call("hub_send", 1);
    panes.push((await fresh.pane()).filter(t => !/read \d+s ago/.test(t)));
  }
  expect(runs[1]).toEqual(runs[0]); expect(runs[2]).toEqual(runs[0]);
  expect(panes[1]).toEqual(panes[0]); expect(panes[2]).not.toEqual(panes[0]);
});

test("AC6: /clear and session end empty the list; subagent calls never add a row; composer prompt resets errors untouched", async () => {
  elements();
  for (const reason of ["clear", "prompt_input_exit"]) {
    const host = await fake({ activityRows: "on" }); await host.dispatch("session.start", {});
    await host.call("hub_send", 1, undefined, { agentId: "sub" });
    expect(host.activity()).toBeUndefined();
    await host.call("hub_send", 2, () => ({ result: 1, text: "", ref: "", isError: true }));
    const prompt = { origin: { kind: "composer" }, text: "hello" };
    let seen: unknown;
    const out = await host.dispatch("prompt.submit", prompt, e => { seen = e; return { ok: 1 }; });
    expect(seen).toBe(prompt); expect(out).toEqual({ ok: 1 });
    expect(host.activity().errors).toBe(0);
    await host.dispatch("session.end", { reason });
    expect(host.activity()).toEqual({ rows: [], errors: 0 });
  }
});

test("parallel hub calls each keep their row and close: updates are serialized, none lost to a version race", async () => {
  elements();
  const host = await fake({ activityRows: "on" }); await host.dispatch("session.start", {});
  await Promise.all(Array.from({ length: 6 }, (_, n) => host.call("hub_task_done", 100 + n, () => ({ result: "ok", text: "ok", ref: "r" }), { id: n + 1 })));
  const rows = host.activity().rows;
  expect(rows.filter((row: any) => row.state === "running")).toEqual([]);
  expect(rows.map((row: any) => row.task).sort()).toEqual([1, 2, 3, 4, 5, 6]);
});

test("a call that opens across /clear writes nothing into the next conversation", async () => {
  elements();
  const host = await fake({ activityRows: "on" }); await host.dispatch("session.start", {});
  let release!: () => void;
  // The open is inside its state read when /clear arrives.
  host.holdActivity(new Promise<void>(resolve => { release = resolve; }));
  const call = host.call("hub_send", 200, () => ({ result: "ok", text: "ok", ref: "r" }));
  await new Promise(resolve => setTimeout(resolve, 0));
  host.holdActivity(undefined);
  const clearing = host.dispatch("session.end", { reason: "clear" });
  // /clear gets every chance to write its empty list before the held open goes on.
  for (let tick = 0; tick < 5; tick++) await new Promise(resolve => setTimeout(resolve, 0));
  release(); await Promise.all([call, clearing]);
  expect(host.activity().rows).toEqual([]);
});

test("a fault reading the rows leaves the rest of the pane drawn", async () => {
  elements();
  const host = await fake({ activityRows: "on" }); await host.dispatch("session.start", {});
  host.fail(true);
  const pane = await host.pane();
  expect(pane.join("\n")).toContain("Keys: r refresh");
});

test("rows stored while on are emptied when a reload turns them off, and /clear empties them while off", async () => {
  elements();
  const on = await fake({ activityRows: "on" }); await on.dispatch("session.start", {});
  await on.call("hub_send", 300, () => ({ result: "x", text: "x", ref: "r", isError: true }));
  expect(on.activity().rows).toHaveLength(1);
  // A reload is a new activation over the same session state.
  const off = await fake({ activityRows: "off" }, on.state); await off.dispatch("session.start", {});
  expect(on.activity()).toEqual({ rows: [], errors: 0 });
  on.state.set("agent-hub-companion.activity", { value: { rows: [{ tool: "hub_send", id: "x", state: "returned", startedAt: 1, endedAt: 2 }], errors: 1 }, version: 9 });
  await off.dispatch("session.end", { reason: "clear" });
  expect(on.activity()).toEqual({ rows: [], errors: 0 });
});

test("a call the running bound let go still counts its error", () => {
  let a = EMPTY;
  for (let i = 0; i < 65; i++) a = openRow(a, { tool: "hub_send", to: [`p${i}`] }, `run_${i}`, i);
  a = closeRow(a, "run_0", "error", 100);
  expect(a.errors).toBe(1);
});

test("an activity fault on /clear still clears expanded compact rows", async () => {
  elements();
  const host = await fake({ activityRows: "on" }); await host.dispatch("session.start", {});
  host.state.set("agent-hub-companion.compactRows", { value: { expandedIds: ["toolu_1"] }, version: 1 });
  host.fail(true);
  await host.dispatch("session.end", { reason: "clear" });
  expect(host.state.get("agent-hub-companion.compactRows")?.value).toEqual({ expandedIds: [] });
});

test("a tool result and its refresh never wait on a row write", async () => {
  elements();
  const host = await fake({ activityRows: "on" }); await host.dispatch("session.start", {});
  host.holdActivity(new Promise<void>(() => {}));
  const result = { result: "ok", text: "ok", ref: "r" };
  expect(await host.dispatch("tool.call", { tool: P + "hub_send", tool_use_id: "toolu_400", to: ["codex"] }, () => result)).toBe(result);
});

test("a call's close sees its own open although every read of the dispatch is one moment", async () => {
  elements();
  const host = await fake({ activityRows: "on" }); await host.dispatch("session.start", {});
  await host.call("hub_send", 500, () => ({ result: "ok", text: "ok", ref: "r" }));
  expect(host.activity().rows.map((row: any) => row.state)).toEqual(["returned"]);
});

test("session end clears rows on its own path, not behind a write that never settles", async () => {
  elements();
  const host = await fake({ activityRows: "on" }); await host.dispatch("session.start", {});
  host.state.set("agent-hub-companion.activity", { value: { rows: [{ tool: "hub_send", id: "old", state: "returned", startedAt: 1, endedAt: 2 }], errors: 1 }, version: 1 });
  host.state.set("agent-hub-companion.compactRows", { value: { expandedIds: ["toolu_1"] }, version: 1 });
  // The first row change hangs on its read, and the queue behind it with it.
  host.holdActivity(new Promise<void>(() => {}));
  await host.call("hub_send", 600);
  await host.dispatch("session.end", { reason: "clear" });
  expect(host.activity()).toEqual({ rows: [], errors: 0 });
  expect(host.state.get("agent-hub-companion.compactRows")?.value).toEqual({ expandedIds: [] });
});

test("after /clear a change that never settled no longer holds the new conversation's rows", async () => {
  elements();
  const host = await fake({ activityRows: "on" }); await host.dispatch("session.start", {});
  host.holdActivity(new Promise<void>(() => {}));
  await host.call("hub_send", 700);
  host.holdActivity(undefined);
  await host.dispatch("session.end", { reason: "clear" });
  await host.call("hub_task_done", 701, () => ({ result: "ok", text: "ok", ref: "r" }));
  expect(host.activity().rows.map((row: any) => [row.tool, row.state])).toEqual([["hub_task_done", "returned"]]);
});

test("a close from before a reload never publishes over what the new activation wrote", async () => {
  elements();
  const before = await fake({ activityRows: "on" }); await before.dispatch("session.start", {});
  let finish!: () => void;
  const held = new Promise<void>(resolve => { finish = resolve; });
  const call = before.call("hub_send", 800, async () => { await held; return { result: "ok", text: "ok", ref: "r" }; });
  await before.settle();
  expect(before.activity().rows).toHaveLength(1);
  // The reload turns rows off; the new activation retires the stored rows.
  const after = await fake({ activityRows: "off" }, before.state); await after.dispatch("session.start", {});
  expect(before.activity()).toEqual({ rows: [], errors: 0 });
  finish(); await call;
  expect(before.activity()).toEqual({ rows: [], errors: 0 });
});

test("a row write in flight across /clear never lands in the next conversation", async () => {
  elements();
  const host = await fake({ activityRows: "on" }); await host.dispatch("session.start", {});
  let release!: () => void;
  host.holdNextSet(new Promise<void>(resolve => { release = resolve; }));
  const call = host.call("hub_send", 900);
  await new Promise(resolve => setTimeout(resolve, 0));
  await host.dispatch("session.end", { reason: "clear" });
  release(); await call; await host.settle();
  expect(host.activity()).toEqual({ rows: [], errors: 0 });
});

test("a pane draw that began before /clear shows none of the retired conversation's rows", async () => {
  elements();
  const host = await fake({ activityRows: "on" }); await host.dispatch("session.start", {});
  await host.call("hub_send", 950);
  let release!: () => void;
  host.holdActivity(new Promise<void>(resolve => { release = resolve; }));
  const drawing = host.pane();
  await new Promise(resolve => setTimeout(resolve, 0));
  host.holdActivity(undefined);
  await host.dispatch("session.end", { reason: "clear" });
  release();
  expect((await drawing).join("\n")).not.toContain("hub_send");
});

test("an old copy's first row write held across a reload to off never lands", async () => {
  elements();
  const before = await fake({ activityRows: "on" }); await before.dispatch("session.start", {});
  let release!: () => void;
  before.holdNextSet(new Promise<void>(resolve => { release = resolve; }));
  const call = before.call("hub_send", 1000);
  await new Promise(resolve => setTimeout(resolve, 0));
  const after = await fake({ activityRows: "off" }, before.state); await after.dispatch("session.start", {});
  release(); await call; await before.settle();
  expect(before.activity()).toEqual({ rows: [], errors: 0 });
});

test("a reload that keeps rows on closes the old copy's running calls as interrupted, never leaves them running", async () => {
  elements();
  const before = await fake({ activityRows: "on" }); await before.dispatch("session.start", {});
  let finish!: () => void;
  const held = new Promise<void>(resolve => { finish = resolve; });
  const old = before.call("hub_send", 1100, async () => { await held; return { result: "x", text: "x", ref: "r", isError: true }; });
  await before.settle();
  const after = await fake({ activityRows: "on" }, before.state); await after.dispatch("session.start", {});
  await after.call("hub_task_done", 1101, () => ({ result: "ok", text: "ok", ref: "r" }));
  finish(); await old; await before.settle();
  expect(after.activity().rows.map((row: any) => [row.tool, row.state])).toEqual([["hub_send", "interrupted"], ["hub_task_done", "returned"]]);
});

test("a start claim whose write is held across /clear never restores the retired rows", async () => {
  elements();
  const host = await fake({ activityRows: "on" }); await host.dispatch("session.start", {});
  await host.call("hub_send", 1200);
  let release!: () => void;
  host.holdNextSet(new Promise<void>(resolve => { release = resolve; }));
  const starting = host.dispatch("session.start", {});
  // Let the start claim reach its held write.
  for (let tick = 0; tick < 20; tick++) await new Promise(resolve => setTimeout(resolve, 0));
  const clearing = host.dispatch("session.end", { reason: "clear" });
  // The clear gets every chance to write its empty list before the held start write goes on.
  for (let tick = 0; tick < 20; tick++) await new Promise(resolve => setTimeout(resolve, 0));
  release(); await Promise.all([starting, clearing]);
  expect(host.activity()).toEqual({ rows: [], errors: 0 });
  await host.call("hub_task_done", 1201, () => ({ result: "ok", text: "ok", ref: "r" }));
  expect(host.activity().rows.map((row: any) => row.tool)).toEqual(["hub_task_done"]);
});

test("a reload that keeps rows on keeps an error the old copy committed before the new copy's first change", async () => {
  elements();
  const before = await fake({ activityRows: "on" }); await before.dispatch("session.start", {});
  let finish!: () => void;
  const held = new Promise<void>(resolve => { finish = resolve; });
  const old = before.call("hub_send", 1300, async () => { await held; return { result: "x", text: "x", ref: "r", isError: true }; });
  await before.settle();
  const after = await fake({ activityRows: "on" }, before.state); await after.dispatch("session.start", {});
  finish(); await old; await before.settle();
  expect(after.activity().errors).toBe(1);
  await after.call("hub_task_done", 1301, () => ({ result: "ok", text: "ok", ref: "r" }));
  expect(after.activity().errors).toBe(1);
  expect(after.activity().rows.map((row: any) => [row.tool, row.state])).toEqual([["hub_send", "error"], ["hub_task_done", "returned"]]);
});

test("a first call refused across a reload is replayed at the next change over the old copy's committed outcome", async () => {
  elements();
  const before = await fake({ activityRows: "on" }); await before.dispatch("session.start", {});
  let finish!: () => void, release!: () => void;
  const held = new Promise<void>(resolve => { finish = resolve; });
  const old = before.call("hub_send", 1400, async () => { await held; return { result: "x", text: "x", ref: "r", isError: true }; });
  await before.settle();
  const after = await fake({ activityRows: "on" }, before.state); await after.dispatch("session.start", {});
  after.holdNextSet(new Promise<void>(resolve => { release = resolve; }));
  const first = after.call("hub_task_done", 1401, () => ({ result: "ok", text: "ok", ref: "r" }));
  await new Promise(resolve => setTimeout(resolve, 0));
  finish(); await old; await before.settle();
  release(); await first;
  await after.call("hub_review", 1402, () => ({ result: "ok", text: "ok", ref: "r" }));
  expect(after.activity().errors).toBe(1);
  expect(after.activity().rows.map((row: any) => [row.tool, row.state])).toEqual([["hub_send", "error"], ["hub_task_done", "returned"], ["hub_review", "returned"]]);
});

test("a /clear whose empty write fails still never lets the next conversation read the retired rows", async () => {
  elements();
  const host = await fake({ activityRows: "on" }); await host.dispatch("session.start", {});
  await host.call("hub_send", 1500, () => ({ result: "x", text: "x", ref: "r", isError: true }));
  host.fail(true);
  await host.dispatch("session.end", { reason: "clear" });
  host.fail(false);
  expect((await host.pane()).join("\n")).not.toContain("hub_send");
  await host.call("hub_task_done", 1501, () => ({ result: "ok", text: "ok", ref: "r" }));
  expect(host.activity().errors).toBe(0);
  expect(host.activity().rows.map((row: any) => row.tool)).toEqual(["hub_task_done"]);
});

test("a pane draw that read before a failed clear was committed shows none of the retired rows", async () => {
  elements();
  const host = await fake({ activityRows: "on" }); await host.dispatch("session.start", {});
  await host.call("hub_send", 1600, () => ({ result: "x", text: "x", ref: "r", isError: true }));
  host.fail(true);
  await host.dispatch("session.end", { reason: "clear" });
  host.fail(false);
  let release!: () => void;
  host.holdActivity(new Promise<void>(resolve => { release = resolve; }));
  const drawing = host.pane();
  await new Promise(resolve => setTimeout(resolve, 0));
  host.holdActivity(undefined);
  await host.call("hub_task_done", 1601, () => ({ result: "ok", text: "ok", ref: "r" }));
  release();
  expect((await drawing).join("\n")).not.toContain("hub_send");
});

test("a result whose outcome cannot be read still passes through unchanged", async () => {
  elements();
  const host = await fake({ activityRows: "on" }); await host.dispatch("session.start", {});
  const result = { result: "ok", text: "ok", ref: "r", get isError(): boolean { throw new Error("getter fault"); } };
  expect(await host.call("hub_send", 1700, () => result)).toBe(result);
  expect(host.activity().rows.map((row: any) => row.state)).toEqual(["returned"]);
});

test("start never waits on its row write before deciding whether the cached reading is fresh", async () => {
  elements();
  for (const activityRows of ["on", "off"]) {
    const host = await fake({ activityRows });
    host.holdNextSet(new Promise<void>(() => {}));
    let settled = false;
    const start = host.dispatch("session.start", {}).then(() => { settled = true; });
    for (let tick = 0; tick < 20; tick++) await new Promise(resolve => setTimeout(resolve, 0));
    expect([activityRows, settled]).toEqual([activityRows, true]);
    await start;
  }
});

test("a start row write that never settles never holds a later /clear", async () => {
  elements();
  const host = await fake({ activityRows: "off" });
  host.holdNextSet(new Promise<void>(() => {}));
  await host.dispatch("session.start", {});
  let ended = false;
  const clearing = host.dispatch("session.end", { reason: "clear" }).then(() => { ended = true; });
  for (let tick = 0; tick < 20; tick++) await new Promise(resolve => setTimeout(resolve, 0));
  expect(ended).toBe(true);
  await clearing;
});
