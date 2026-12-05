import type { EngineInterface, Register, RenderElement } from "claude-code";
import { attentionFacts, attentionLines } from "./attention.ts";
import { activityLines, closeRow, EMPTY, openRow, type Activity } from "./activity.ts";
import { compactHubToolRow, compactId, compactIds, hubToolMeta, toggledCompactIds } from "./compact.tsx";
import { CompanionController, commandText } from "./controller.ts";
import { HELP } from "./doctor.ts";
import { diffAttention, freshReading, knownAbsent, notificationText, signalSettings, statusSummary, type SignalSettings } from "./signals.ts";
import { CompanionError, LIMITS, paneRows, type Reading } from "./status.ts";

const PANE = "agent-hub";
const READING = { plugin: "agent-hub-companion", key: "reading" } as const;
const SIGNALS = { plugin: "agent-hub-companion", key: "signals" } as const;
const COMPACT = { plugin: "agent-hub-companion", key: "compactRows" } as const;
/** Rows (#9): one member of the `activity` family per plugin copy and conversation. The copy keeps its rows in memory
 * and writes them whole to its own member, one write at a time, never reading a member back: no older copy (before a
 * reload) and no retired conversation (before /clear) ever writes the member the pane reads. */
type ActivityLog = { id: string; value: Activity; writing?: Promise<void>; dirty?: boolean; unwritten?: boolean; retired?: true };
const freshLog = (copy: string, epoch: number): ActivityLog => ({ id: `${copy}.${epoch}`, value: EMPTY });
/** Applies `change` in memory and writes the whole list. A retired log takes no change. */
function changeActivity($: EngineInterface, log: ActivityLog, change: (activity: Activity) => Activity): Promise<void> {
  if (log.retired) return Promise.resolve();
  const after = change(log.value);
  // An unchanged list is written again only while the last write failed, so a later change retries it.
  if (after === log.value && !log.unwritten) return Promise.resolve();
  log.value = after;
  // The pane draws this record, so it is drawn again now, whatever becomes of the write.
  try { $.ui.invalidate("ui.render"); } catch { /* The next redraw shows it. */ }
  return flushActivity($, log);
}
/** At most one write in flight per log, and at most one more owed: changes made meanwhile only mark the list dirty,
 * and the write in flight writes the latest list again when it settles. A failed write is healed by the next. A write
 * that never settles holds no queue: later changes just keep the list in memory. */
function flushActivity($: EngineInterface, log: ActivityLog): Promise<void> {
  if (log.writing) { log.dirty = true; return log.writing; }
  // The marker is in place before the host is called, so even a write that throws at once clears it again; it is
  // cleared in the same step as the last dirty check, so no change can mark it in between and be lost.
  let settle!: () => void;
  const run = new Promise<void>(resolve => { settle = resolve; });
  log.writing = run;
  void (async () => {
    try {
      do {
        log.dirty = false;
        try { await $.state.set({ plugin: "agent-hub-companion", key: "activity", id: log.id }, log.value); log.unwritten = false; } catch { log.unwritten = true; /* The next change writes the whole list again. */ }
      } while (log.dirty);
    } finally { log.writing = undefined; settle(); }
  })();
  return run;
}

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
  /** This activation's claim in $.state, one more than the last at each session.start: a settings reload starts a new
   * activation and raises no session.end, so an older one that finds a higher claim stops (fenced) and takes back
   * what it sends afterwards. 0 until claimed. */
  owner: number;
  fenced?: boolean;
  /** Set when the session exits or unloads (not on /clear): written with the signals so a fenced activation knows. */
  ended?: boolean;
  /** This activation's bookkeeping, the authority while it runs; $.state only carries it across a settings reload. */
  sent?: SentSignals;
  /** The bookkeeping as last written to $.state. */
  saved?: string;
  /** Bumped by each publish and by session end, so an older reconcile stops issuing effects. A render never bumps it. */
  generation: number;
  /** Keys whose notify has not settled: never raised twice, never cancelled before it is out. */
  sending: Set<string>;
  /** Sending keys a later reading proved gone (or notify turned off): cancelled as soon as their send settles. */
  revoke: Set<string>;
};

const record = (signals: SessionSignals, sent: SentSignals) => JSON.stringify({ notified: sent.notified, showingStatus: sent.showingStatus, owner: signals.owner, ...(signals.ended ? { ended: true } : {}) });

/** A fenced activation's send that went out: the owner picks the key up at its next reconcile, or, once the session
 * has ended, nobody will, so it is taken back here. */
async function handOver($: EngineInterface, key: string): Promise<void> {
  const { value } = await $.state.get(SIGNALS);
  if (!value || value.ended) { await $.ui.cancelNotify(key); return; }
  if (!value.notified.includes(key)) await $.state.set(SIGNALS, { ...value, notified: [...value.notified, key] });
}

/** True once another activation owns the signals; checked against $.state, which outlives the module. */
async function fenced($: EngineInterface, signals: SessionSignals): Promise<boolean> {
  if (signals.fenced) return true;
  try {
    const { value } = await $.state.get(SIGNALS);
    if ((value?.owner ?? 0) > signals.owner) signals.fenced = true;
  } catch { /* Unknown: not fenced. */ }
  return signals.fenced === true;
}

async function sentSignals($: EngineInterface, signals: SessionSignals): Promise<SentSignals> {
  if (signals.sent) return signals.sent;
  const { value } = await $.state.get(SIGNALS);
  // Checked again after the read: a concurrent caller may have loaded and changed it meanwhile.
  if (!signals.sent) {
    signals.sent = { notified: value?.notified ? [...value.notified] : [], showingStatus: value?.showingStatus === true };
    signals.saved = JSON.stringify({ notified: signals.sent.notified, showingStatus: signals.sent.showingStatus, owner: value?.owner ?? 0 });
  }
  return signals.sent;
}

/** Best effort, and only when changed: a refused write leaves memory the authority, and the next event writes again.
 * Never from ui.render, where the host refuses it. */
async function persistSignals($: EngineInterface, signals: SessionSignals): Promise<void> {
  const next = signals.sent && record(signals, signals.sent);
  if (!next || next === signals.saved || await fenced($, signals)) return;
  try { await $.state.set(SIGNALS, JSON.parse(next)); signals.saved = next; } catch { /* Written by the next event. */ }
}

/** Takes the signals over from any earlier activation of this session (see SessionSignals.owner). */
async function claimSignals($: EngineInterface, settings: SignalSettings, signals: SessionSignals): Promise<void> {
  if (signals.owner) return;
  const { value } = await $.state.get(SIGNALS);
  // Nothing to take over and nothing to show: no state is written at all.
  if (value === undefined && settings.statusLine === "off" && settings.notify === "off") return;
  await sentSignals($, signals);
  signals.owner = (value?.owner ?? 0) + 1;
  await persistSignals($, signals);
}

async function reconcileSignals($: EngineInterface, settings: SignalSettings, signals: SessionSignals, reading: Reading, root: string, epoch: number): Promise<void> {
  const generation = ++signals.generation;
  const live = () => signals.active() && signals.epoch() === epoch && !signals.fenced;
  const current = () => live() && signals.generation === generation;
  const sent = await sentSignals($, signals);
  if (await fenced($, signals)) return;
  {
    // A send the activation before a settings reload finished afterwards is handed over in $.state: adopt it.
    try {
      const { value } = await $.state.get(SIGNALS), seen: string[] = signals.saved ? JSON.parse(signals.saved).notified : [];
      // Only keys another activation wrote since this one last read or wrote $.state.
      for (const key of value?.notified ?? []) if (!seen.includes(key) && !sent.notified.includes(key)) sent.notified.push(key);
    } catch { /* Memory stays the authority. */ }
  }
  if (!current()) return;
  const now = Date.now(), fresh = freshReading(reading, now);
  const text = settings.statusLine === "summary" ? statusSummary(reading, now) : undefined;
  if (text !== undefined || sent.showingStatus) {
    // Marked before the call: a lost race errs toward a later clear, which is harmless.
    if (text !== undefined) sent.showingStatus = true;
    try {
      await $.ui.status(text);
      if (text === undefined && current()) sent.showingStatus = false;
      if (text !== undefined && !live()) await $.ui.status(undefined);
    } catch { /* Retried by a later event. */ }
  }
  const wanted = fresh && settings.notify === "attention" ? attentionFacts(reading, root, now) : new Map<string, string>();
  const { raised, cleared } = diffAttention(new Set(sent.notified), wanted);
  for (const key of signals.sending) {
    if (wanted.has(key)) signals.revoke.delete(key);
    else if (settings.notify === "off" || fresh && knownAbsent(reading, key, now)) signals.revoke.add(key);
  }
  for (const key of cleared) {
    if (!current()) break;
    // With notify on, only a fresh reading that proves the fact gone cancels; unknown data keeps the notification.
    if (settings.notify !== "off" && !(fresh && knownAbsent(reading, key, now))) continue;
    // Forgotten before the await, so a newer reading that proves the fact back raises it again. isSent false means no
    // host holds it (a terminal): nothing to take back. Only a rejected cancel is recorded again for a retry.
    sent.notified = sent.notified.filter(other => other !== key);
    try { await $.ui.cancelNotify(key); } catch { if (!sent.notified.includes(key)) sent.notified.push(key); }
  }
  for (const [key] of raised) {
    if (!current()) break;
    if (signals.sending.has(key)) continue;
    signals.sending.add(key);
    // Recorded however the send ends, even superseded: the person's Notification hooks ran first and must not run
    // again for an unchanged fact, whether a host then took it (isSent), had none, or the write failed.
    try { await $.ui.notify(notificationText(key), { title: "agent-hub", key }); } catch { /* Recorded all the same. */ }
    try {
      if (await fenced($, signals)) await handOver($, key);
      else if (signals.revoke.delete(key) || !live()) await $.ui.cancelNotify(key);
      else sent.notified.push(key);
    } catch { /* A host that refuses the cancel holds nothing to retry. */ } finally { signals.sending.delete(key); signals.revoke.delete(key); }
  }
  if (live()) await persistSignals($, signals);
}

/** ui.render may not write $.state: it only takes down a stale or disabled status line, in memory, and leaves
 * notifications to the next event, which can record their cancellation. A publish since the render began owns the
 * status line, and the render stands aside. */
async function retireSignals($: EngineInterface, settings: SignalSettings, signals: SessionSignals, reading: Reading): Promise<void> {
  const generation = signals.generation, current = () => signals.generation === generation;
  const sent = await sentSignals($, signals);
  if (current() && sent.showingStatus && !(settings.statusLine === "summary" && freshReading(reading, Date.now()))) {
    try { await $.ui.status(undefined); if (current()) sent.showingStatus = false; } catch { /* Retried by a later event. */ }
  }
}

/** Awaited by session.end, which the host bounds (1.5 s for the hook and its $ waits) and after which an unloaded
 * plugin's $ stops answering. The status line goes first; cancellation works on a snapshot, so a publish after /clear
 * keeps what it records meanwhile. */
async function clearSignals($: EngineInterface, signals: SessionSignals, ended: boolean): Promise<void> {
  const generation = ++signals.generation;
  if (ended) signals.ended = true;
  for (const key of signals.sending) signals.revoke.add(key);
  const sent = await sentSignals($, signals);
  if (sent.showingStatus) {
    try { await $.ui.status(undefined); if (signals.generation === generation) sent.showingStatus = false; } catch { /* Try again if the session continues. */ }
  }
  const keys = sent.notified;
  sent.notified = [];
  for (const key of keys) {
    try { await $.ui.cancelNotify(key); } catch { sent.notified.push(key); }
  }
  await persistSignals($, signals);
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
        // The fake host sets code; Claude Code 2.1.337 rejects with a HooksError whose message alone names the cause, right after the
        // executable it echoes: "<plugin>: $.process.run(<executable>) failed to start: ENOENT: ..." (#30). Read the cause there, never in the path.
        const head = `$.process.run(${call.executable}) failed to start: `;
        const message = typeof error === "object" && error !== null && "message" in error && typeof error.message === "string" ? error.message : "";
        const at = message.indexOf(head);
        const notFound = (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") || (at >= 0 && message.startsWith("ENOENT:", at + head.length));
        if (notFound) throw new CompanionError(settings.ahubPath ? "missing_path" : "missing_cli");
        throw new CompanionError("unknown");
      });
      if (result.isStdoutTruncated || result.isStderrTruncated) throw new CompanionError("oversized");
      if (new TextEncoder().encode(result.stdout + result.stderr).length > LIMITS.maxOutputBytes) throw new CompanionError("oversized");
      return result;
    },
    publish: async (reading: Reading) => {
      const epoch = signals.epoch();
      await $.state.set(READING, reading);
      // Not awaited: a notification channel that never settles must not hold a turn or tool result open.
      reconcileSignals($, settings, signals, reading, selected.root, epoch).catch(() => { /* Optional signals cannot invalidate the reading. */ });
    },
    toggle: async () => {
      // A pane waiting undrawn (isPlaced false) is retried, not closed: the person's open is what seats it.
      const pane = (await $.ui.panes()).find(row => row.id === PANE);
      if (pane && pane.isPlaced !== false) { await $.ui.close({ id: PANE }); selected.placement = undefined; return; }
      // The host rejects an open when another plugin holds the id or a hook refuses it: report that instead of failing the command.
      let opened: { isPlaced?: boolean; reason?: string } | void;
      try { opened = await $.ui.open({ id: PANE, title: "agent-hub" }); }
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
        // Placed now: the open's reason is spent, so a later wait shows a fresh reason or the generic fix (#17).
        if (pane && pane.isPlaced !== false) selected.placement = undefined;
        // No pane listed: either closed (nothing to report) or the host refused the open, which stays reported until /hub retries.
        paneNote = !pane ? (selected.placement?.startsWith("the host refused") ? selected.placement : undefined)
          : pane.isPlaced === false ? selected.placement ?? "it waits undrawn" : undefined;
      } catch { /* An older host without panes(): the open's answer stands. */ }
      const pathState = !settings.ahubPath ? "unset" : validExecutablePath(settings.ahubPath) ? "set" : "invalid";
      return { claudeCode, paneNote, settings: [`statusLine ${settings.statusLine}`, `notify ${settings.notify}`, `ahubPath ${pathState}`] };
    },
  });
}

/** Uses declared 2.1.337 host APIs only (re-pinned from 2.1.319 in #4 R0). Loading is optional; native qualification per surface is in support-matrix.json. */
export const register: Register = (on, options) => {
  const settings = signalSettings(options);
  // userConfig activityRows: "off" (default) | "on" (#9). Off registers nothing new and stores nothing.
  const activityOn = (options as { activityRows?: unknown } | undefined)?.activityRows === "on";
  let activitySeq = 0;
  // ponytail: each reload and /clear leaves one small unread member in session-only state; prune if that ever shows.
  const copy = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  let activityLog = freshLog(copy, 0);
  let controller: CompanionController | undefined;
  const selected: { root: string; placement?: string } = { root: "" };
  let uiEpoch = 0, uiActive = true;
  const signals: SessionSignals = { epoch: () => uiEpoch, active: () => uiActive, owner: 0, generation: 0, sending: new Set(), revoke: new Set() };
  on("session.start", async ($, e, next) => {
    await $.command.register({ name: "hub", description: "Read-only hub pane: /hub, /hub refresh, /hub console, /hub doctor, /hub help" });
    controller ??= createController($, selected, settings, signals);
    try { await claimSignals($, settings, signals); } catch { /* Unclaimed signals still work; only reload fencing is lost. */ }
    const { value: held } = await $.state.get(READING);
    if (held === undefined || !freshReading(held, Date.now())) await controller.event("session.start");
    else {
      // A fresh reading already in this session means a reload (a settings change): apply the new settings, never read.
      try { selected.root ||= await realRoot($); } catch { /* The next read binds it. */ }
      // Not awaited, as after a read: a notification that never settles must not hold the start open.
      reconcileSignals($, settings, signals, held, selected.root, uiEpoch).catch(() => { /* Optional signals cannot replace the start. */ });
    }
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
    let row: string | undefined;
    // The call's conversation: after /clear its log is retired and takes no change.
    const log = activityLog;
    if (activityOn && e.agentId === undefined) {
      try {
        const meta = hubToolMeta(e.tool, e);
        if (meta) {
          const id = compactId(e.tool_use_id) ? e.tool_use_id : `call-${++activitySeq}`, now = Date.now();
          // Not awaited (nor the closes below): the queue keeps open before close, and neither the call nor the
          // refresh after it waits on a row write, so rows never shift a read across the refresh throttle.
          changeActivity($, log, activity => openRow(activity, meta, id, now)).catch(() => { /* Row faults cannot touch the call. */ });
          row = id;
        }
      } catch { row = undefined; /* Row faults cannot touch the call. */ }
    }
    let result: Awaited<ReturnType<typeof next>>;
    // "interrupted" only when next(e) rejects: Claude Code 2.1.337 resolves an interrupted call as isError with no separate
    // flag at tool.call (ToolCallResult), so such a call closes as "error"; isInterrupted exists only on render props (ToolUse, ToolGroup), which this hook cannot see.
    try { result = await next(e); } catch (error) {
      if (row) { const id = row, now = Date.now(); changeActivity($, log, activity => closeRow(activity, id, "interrupted", now)).catch(() => { /* Row faults cannot replace the interruption. */ }); }
      throw error;
    }
    if (row) try {
      const id = row, now = Date.now(), errored = !!result && typeof result === "object" && (("isError" in result && result.isError === true) || ("deny" in result && typeof result.deny === "string"));
      changeActivity($, log, activity => closeRow(activity, id, errored ? "error" : "returned", now)).catch(() => { /* Row faults cannot replace a tool result. */ });
    } catch {
      // An outcome that cannot be read closes as returned, never left running; the result itself passes unchanged.
      const id = row, now = Date.now();
      changeActivity($, log, activity => closeRow(activity, id, "returned", now)).catch(() => { /* Row faults cannot replace a tool result. */ });
    }
    if (e.agentId === undefined) {
      try { await (controller ??= createController($, selected, settings, signals)).event("tool.done", e.tool); } catch { /* Display failures cannot replace a tool result. */ }
    }
    return result;
  });
  on("session.end", async ($, e, next) => {
    uiEpoch++;
    if (e.reason === "clear") controller?.clearSession();
    else { controller?.disable(); uiActive = false; }
    if (activityOn) {
      // At the boundary, before any await: the next conversation starts on a fresh member at once, and the retired
      // one is emptied by its own writer, unawaited.
      const retired = activityLog;
      activityLog = freshLog(copy, uiEpoch);
      retired.value = EMPTY; retired.retired = true;
      flushActivity($, retired).catch(() => { /* The pane no longer reads it. */ });
      // A drawn pane is subscribed to the retired member, whose empty write may wait behind a stalled one: draw it
      // again now, so it reads the fresh member.
      try { $.ui.invalidate("ui.render"); } catch { /* The next redraw reads the fresh member. */ }
    }
    try { await clearSignals($, signals, e.reason !== "clear"); } catch { /* Optional signal cleanup cannot replace the session end. */ }
    try {
      const held = await $.state.get(COMPACT);
      if (compactIds(held.value?.expandedIds).length) await $.state.set(COMPACT, { expandedIds: [] });
    } catch { /* UI cleanup cannot replace the session end. */ }
    return next(e);
  });
  if (activityOn) on("prompt.submit", async ($, e, next) => {
    // The error count stands until the person's next composer prompt. The reset is not awaited: the prompt passes
    // untouched and undelayed, so this hook observes a submission and never intercepts one.
    if (e.origin.kind === "composer") {
      changeActivity($, activityLog, activity => activity.errors ? { rows: activity.rows, errors: 0 } : activity).catch(() => { /* Display state cannot replace a prompt. */ });
    }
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
    let activity: ReturnType<typeof activityLines> | undefined;
    // Optional rows: a fault reading or formatting them leaves the rest of the pane as it was. A draw that began
    // before a /clear reads the retired conversation's moment, so it shows no rows.
    if (activityOn) try {
      // The rows come from this copy's own record in memory, for the current conversation as the draw ends. The read
      // only subscribes the draw to the current member (its writes redraw the pane) and is not awaited, so a stalled
      // or failing read never holds or breaks the rest of the pane.
      $.state.get({ plugin: "agent-hub-companion", key: "activity", id: activityLog.id }).catch(() => { /* The next write redraws. */ });
      activity = activityLines(activityLog.value, Date.now());
    } catch { activity = undefined; }
    const live = () => uiActive && epoch === uiEpoch;
    // Each key is the person's press in this pane: at most one bounded read, or a dim transcript line the model never reads.
    const keys = [
      { key: "refresh", label: "Refresh", hotkey: "r", onPress: async () => { if (live()) await controller?.refresh(); } },
      { key: "help", label: "Help", hotkey: "h", onPress: () => { if (live()) for (const line of HELP) $.ui.log(line); } },
    ];
    return h(Box, { flexDirection: "column" },
      ...paneRows(value ?? { state: "unknown" }, Date.now(), selected.root, activity).map((row, i) => h(Text, { key: String(i), ...(row.tone === "heading" ? { bold: true } : row.tone === "warning" ? { color: "warning" } : row.tone === "dim" ? { dimColor: true } : {}) }, row.text)),
      h(Box, { key: "keys", flexDirection: "row", gap: 1 }, ...keys.map(props => h(Button, props)))) as RenderElement;
  });
};
