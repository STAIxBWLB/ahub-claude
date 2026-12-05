import type { EngineInterface, Register, RenderElement } from "claude-code";
import { attentionFacts, attentionLines } from "./attention.ts";
import { compactHubToolRow, compactIds, toggledCompactIds } from "./compact.tsx";
import { CompanionController, commandText } from "./controller.ts";
import { HELP } from "./doctor.ts";
import { diffAttention, freshReading, notificationText, signalSettings, statusSummary, type SignalSettings } from "./signals.ts";
import { CompanionError, LIMITS, paneRows, type Reading } from "./status.ts";

const PANE = "agent-hub";
const READING = { plugin: "agent-hub-companion", key: "reading" } as const;
const COMPACT = { plugin: "agent-hub-companion", key: "compactRows" } as const;

async function realRoot($: EngineInterface) {
  const spelling = await $.session.root();
  const stat = await $.fs.stat(spelling, { resolve: true });
  if (stat.kind !== "dir" || !stat.realPath?.startsWith("/")) throw new CompanionError("binding");
  return stat.realPath;
}
const note = (value: unknown): string | undefined => typeof value === "string" && value.trim() ? value.replace(/[\p{Cc}\p{Cf}]+/gu, " ").slice(0, LIMITS.maxText) : undefined;
const validExecutablePath = (path: string): boolean => path.startsWith("/") && path.length <= 1024 && !/[\p{Cc}\p{Cf}]/u.test(path);

function selectedExecutable(path: string): string {
  if (!path) return "ahub";
  if (!validExecutablePath(path)) throw new CompanionError("invalid_path");
  return path;
}

type SessionSignals = {
  notified: Set<string>;
  displayedStatus?: string;
  epoch(): number;
  active(): boolean;
};

async function setStatus($: EngineInterface, settings: SignalSettings, signals: SessionSignals, text: string | undefined): Promise<void> {
  if (settings.statusLine === "summary") {
    signals.displayedStatus = text;
    try { await $.ui.status(text); } catch { /* A surface may lack the optional signal. */ }
  }
}

async function publishSignals($: EngineInterface, settings: SignalSettings, signals: SessionSignals, reading: Reading, root: string, epoch: number): Promise<void> {
  const live = () => signals.active() && signals.epoch() === epoch;
  if (!live()) return;
  const now = Date.now();
  await setStatus($, settings, signals, statusSummary(reading, now));
  if (settings.notify !== "attention" || !freshReading(reading, now) || !live()) return;
  const { raised, cleared } = diffAttention(signals.notified, attentionFacts(reading, root, now));
  for (const key of cleared) {
    if (!live()) return;
    try { await $.ui.cancelNotify(key); if (live()) signals.notified.delete(key); } catch { /* Retry on a later fresh reading. */ }
  }
  for (const [key] of raised) {
    if (!live()) return;
    try {
      const result = await $.ui.notify(notificationText(key), { title: "agent-hub", key });
      if (!result?.isSent) continue;
      if (live()) signals.notified.add(key);
      else await $.ui.cancelNotify(key);
    } catch { /* Retry on a later fresh reading. */ }
  }
}

function createController($: EngineInterface, selected: { root: string; placement?: string }, settings: SignalSettings, signals: SessionSignals): CompanionController {
  return new CompanionController({
    realRoot: async () => {
      const current = await realRoot($);
      // Bind to the session's root, never a cwd or node fallback.
      if (selected.root && selected.root !== current) throw new CompanionError("binding");
      selected.root = current;
      return current;
    },
    now: () => Date.now(),
    executable: () => selectedExecutable(settings.ahubPath),
    run: async call => {
      const started = Date.now();
      const result = await $.process.run([call.executable, ...call.argv], { cwd: call.cwd, timeoutMs: LIMITS.timeoutMs }).catch((error: unknown) => {
        if (Date.now() - started >= LIMITS.timeoutMs) throw new CompanionError("timeout");
        if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") throw new CompanionError("missing_cli");
        throw new CompanionError("unknown");
      });
      if (result.isStdoutTruncated || result.isStderrTruncated) throw new CompanionError("oversized");
      if (new TextEncoder().encode(result.stdout + result.stderr).length > LIMITS.maxOutputBytes) throw new CompanionError("oversized");
      return result;
    },
    publish: async (reading: Reading) => {
      const epoch = signals.epoch();
      await $.state.set(READING, reading);
      await publishSignals($, settings, signals, reading, selected.root, epoch);
    },
    toggle: async () => {
      // A pane waiting undrawn (isPlaced false) is retried, not closed: the person's open is what seats it.
      const pane = (await $.ui.panes()).find(row => row.id === PANE);
      if (pane && pane.isPlaced !== false) { await $.ui.close({ id: PANE }); selected.placement = undefined; return; }
      // The host rejects an open when another plugin holds the id or a hook refuses it: report that instead of failing the command.
      let opened: { isPlaced?: boolean; reason?: string } | void;
      try { opened = await $.ui.open({ id: PANE, title: "agent-hub (fixture only)" }); }
      catch { selected.placement = "the host refused to open it (another plugin may hold the pane id agent-hub, or a hook refused the open)"; return selected.placement; }
      // An older host resolves nothing; only an explicit refusal is reported.
      selected.placement = opened && opened.isPlaced === false ? note(opened.reason) ?? "the surface did not place it" : undefined;
      return selected.placement;
    },
    hostFacts: async () => {
      let claudeCode: string | undefined;
      try { claudeCode = note((await $.session.version()).version); } catch { /* An older host without session.version: unknown stays unknown. */ }
      // The host keeps an unplaced pane open and seats it later (a wider terminal, the person's open): ask it now, not the cached answer.
      let paneNote = selected.placement;
      try {
        const pane = (await $.ui.panes()).find(row => row.id === PANE);
        // No pane listed: either closed (nothing to report) or the host refused the open, which stays reported until /hub retries.
        paneNote = !pane ? (selected.placement?.startsWith("the host refused") ? selected.placement : undefined)
          : pane.isPlaced === false ? selected.placement ?? "it waits undrawn" : undefined;
      } catch { /* An older host without panes(): the open's answer stands. */ }
      const pathState = !settings.ahubPath ? "unset" : validExecutablePath(settings.ahubPath) ? "set" : "invalid";
      return { claudeCode, paneNote, settings: [`statusLine ${settings.statusLine}`, `notify ${settings.notify}`, `ahubPath ${pathState}`] };
    },
  });
}

/** Uses declared 2.1.337 host APIs only (re-pinned from 2.1.319 in #4 R0). Loading is optional and not native-qualified. */
export const register: Register = (on, options) => {
  const settings = signalSettings(options);
  let controller: CompanionController | undefined;
  const selected: { root: string; placement?: string } = { root: "" };
  let uiEpoch = 0, uiActive = true;
  const signals: SessionSignals = { notified: new Set(), epoch: () => uiEpoch, active: () => uiActive };
  on("session.start", async ($, e, next) => {
    await $.command.register({ name: "hub", description: "Read-only hub pane: /hub, /hub refresh, /hub console, /hub doctor, /hub help" });
    await (controller ??= createController($, selected, settings, signals)).event("session.start");
    return next(e);
  });
  on("command.run", { command: "hub" }, async ($, e) => {
    // A non-person origin cannot instantiate a controller or read even the root.
    const answer = e.origin.kind === "composer" ? await (controller ??= createController($, selected, settings, signals)).command(e.args, e.origin.kind, selected.root) : commandText(e.args, selected.root);
    return { text: selected.root || e.args !== "console" ? answer : "Hub project is unavailable. Run /hub refresh." };
  });
  on("turn.complete", async ($, e, next) => {
    const result = await next(e);
    if (e.agentId === undefined) {
      try { await (controller ??= createController($, selected, settings, signals)).event("turn.end"); } catch { /* Display failures cannot replace the completed turn. */ }
    }
    return result;
  });
  on("tool.call", async ($, e, next) => {
    const result = await next(e);
    if (e.agentId === undefined) {
      try { await (controller ??= createController($, selected, settings, signals)).event("tool.done", e.tool); } catch { /* Display failures cannot replace a tool result. */ }
    }
    return result;
  });
  on("session.end", async ($, e, next) => {
    uiEpoch++;
    if (e.reason === "clear") controller?.clearSession();
    else { controller?.disable(); uiActive = false; }
    for (const key of signals.notified) {
      try { await $.ui.cancelNotify(key); } catch { /* Continue clearing this session's other keys. */ }
    }
    signals.notified.clear();
    await setStatus($, settings, signals, undefined);
    try {
      const held = await $.state.get(COMPACT);
      if (compactIds(held.value?.expandedIds).length) await $.state.set(COMPACT, { expandedIds: [] });
    } catch { /* UI cleanup cannot replace the session end. */ }
    return next(e);
  });
  on("ui.render", { component: "AbovePrompt" }, async ($, e, next) => {
    if (!uiActive || !["terminal", "desktop"].includes(e.surface)) return next(e);
    if (e.props.hasSurvey !== false && settings.statusLine !== "summary") return next(e);
    const epoch = uiEpoch;
    const { value } = await $.state.get(READING);
    if (!uiActive || epoch !== uiEpoch) return next(e);
    const reading = value ?? { state: "unknown" };
    const now = Date.now();
    if (signals.displayedStatus !== undefined && !freshReading(reading, now)) await setStatus($, settings, signals, undefined);
    if (!uiActive || epoch !== uiEpoch || e.props.hasSurvey !== false) return next(e);
    const rows = attentionLines(reading, selected.root, now);
    if (!rows.length) return next(e);
    const original = await next(e);
    if (!uiActive || epoch !== uiEpoch) return original;
    const { Box, Text } = $.ui.resolve(e);
    return h(Box, { flexDirection: "column" }, original, ...rows.map((line, i) => h(Text, { key: `attention-${i}` }, line))) as RenderElement;
  });
  on("ui.render", { component: "ToolUse" }, async ($, e, next) => {
    if (!uiActive || !["terminal", "desktop", "vscode", "mobile"].includes(e.surface) || e.props.isExpanded === true || e.requestId !== e.props.tool_use_id) return next(e);
    const summary = compactHubToolRow(e.props);
    const toolUseId = e.props.tool_use_id;
    if (summary === undefined) return next(e);
    const epoch = uiEpoch;
    const { value } = await $.state.get(COMPACT);
    if (!uiActive || epoch !== uiEpoch) return next(e);
    const expanded = compactIds(value?.expandedIds).includes(toolUseId);
    const original = expanded ? await next(e) : undefined;
    if (!uiActive || epoch !== uiEpoch) return expanded ? original as RenderElement : next(e);
    const { Box, Button, Text } = $.ui.resolve(e);
    return h(Box, { flexDirection: "column" },
      h(Box, {}, h(Text, {}, summary), h(Button, {
        key: "toggle-original", label: expanded ? "Hide original" : "Show original",
        onPress: async () => {
          if (!uiActive || epoch !== uiEpoch) return;
          const held = await $.state.get(COMPACT);
          if (!uiActive || epoch !== uiEpoch) return;
          await $.state.set(COMPACT, { expandedIds: toggledCompactIds(held.value?.expandedIds, toolUseId) }, { ifVersion: held.version });
        },
      })), ...(original === undefined ? [] : [original])) as RenderElement;
  });
  // The matcher spells the pane id as a literal (it equals PANE), so the surface ledger reads the value the host matches.
  on("ui.render", { component: "Pane", requestId: "agent-hub" }, async ($, e) => {
    const { Box, Text, Button } = $.ui.resolve(e);
    const epoch = uiEpoch;
    const { value } = await $.state.get(READING);
    const live = () => uiActive && epoch === uiEpoch;
    // Each key is the person's press in this pane: at most one bounded read, or a dim transcript line the model never reads.
    const keys = [
      { key: "refresh", label: "Refresh", hotkey: "r", onPress: async () => { if (live()) await controller?.refresh(); } },
      { key: "help", label: "Help", hotkey: "h", onPress: () => { if (live()) for (const line of HELP) $.ui.log(line); } },
    ];
    return h(Box, { flexDirection: "column" },
      ...paneRows(value ?? { state: "unknown" }, Date.now(), selected.root).map((row, i) => h(Text, { key: String(i), ...(row.tone === "heading" ? { bold: true } : row.tone === "warning" ? { color: "warning" } : row.tone === "dim" ? { dimColor: true } : {}) }, row.text)),
      h(Box, { key: "keys", flexDirection: "row", gap: 1 }, ...keys.map(props => h(Button, props)))) as RenderElement;
  });
};
