import { describe, expect, test } from "bun:test";
import { CompanionController, commandText, type Ports, type Response } from "../hooks/controller.ts";
import { DECLARED_CLAUDE_CODE, doctorLines, HELP } from "../hooks/doctor.ts";
import { consoleCommand, FIXES, lines, ONBOARDING, paneRows, projectReading, SENTENCES, UPGRADE, type Reading, type State } from "../hooks/status.ts";

// #4 R2 (pane UX) and R3 (doctor, help, onboarding).
const root = "/fixture/a b'; $(touch never-run)";
const binding = { root, projectId: "p_fixture" };
const raw = (peers: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({ cwd: root, projectId: binding.projectId, version: "0.52.0", peers, tasks: { in_review: 1, in_progress: 2 }, ...extra });
const peer = (state: string, extra: Record<string, unknown> = {}) => ({ state, queued: 0, attached: true, needsReview: 0, ...extra });

describe("R2 pane grouped by what each peer needs", () => {
  test("needs you first, then working, idle, paused, offline, unknown; glyph and text, never colour alone", () => {
    const reading = projectReading(raw({ off: peer("offline"), idle1: peer("idle"), busy1: peer("busy"), held: peer("idle", { needsReview: 2 }), budget: peer("paused", { paused: "budget: x" }), manual: peer("paused", { paused: "manual" }), odd: peer("new") }), binding, 1000);
    const text = lines(reading, 1000);
    const order = ["Needs you", "> held:", "> budget:", "Working", "* busy1:", "Idle", "- idle1:", "Paused", "= manual:", "Offline", "x off:", "Unknown", "? odd:"].map(part => text.findIndex(line => line.startsWith(part)));
    expect(order.every(index => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(text.find(line => line.startsWith("> budget:"))).toContain("budget pause");
    const rows = paneRows(reading, 1000);
    expect(rows.find(row => row.text.startsWith("> held:"))?.tone).toBe("warning");
    expect(rows[0]).toEqual({ text: "agent-hub 0.52.0 · partial · read 0s ago", tone: "heading" });
    expect(text).toContain("Tasks: in_review 1, in_progress 2");
    expect(text.at(-1)).toContain("Keys: r refresh, h help.");
  });
  test("needs you is drawn only from a fresh reading and an unexpired permission; the console command is a pane row", () => {
    const needs = { needs: { first: { kind: "approval", level: "act", until: 5000, peer: "idle1" } } };
    const reading = projectReading(raw({ idle1: peer("idle"), held: peer("idle", { needsReview: 1 }) }, needs), binding, 1000);
    const live = lines(reading, 1000, root);
    expect(live).toContain("> idle1: idle; queue 0; attached true; held 0; permission request");
    expect(live).toContain(`Console, in a terminal: ${consoleCommand(root)}`);
    const expired = lines(reading, 6000, root);
    expect(expired.some(line => line.startsWith("> idle1:"))).toBe(false); expect(expired.some(line => line.startsWith("- idle1:"))).toBe(true);
    expect(expired.some(line => line.startsWith("> held:"))).toBe(true);
    const stale = lines(reading, 1000 + 60001, root);
    expect(stale).not.toContain("Needs you"); expect(stale.some(line => line.startsWith("- held:"))).toBe(true);
    expect(stale.some(line => line.endsWith("permission request"))).toBe(false);
    expect(lines(reading, 1000).some(line => line.startsWith("Console,"))).toBe(false);
  });
  test("a permission without a named peer stands alone under needs you; with one, the peer moves there", () => {
    const until = 5000;
    const alone = lines(projectReading(raw({ idle1: peer("idle") }, { needs: { first: { kind: "approval", level: "act", until } } }), binding, 1000), 1000);
    expect(alone.indexOf("> Permission request awaits you.")).toBe(alone.indexOf("Needs you") + 1);
    const named = lines(projectReading(raw({ idle1: peer("idle") }, { needs: { first: { kind: "approval", level: "act", until, peer: "idle1" } } }), binding, 1000), 1000);
    expect(named.some(line => line.startsWith("> idle1:"))).toBe(true); expect(named).not.toContain("> Permission request awaits you.");
  });
  test("every failure state names its fix on its own line; offline and missing CLI add onboarding", () => {
    for (const state of Object.keys(SENTENCES) as State[]) {
      const text = lines({ state }, 0);
      expect(text[1]).toBe(SENTENCES[state]);
      if (FIXES[state]) expect(text[2]).toBe(FIXES[state]!);
      expect(text.includes(ONBOARDING[0]!)).toBe(state === "offline" || state === "missing_cli");
    }
    expect(FIXES.offline).toBe("In a terminal, in this project's folder: ahub up");
    expect(FIXES.unavailable_version).toContain(UPGRADE); expect(FIXES.missing_cli).toContain(UPGRADE);
    expect(ONBOARDING.join(" ")).toContain("ahub up, then /hub refresh");
    expect(doctorLines({ state: "binding" }, {})[1]).toBe("ahub executable: not checked; the project binding was refused, possibly before any read.");
    expect(Object.keys(FIXES).sort()).toEqual(["binding", "invalid_path", "missing_cli", "missing_path", "nonzero", "offline", "oversized", "stale", "timeout", "unavailable_version", "unknown", "unrecognized"]);
  });
  test("a hub older than the contract's since reads as unavailable_version (D5); a newer one and a pre-release of a newer one do not", () => {
    expect(projectReading(raw({}, { version: "0.36.9" }), binding, 1).state).toBe("unavailable_version");
    expect(projectReading(raw({}, { version: "0.37.0" }), binding, 1).state).not.toBe("unavailable_version");
    expect(projectReading(raw({}, { version: "0.38.0-rc.1" }), binding, 1).state).not.toBe("unavailable_version");
    expect(projectReading(raw({}, { version: "0.37.0-rc.1" }), binding, 1).state).toBe("unavailable_version");
    expect(projectReading(raw({}, { version: "0.37.0+build.5" }), binding, 1).state).not.toBe("unavailable_version");
    expect(projectReading(raw({ legacy: "idle" } as never, { version: "0.36.9" }), binding, 1).state).toBe("unavailable_version");
    const rcBuild = projectReading(raw({}, { version: "0.37.0-rc.1+build.5" }), binding, 1);
    expect(rcBuild.version).toBe("0.37.0-rc.1+build.5"); expect(rcBuild.state).toBe("unavailable_version");
    expect(doctorLines({ state: "partial", peers: [] }, {}).find(line => line.startsWith("Hub version"))).toContain("Fix: In a terminal:");
  });
});

function harness(script: Response[], facts: Awaited<ReturnType<NonNullable<Ports["hostFacts"]>>> = {}, toggle: () => string | void = () => {}) {
  const calls: string[][] = [], published: Reading[] = [];
  let clock = 10000;
  const ports: Ports = { realRoot: async () => root, now: () => clock, publish: value => { published.push(value); }, toggle, hostFacts: () => facts,
    run: async call => { calls.push([...call.argv]); const next = script.shift(); if (!next) throw new Error("unscripted"); return next; } };
  return { controller: new CompanionController(ports), calls, published, tick: (ms: number) => { clock += ms; } };
}
const ok = (value: unknown): Response => ({ stdout: JSON.stringify(value), exitCode: 0 });

describe("R3 /hub doctor and /hub help", () => {
  test("a non-composer origin gets text only and no read", async () => {
    for (const kind of ["plugin", "sdk", "bridge", "unclassified"]) {
      const h = harness([ok(raw({}))]);
      expect(await h.controller.command("doctor", kind, root)).toBe(commandText("doctor", root));
      expect(h.calls).toHaveLength(0); expect(h.published).toHaveLength(0);
    }
  });
  test("each outcome is explained with at most one bounded read", async () => {
    const cases: [Response, string][] = [
      [{ stdout: "", stderr: "ahub: no hub running for /x (run: ahub up)\n", exitCode: 1 }, `Hub: not running for this project. Fix: ${FIXES.offline}`],
      [ok(raw({}, { version: "0.36.0" })), `Hub version: 0.36.0, older than 0.37.0. Fix: ${FIXES.unavailable_version}`],
      [ok(raw({}, { cwd: "/elsewhere" })), `Project binding: refused; the hub's folder or project id is not this session's. Fix: ${FIXES.binding}`],
      [ok(raw({})), "Hub version: 0.52.0 (contract companion-cli-v1, 0.37.0 or later)."],
      [{ stdout: "{", exitCode: 0 }, `Hub read: ${SENTENCES.unrecognized} Fix: /hub refresh`],
    ];
    for (const [reply, line] of cases) {
      const h = harness([reply]);
      const text = await h.controller.command("doctor", "composer", root);
      expect(h.calls).toHaveLength(1); expect(text.split("\n")).toContain(line);
    }
  });
  test("a missing executable, Claude Code versions and a not-placed pane", () => {
    expect(doctorLines({ state: "missing_cli" }, {})).toContain(`ahub executable: not found. Fix: ${FIXES.missing_cli}`);
    const reading = projectReading(raw({}), binding, 1);
    expect(doctorLines(reading, { claudeCode: DECLARED_CLAUDE_CODE })).toContain(`Claude Code ${DECLARED_CLAUDE_CODE} (declared types ${DECLARED_CLAUDE_CODE}; native qualification per surface: https://github.com/STAIxBWLB/ahub-claude/blob/main/support-matrix.json).`);
    expect(doctorLines(reading, { claudeCode: "2.1.300" }).some(line => line.startsWith("Claude Code 2.1.300: older than the declared types"))).toBe(true);
    expect(doctorLines(reading, { claudeCode: "2.1.300" }).find(line => line.startsWith("Claude Code 2.1.300"))).toContain("Fix: claude update in a terminal.");
    expect(doctorLines(reading, { claudeCode: "bad\nversion" })).toContain("Claude Code: version unknown. Check: claude --version in a terminal.");
    expect(doctorLines(reading, { paneNote: "terminal narrower than 144 columns" })).toContain("Pane: not shown: terminal narrower than 144 columns. Fix: widen the terminal to the width the reason names, or close another pane, then /hub.");
    expect(doctorLines(reading, { paneNote: "no-surface: nothing draws" }).at(-1)).toContain("Fix: attach a terminal or desktop session that shows panes, then /hub.");
    expect(doctorLines({ state: "unavailable_version" }, {}).find(line => line.startsWith("Hub version"))).toContain("Fix: In a terminal:");
    expect(doctorLines({ state: "unknown" }, {})[1]).toContain("Fix: /hub refresh");
  });
  test("a doctor during a read in flight joins it and schedules no second read", async () => {
    let release!: (value: Response) => void;
    const h = harness([]);
    const calls: number[] = [];
    let clock = 10000;
    const controller = new CompanionController({ realRoot: async () => root, now: () => clock, publish: () => {}, toggle: () => {},
      run: () => { calls.push(clock); return new Promise<Response>(resolve => { release = resolve; }); } });
    const first = controller.refresh();
    await new Promise(resolve => setTimeout(resolve, 0));
    const doctor = controller.command("doctor", "composer", root);
    clock += 1200; release(ok(raw({})));
    await first; const text = await doctor;
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(calls).toHaveLength(1); expect(text).toContain("Hub: running."); void h;
  });
  test("a doctor right after another read reuses that reading instead of a second read", async () => {
    const h = harness([ok(raw({}))]);
    await h.controller.refresh();
    const text = await h.controller.command("doctor", "composer", root);
    expect(h.calls).toHaveLength(1); expect(text).toContain("Hub: running.");
  });
  test("doctor waits for the read in flight only, not a refresh an event queued behind it", async () => {
    let clock = 10000, release!: (value: Response) => void;
    const calls: number[] = [];
    const controller = new CompanionController({ realRoot: async () => root, now: () => clock, publish: () => {}, toggle: () => {},
      run: () => { calls.push(clock); return calls.length === 1 ? new Promise<Response>(resolve => { release = resolve; }) : new Promise<Response>(() => {}); } });
    const first = controller.refresh();
    await new Promise(resolve => setTimeout(resolve, 0));
    void controller.event("turn.end");
    const doctor = controller.command("doctor", "composer", root);
    clock += 1200; release(ok(raw({}))); void first;
    const text = await Promise.race([doctor, new Promise<string>(resolve => setTimeout(() => resolve("waited for the queued read"), 200))]);
    expect(text).toContain("Hub: running.");
  });
  test("a doctor that starts its own read does not wait for a refresh an event queues behind it", async () => {
    let clock = 10000, release!: (value: Response) => void;
    const calls: number[] = [];
    const controller = new CompanionController({ realRoot: async () => root, now: () => clock, publish: () => {}, toggle: () => {},
      run: () => { calls.push(clock); return calls.length === 1 ? new Promise<Response>(resolve => { release = resolve; }) : new Promise<Response>(() => {}); } });
    const doctor = controller.command("doctor", "composer", root);
    await new Promise(resolve => setTimeout(resolve, 0));
    clock += 1200; void controller.event("turn.end"); release(ok(raw({})));
    const text = await Promise.race([doctor, new Promise<string>(resolve => setTimeout(() => resolve("waited for the queued read"), 200))]);
    expect(text).toContain("Hub: running."); expect(calls).toHaveLength(2);
  });
  test("a clear while doctor awaits host facts does not report the retired reading", async () => {
    let controller!: CompanionController;
    controller = new CompanionController({ realRoot: async () => root, now: () => 10000, publish: () => {}, toggle: () => {},
      run: async () => ok(raw({})), hostFacts: async () => { controller.clearSession(); return {}; } });
    await controller.refresh();
    expect(await controller.command("doctor", "composer", root)).not.toContain("Hub: running.");
  });
  test("a doctor right after a slow failed read reuses the failure", async () => {
    let clock = 10000;
    const calls: number[] = [];
    const controller = new CompanionController({ realRoot: async () => root, now: () => clock, publish: () => {}, toggle: () => {},
      run: async () => { calls.push(clock); clock += 1500; return { stdout: "", stderr: "ahub: no hub running for x", exitCode: 1 }; } });
    await controller.refresh();
    const text = await controller.command("doctor", "composer", root);
    expect(calls).toHaveLength(1); expect(text).toContain("Hub: not running for this project.");
  });
  test("a doctor whose read cannot publish answers instead of rejecting unhandled", async () => {
    const unhandled: unknown[] = [], onUnhandled = (reason: unknown) => { unhandled.push(reason); };
    process.on("unhandledRejection", onUnhandled);
    try {
      const controller = new CompanionController({ realRoot: async () => root, now: () => 10000, toggle: () => {},
        run: async () => ok(raw({})), publish: () => Promise.reject(new Error("state write failed")) });
      const text = await controller.command("doctor", "composer", root);
      await new Promise(resolve => setTimeout(resolve, 10));
      expect(text).toContain("Hub doctor:"); expect(unhandled).toEqual([]);
    } finally { process.off("unhandledRejection", onUnhandled); }
  });
  test("a stale reading drops the budget pause label with Needs you", () => {
    const reading = projectReading(raw({ budget: peer("paused", { paused: "budget: x" }) }), binding, 1000);
    expect(lines(reading, 1000).find(line => line.includes("budget:"))).toContain("budget pause");
    expect(lines(reading, 1000 + 60001).find(line => line.includes("budget:"))).not.toContain("budget pause");
    expect(doctorLines({ state: "running" }, { paneNote: "the surface did not place it" }).at(-1)).toContain("Fix: run /hub to open it again");
  });
  test("doctor never reuses a reading or joins a read that clear retired", async () => {
    let clock = 10000, release!: (value: Response) => void;
    const calls: number[] = [];
    const controller = new CompanionController({ realRoot: async () => root, now: () => clock, publish: () => {}, toggle: () => {},
      run: () => { calls.push(clock); return calls.length === 1 ? new Promise<Response>(resolve => { release = resolve; }) : Promise.resolve(ok(raw({ fresh: peer("idle") }))); } });
    const first = controller.refresh();
    await new Promise(resolve => setTimeout(resolve, 0));
    controller.clearSession();
    const doctor = controller.command("doctor", "composer", root);
    release(ok(raw({ retired: peer("idle") }))); await first;
    const text = await doctor;
    expect(calls).toHaveLength(2); expect(text).toContain("Hub: running.");
  });
  test("a doctor right after a slow read reuses it: recency counts from when the reading arrived", async () => {
    let clock = 10000;
    const calls: number[] = [];
    const controller = new CompanionController({ realRoot: async () => root, now: () => clock, publish: () => {}, toggle: () => {},
      run: async () => { calls.push(clock); clock += 1200; return ok(raw({})); } });
    await controller.refresh();
    const text = await controller.command("doctor", "composer", root);
    expect(calls).toHaveLength(1); expect(text).toContain("Hub: running.");
  });
  test("help names every command, the keys and what the companion never does; it reads nothing", async () => {
    const h = harness([]);
    const text = await h.controller.command("help", "composer", root);
    expect(text).toBe(HELP.join("\n")); expect(h.calls).toHaveLength(0);
    for (const word of ["/hub refresh", "/hub console", "/hub doctor", "r refresh", "never approves"]) expect(text).toContain(word);
  });
  test("/hub answers why an opened pane is not shown", async () => {
    const h = harness([ok(raw({}))], {}, () => "terminal narrower than 144 columns");
    expect(await h.controller.command("", "composer", root)).toBe("Hub pane command received. The pane is not shown yet: terminal narrower than 144 columns. Fix: widen the terminal to the width the reason names, or close another pane, then /hub.");
  });
});

describe("R2 pane keys on the registered module", () => {
  async function mounted(ui: { panes?: () => Promise<unknown[]>; open?: () => Promise<unknown> } = {}) {
    const { register } = await import("../hooks/register.tsx");
    type Handler = (host: unknown, event: any, next: (event: any) => Promise<any>) => Promise<any>;
    const hooks = new Map<string, Handler>();
    register((name: string, matcher: unknown, handler?: Handler) => { hooks.set(`${name}${handler && (matcher as any).requestId ? ":pane" : ""}`, (handler ?? matcher) as Handler); }, {});
    let reading: Reading | undefined, runs = 0;
    const logged: string[] = [];
    const host = {
      session: { root: async () => root, version: async () => ({ version: "2.1.337" }) }, fs: { stat: async () => ({ kind: "dir", realPath: root }) },
      process: { run: async () => { runs++; return { stdout: JSON.stringify(raw({ a: peer("idle") })), stderr: "", exitCode: 0, isStdoutTruncated: false, isStderrTruncated: false }; } },
      command: { register: async () => {} },
      state: { set: async (_ref: unknown, value: Reading) => { reading = value; }, get: async (ref: { key: string }) => ({ value: ref.key === "reading" ? reading : undefined, version: 0 }) },
      ui: { panes: async () => [], open: async () => ({ isPlaced: true }), close: async () => {}, resolve: () => ({ Box: "Box", Text: "Text", Button: "Button" }), log: (text: string) => { logged.push(text); }, ...ui },
    };
    const invoke = (name: string, event: any) => hooks.get(name)!(host, event, async passed => passed);
    const previousH = Object.getOwnPropertyDescriptor(globalThis, "h");
    Object.defineProperty(globalThis, "h", { configurable: true, value: (type: unknown, props: Record<string, any> | null, ...children: unknown[]) => ({ type, props: props ?? {}, children }) });
    const restore = () => { if (previousH) Object.defineProperty(globalThis, "h", previousH); else Reflect.deleteProperty(globalThis, "h"); };
    const buttons = async (surface: string) => {
      const tree = await invoke("ui.render:pane", { surface, component: "Pane", requestId: "agent-hub" });
      const keys = (tree.children.at(-1) as { children: { props: Record<string, any> }[] }).children.map(child => child.props);
      return Object.fromEntries(keys.map(props => [props.hotkey, props]));
    };
    return { invoke, buttons, logged, runs: () => runs, restore };
  }
  test("a rejected open is answered with its cause and fix, not a failed command", async () => {
    const m = await mounted({ open: async () => { throw new Error("id held by another plugin"); } });
    try {
      const text = (await m.invoke("command.run", { args: "", origin: { kind: "composer" } })).text;
      expect(text).toContain("the host refused to open it"); expect(text).toContain("Fix: disable the other plugin or hook");
      expect((await m.invoke("command.run", { args: "doctor", origin: { kind: "composer" } })).text).toContain("Pane: not shown: the host refused to open it");
    } finally { m.restore(); }
  });
  test("doctor reports the pane's placement as the host has it now, not the open's earlier answer", async () => {
    let panes: unknown[] = [], opens = 0;
    const m = await mounted({ panes: async () => panes, open: async () => { opens++; return { isPlaced: false, reason: "terminal narrower than 144 columns" }; } });
    try {
      const run = (args: string) => m.invoke("command.run", { args, origin: { kind: "composer" } }).then((r: { text: string }) => r.text);
      expect(await run("")).toContain("The pane is not shown yet: terminal narrower than 144 columns");
      panes = [{ id: "agent-hub", title: "agent-hub", isShown: false, isFocused: false, isPlaced: false }];
      expect(await run("doctor")).toContain("Pane: not shown: terminal narrower than 144 columns.");
      // Doctor's fix says to run /hub again: a waiting pane is opened again, never closed.
      expect(await run("")).toContain("The pane is not shown yet"); expect(opens).toBe(2);
      panes = [{ id: "agent-hub", title: "agent-hub", isShown: true, isFocused: false, isPlaced: true }];
      expect(await run("doctor")).toContain("Pane: no placement problem reported.");
      // Unplaced again with no new open: the earlier column reason no longer applies (#17).
      panes = [{ id: "agent-hub", title: "agent-hub", isShown: false, isFocused: false, isPlaced: false }];
      const again = await run("doctor");
      expect(again).toContain("Pane: not shown: it waits undrawn. Fix: run /hub to open it again");
      expect(again).not.toContain("144 columns"); expect(opens).toBe(2);
    } finally { m.restore(); }
  });
  for (const surface of ["terminal", "desktop"] as const) test(`${surface}: r refreshes once, h logs help, no key logs the project path; after exit no key acts`, async () => {
    const m = await mounted();
    try {
      await m.invoke("session.start", {}); const startRuns = m.runs();
      const keys = await m.buttons(surface);
      expect(Object.keys(keys).sort()).toEqual(["h", "r"]);
      await new Promise(resolve => setTimeout(resolve, 1001));
      await keys.r!.onPress(); expect(m.runs()).toBe(startRuns + 1);
      await keys.h!.onPress(); expect(m.logged).toEqual(HELP);
      expect(m.logged.some(line => line.includes(root))).toBe(false);
      await m.invoke("session.end", { reason: "prompt_input_exit" });
      const count = m.logged.length, runs = m.runs();
      await keys.r!.onPress(); await keys.h!.onPress();
      expect(m.logged).toHaveLength(count); expect(m.runs()).toBe(runs);
    } finally { m.restore(); }
  });
});
