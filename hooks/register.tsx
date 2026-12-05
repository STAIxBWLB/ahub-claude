import type { EngineInterface, Register, RenderElement } from "claude-code";
import { attentionFacts, attentionLines } from "./attention.ts";
import { compactHubToolRow, compactIds, toggledCompactIds } from "./compact.tsx";
import { CompanionController, commandText } from "./controller.ts";
import { HELP } from "./doctor.ts";
import { diffAttention, freshReading, knownAbsent, notificationText, signalSettings, statusSummary, type SignalSettings } from "./signals.ts";
import { CompanionError, LIMITS, paneRows, type Reading } from "./status.ts";

const PANE = "agent-hub";
const READING = { plugin: "agent-hub-companion", key: "reading" } as const;
const SIGNALS = { plugin: "agent-hub-companion", key: "signals" } as const;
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

type SentSignals = { notified: string[]; showingStatus: boolean };
type SessionSignals = {
  epoch(): number;
  active(): boolean;
  /** This activation's bookkeeping, the authority while it runs; $.state only carries it across a settings reload. */
  sent?: SentSignals;
  /** Publish reconciles run one after another, so none is dropped while another is in flight. */
  queue: Promise<void>;
  /** The bookkeeping changed since it was last written (a render retired something, or a write was refused). */
  dirty?: boolean;
};

async function sentSignals($: EngineInterface, signals: SessionSignals): Promise<SentSignals> {
  if (signals.sent) return signals.sent;
  const { value } = await $.state.get(SIGNALS);
  // Checked again after the read: a concurrent caller may have loaded and changed it meanwhile.
  return signals.sent ??= { notified: value?.notified ? [...value.notified] : [], showingStatus: value?.showingStatus === true };
}

/** Best effort, and only when changed: a refused write leaves memory the authority and dirty, so the next non-render
 * event writes again. Never from ui.render. */
async function persistSignals($: EngineInterface, signals: SessionSignals, sent: SentSignals, before: string): Promise<void> {
  if (!signals.dirty && JSON.stringify(sent) === before) return;
  try { await $.state.set(SIGNALS, { notified: [...sent.notified], showingStatus: sent.showingStatus }); signals.dirty = false; } catch { signals.dirty = true; }
}

async function reconcileSignals($: EngineInterface, settings: SignalSettings, signals: SessionSignals, reading: Reading, root: string, epoch: number): Promise<void> {
  const live = () => signals.active() && signals.epoch() === epoch;
  if (!live()) return;
  const sent = await sentSignals($, signals), before = JSON.stringify(sent);
  if (!live()) return;
  const now = Date.now(), fresh = freshReading(reading, now);
  try {
    const text = settings.statusLine === "summary" ? statusSummary(reading, now) : undefined;
    if (text !== undefined || sent.showingStatus) {
      try {
        await $.ui.status(text);
        sent.showingStatus = text !== undefined;
        if (!live() && text !== undefined) { await $.ui.status(undefined); sent.showingStatus = false; return; }
      } catch { /* Retried by a later event. */ }
    }
    const wanted = fresh && settings.notify === "attention" ? attentionFacts(reading, root, now) : new Map<string, string>();
    const { raised, cleared } = diffAttention(new Set(sent.notified), wanted);
    for (const key of cleared) {
      if (!live()) return;
      // With notify on, only a fresh reading that proves the fact gone cancels; unknown data keeps the notification.
      if (settings.notify !== "off" && !(fresh && knownAbsent(reading, key, now))) continue;
      try {
        // isSent false means no host holds it (a terminal): nothing to take back, and the fact may rise again.
        await $.ui.cancelNotify(key);
        sent.notified = sent.notified.filter(other => other !== key);
      } catch { /* Kept, so a later event retries the cancellation. */ }
    }
    for (const [key] of raised) {
      if (!live()) return;
      try {
        if (!(await $.ui.notify(notificationText(key), { title: "agent-hub", key }))?.isSent) continue;
        if (!live()) { await $.ui.cancelNotify(key); return; }
        sent.notified.push(key);
      } catch { /* Not sent: a later fresh reading raises it again. */ }
    }
  } finally {
    if (live()) await persistSignals($, signals, sent, before);
  }
}

/** ui.render may not write $.state: retire a stale or disabled status line and disabled notifications in memory only. */
async function retireSignals($: EngineInterface, settings: SignalSettings, signals: SessionSignals, reading: Reading): Promise<void> {
  const sent = await sentSignals($, signals);
  if (sent.showingStatus && !(settings.statusLine === "summary" && freshReading(reading, Date.now()))) {
    try { await $.ui.status(undefined); sent.showingStatus = false; signals.dirty = true; } catch { /* Retried by a later event. */ }
  }
  if (settings.notify !== "off") return;
  for (const key of [...sent.notified]) {
    try { await $.ui.cancelNotify(key); sent.notified = sent.notified.filter(other => other !== key); signals.dirty = true; } catch { /* Retried by a later event. */ }
  }
}

async function clearSignals($: EngineInterface, signals: SessionSignals): Promise<void> {
  const sent = await sentSignals($, signals), before = JSON.stringify(sent);
  const remaining: string[] = [];
  for (const key of sent.notified) {
    try { await $.ui.cancelNotify(key); } catch { remaining.push(key); }
  }
  sent.notified = remaining;
  if (sent.showingStatus) {
    try { await $.ui.status(undefined); sent.showingStatus = false; } catch { /* Try again if the session continues. */ }
  }
  await persistSignals($, signals, sent, before);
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
        if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") throw new CompanionError(settings.ahubPath ? "missing_path" : "missing_cli");
        throw new CompanionError("unknown");
      });
      if (result.isStdoutTruncated || result.isStderrTruncated) throw new CompanionError("oversized");
      if (new TextEncoder().encode(result.stdout + result.stderr).length > LIMITS.maxOutputBytes) throw new CompanionError("oversized");
      return result;
    },
    publish: async (reading: Reading) => {
      const epoch = signals.epoch();
      await $.state.set(READING, reading);
      const run = signals.queue.then(() => reconcileSignals($, settings, signals, reading, selected.root, epoch));
      // Not awaited: a notification channel that never settles must not hold a turn or tool result open.
      signals.queue = run.catch(() => { /* Optional signals cannot invalidate the reading. */ });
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
  const signals: SessionSignals = { epoch: () => uiEpoch, active: () => uiActive, queue: Promise.resolve() };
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
    try { await clearSignals($, signals); } catch { /* Optional signal cleanup cannot replace the session end. */ }
    try {
      const held = await $.state.get(COMPACT);
      if (compactIds(held.value?.expandedIds).length) await $.state.set(COMPACT, { expandedIds: [] });
    } catch { /* UI cleanup cannot replace the session end. */ }
    return next(e);
  });
  on("ui.render", { component: "AbovePrompt" }, async ($, e, next) => {
    if (!uiActive || !["terminal", "desktop"].includes(e.surface)) return next(e);
    const epoch = uiEpoch;
    const { value } = await $.state.get(READING);
    if (!uiActive || epoch !== uiEpoch) return next(e);
    const reading = value ?? { state: "unknown" };
    const now = Date.now();
    try { await retireSignals($, settings, signals, reading); } catch { /* Optional signals cannot replace the band. */ }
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
