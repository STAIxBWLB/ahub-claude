/** Closed public projection. No host, filesystem, process or persistence access. */
export const LIMITS = { timeoutMs: 5000, maxOutputBytes: 262144, maxRows: 256, maxText: 240 } as const;
/** The contract's `since` (contract/companion-cli-v1.json). An older hub reads as unavailable_version. */
export const MIN_AHUB = "0.37.0";
/** A release with an optional pre-release and optional build metadata, in that order (semver). */
export const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
/** Dotted numeric comparison; at an equal release a pre-release (0.37.0-rc.1) is older than the release (semver). Build metadata is ignored. */
export const older = (version: string, than: string): boolean => {
  const a = version.split("+")[0]!.split("-")[0]!.split(".").map(Number), b = than.split(".").map(Number);
  for (let i = 0; i < 3; i++) if (a[i]! !== b[i]!) return a[i]! < b[i]!;
  return /^[^+]*-/.test(version) && !than.includes("-");
};
export type Binding = { root: string; projectId: string };
export type State = "running" | "stale" | "partial" | "offline" | "unavailable_version" | "unknown" | "binding" | "missing_cli" | "invalid_path" | "missing_path" | "timeout" | "nonzero" | "oversized" | "unrecognized";
export type Peer = { id: string; state: string; queued?: number; attached?: boolean; needsReview?: number; budgetPaused?: boolean; contextUsed?: number; contextMark?: "!" | "!!" };
export type PermissionAttention = { until: number; peer?: string };
export type Reading = { state: State; fetchedAt?: number; version?: string; permission?: PermissionAttention; permissionAbsent?: true; peers?: Peer[]; tasks?: { state: string; count: number }[]; missing?: string[] };
export const SENTENCES: Record<State, string> = {
  running: "Hub reading is current.", stale: "Hub reading is older than 60 seconds. Run /hub refresh.",
  partial: "Some public fields are unavailable; unknown values are not zero.",
  offline: "No hub is running for this project. Run ahub up yourself in a terminal.",
  unavailable_version: "This hub is older than agent-hub 0.37.0 or cannot supply the companion's public fields.",
  unknown: "Hub status is unknown. Run /hub refresh.",
  binding: "The hub identity does not match the session project binding. Check the selected project and start a new session.",
  missing_cli: "The ahub executable is unavailable.", missing_path: "The ahubPath setting points to no executable.", invalid_path: "The ahubPath setting must be an absolute path to the hub executable.", timeout: "The ahub read timed out.",
  nonzero: "The ahub read failed.", oversized: "The ahub output exceeded the byte limit and was discarded.",
  unrecognized: "The ahub output was not recognized and was discarded.",
};
export class CompanionError extends Error { constructor(readonly state: State) { super(SENTENCES[state]); } }
export const object = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const scalar = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= LIMITS.maxText && !/[\p{Cc}\p{Cf}]/u.test(v);
const count = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) >= 0;
const states = ["proposed", "in_progress", "in_review", "approved", "changes_requested", "cancelled", "backlog"];
export function parse(raw: string): unknown {
  if (new TextEncoder().encode(raw).length > LIMITS.maxOutputBytes) throw new CompanionError("oversized");
  try { return JSON.parse(raw); } catch { throw new CompanionError("unrecognized"); }
}
/** ponytail: daemon identity only; registry existence/uniqueness needs a separate bounded registration-read task. */
export function bindStatus(raw: unknown, root: string, expectedProjectId?: string): Binding {
  if (!root.startsWith("/") || !object(raw) || raw.cwd !== root || !scalar(raw.projectId)
    || expectedProjectId !== undefined && raw.projectId !== expectedProjectId) throw new CompanionError("binding");
  return { root, projectId: raw.projectId };
}
export function projectReading(raw: unknown, binding: Binding, fetchedAt: number): Reading {
  if (!object(raw)) throw new CompanionError("unrecognized");
  if (raw.cwd !== binding.root || raw.projectId !== binding.projectId) throw new CompanionError("binding");
  const missing: string[] = [];
  const result: Reading = { state: "running", fetchedAt, missing };
  if (typeof raw.version === "string" && SEMVER.test(raw.version) && raw.version.length <= LIMITS.maxText) result.version = raw.version;
  else missing.push("version");
  // An older hub is named before its rows are decoded: its rows follow an older schema and must not turn into "unrecognized".
  if (result.version && older(result.version, MIN_AHUB)) return { state: "unavailable_version", fetchedAt, version: result.version };
  if (object(raw.peers) && Object.keys(raw.peers).length <= LIMITS.maxRows) {
    result.peers = Object.entries(raw.peers).map(([id, peer]) => {
      if (!scalar(id) || !object(peer)) throw new CompanionError("unrecognized");
      const row: Peer = { id, state: ["idle", "busy", "paused", "offline"].includes(String(peer.state)) ? String(peer.state) : "unknown" };
      if (row.state === "unknown") missing.push("peer.state");
      if (count(peer.queued)) row.queued = peer.queued; else missing.push("peer.queued");
      // The contract emits attached only as false (no adapter attached): absent means attached.
      if (peer.attached === undefined) row.attached = true;
      else if (typeof peer.attached === "boolean") row.attached = peer.attached; else missing.push("peer.attached");
      // The contract emits needsReview only when nonzero (contract/companion-cli-v1.json): absent means 0.
      if (peer.needsReview === undefined) row.needsReview = 0;
      else if (count(peer.needsReview)) row.needsReview = peer.needsReview; else missing.push("peer.needsReview");
      // Producer pausedNote emits this exact prefix only for a retained budget record.
      if (typeof peer.paused === "string" && peer.paused.startsWith("budget: ")) row.budgetPaused = true;
      else if (peer.paused === "manual" || peer.paused === undefined && ["idle", "busy", "offline"].includes(row.state)) row.budgetPaused = false;
      else missing.push("peer budget pause");
      // Optional by contract (ahub 0.40.0): only a fresh fraction is shown; anything else adds nothing and is not "partial".
      // The percent is rounded for display; the marks come from the fraction itself, so 0.699 shows "ctx 70%" with no mark.
      const context = object(peer.context) ? peer.context : undefined;
      if (context?.freshness === "fresh" && typeof context.used === "number" && Number.isFinite(context.used) && context.used >= 0 && context.used <= 1) {
        // Shift the decimal in the number's own spelling: 0.145 is 14.5 and rounds up, 0.144999999 stays below (a product in binary would not).
        const shifted = Number(`${context.used}e2`);
        row.contextUsed = Math.round(Number.isFinite(shifted) ? shifted : context.used * 100);
        if (context.used >= 0.9) row.contextMark = "!!"; else if (context.used >= 0.7) row.contextMark = "!";
      }
      return row;
    });
  } else missing.push("peers");
  if (object(raw.tasks) && Object.keys(raw.tasks).length <= states.length) {
    result.tasks = Object.entries(raw.tasks).map(([state, total]) => {
      if (!states.includes(state) || !count(total)) throw new CompanionError("unrecognized");
      return { state, count: total };
    });
  } else missing.push("tasks");
  // needs.first is one closed highest-priority item, never a permission inventory.
  const first = object(raw.needs) && object(raw.needs.first) ? raw.needs.first : undefined;
  if (object(raw.needs) && raw.needs.first === undefined) result.permissionAbsent = true;
  if (first?.kind === "approval" && first.level === "act" && count(first.until)
    && (first.peer === undefined || scalar(first.peer))) {
    if (first.until > fetchedAt) result.permission = { until: first.until, ...(typeof first.peer === "string" ? { peer: first.peer } : {}) };
  }
  missing.push("offline assigned in_progress");
  // Only status counts are admitted. No board or global project inventory is requested.
  missing.push("budget reason/reset time", "full permission inventory", "held delivery detail", "task list", "role-specific task list", "registration inventory");
  result.missing = [...new Set(missing)];
  result.state = !result.version && !result.peers && !result.tasks || result.version && older(result.version, MIN_AHUB) ? "unavailable_version" : missing.length ? "partial" : "running";
  return result;
}
export function aged(reading: Reading, now: number): Reading {
  if (reading.fetchedAt === undefined) return reading;
  if (!Number.isFinite(now) || now < reading.fetchedAt) return { ...reading, state: "unknown" };
  return now - reading.fetchedAt > 60000 && ["running", "partial"].includes(reading.state) ? { ...reading, state: "stale" } : reading;
}
export const consoleCommand = (root: string): string => `ahub --project '${root.replaceAll("'", "'\\''")}' console`;
/** Fixed marks from the fraction: `!` from 0.70, `!!` from 0.90. Text, never colour alone. */
export const contextText = (used: number, mark?: "!" | "!!"): string => `ctx ${used}%${mark ? ` ${mark}` : ""}`;
/** agent-hub's documented install and upgrade line (its README). Printed for the person to run; the companion never runs it. */
export const UPGRADE = "bun add -g @staix/agent-hub@latest";
/** The fix for a state, on a line of its own; absent where nothing is to be done. */
export const FIXES: Partial<Record<State, string>> = {
  stale: "/hub refresh", unknown: "/hub refresh", timeout: "/hub refresh", nonzero: "/hub refresh", unrecognized: "/hub refresh", oversized: "/hub refresh",
  offline: "In a terminal, in this project's folder: ahub up", missing_cli: `In a terminal: ${UPGRADE}, so that the ahub executable is on PATH, then /hub refresh.`,
  unavailable_version: `In a terminal: ${UPGRADE}; the running hub keeps its old version until you stop it and start it again with ahub up; then /hub refresh.`, binding: "Start a new Claude Code session in the project folder.",
  missing_path: "Correct ahubPath in the plugin configuration or clear it to use PATH.",
  invalid_path: "In the plugin configuration, set ahubPath to an absolute executable path or clear it to use PATH.",
};
export const ONBOARDING = [
  "agent-hub lets coding agents in this project message each other and share a task board; this pane shows its state.",
  "To set it up, follow https://github.com/STAIxBWLB/ahub-claude#readme, start it in a terminal with ahub up, then /hub refresh here.",
];
export type Row = { text: string; tone?: "warning" | "dim" | "heading" };
const GROUPS = [["Needs you", ">"], ["Working", "*"], ["Idle", "-"], ["Paused", "="], ["Offline", "x"], ["Unknown", "?"]] as const;
const groupOf = (p: Peer, fresh: boolean, permissionPeer?: string): number => fresh && ((p.needsReview ?? 0) > 0 || p.budgetPaused || p.id === permissionPeer) ? 0
  : p.state === "busy" ? 1 : p.state === "idle" ? 2 : p.state === "paused" ? 3 : p.state === "offline" ? 4 : 5;
// Context is a fact of the moment: drawn only while the reading is fresh, never from a stale or unknown one (#8 AC2).
const peerText = (p: Peer, glyph: string, fresh: boolean, permissionPeer?: string) => `${glyph} ${p.id}: ${p.state}; queue ${p.queued ?? "unknown"}${!fresh || p.contextUsed === undefined ? "" : `; ${contextText(p.contextUsed, p.contextMark)}`}; attached ${p.attached ?? "unknown"}; held ${p.needsReview ?? "unknown"}${fresh && p.budgetPaused ? "; budget pause" : ""}${p.id === permissionPeer ? "; permission request" : ""}`;
/** The pane: header, state sentence and fix, peers grouped by what they need (needs you first), task counts, gaps, help hint.
 * Needs you is drawn only from a fresh reading and an unexpired permission, as the attention band is; otherwise peers group by state alone.
 * activity: this session's hub calls (#9), already reduced to closed text; absent when activityRows is off. */
export function paneRows(reading: Reading, now: number, root = "", activity?: { title?: string; errorsNote?: string; rows: string[] }): Row[] {
  const view = aged(reading, now);
  const fresh = ["running", "partial"].includes(view.state);
  const age = view.fetchedAt !== undefined && Number.isFinite(now) && now >= view.fetchedAt ? ` · read ${Math.round((now - view.fetchedAt) / 1000)}s ago` : "";
  const rows: Row[] = [{ text: `agent-hub ${view.version ?? "version unknown"} · ${view.state}${age}${activity?.errorsNote ? ` · ${activity.errorsNote}` : ""}`, tone: "heading" }, { text: SENTENCES[view.state] }];
  const fix = FIXES[view.state];
  if (fix) rows.push({ text: fix, tone: "warning" });
  if (view.state === "offline" || view.state === "missing_cli") rows.push(...ONBOARDING.map(text => ({ text, tone: "dim" as const })));
  const permission = fresh && view.permission && Number.isFinite(now) && view.permission.until > now ? view.permission : undefined;
  GROUPS.forEach(([title, glyph], index) => {
    const peers = (view.peers ?? []).filter(p => groupOf(p, fresh, permission?.peer) === index);
    const lone = index === 0 && permission && !peers.some(p => p.id === permission.peer) ? [{ text: `${glyph} Permission request awaits you.`, tone: "warning" as const }] : [];
    if (!peers.length && !lone.length) return;
    rows.push({ text: title, tone: "heading" }, ...lone, ...peers.map(p => ({ text: peerText(p, glyph, fresh, permission?.peer), ...(index === 0 ? { tone: "warning" as const } : index >= 4 ? { tone: "dim" as const } : {}) })));
  });
  if (view.tasks?.length) rows.push({ text: `Tasks: ${view.tasks.map(t => `${t.state} ${t.count}`).join(", ")}` });
  if (view.missing?.length) rows.push({ text: `Unavailable: ${[...new Set(view.missing)].join(", ")}`, tone: "dim" });
  // The console command is drawn here, never logged: $.ui.log also writes the debug log, and the root is a local path.
  if (root.startsWith("/")) rows.push({ text: `Console, in a terminal: ${consoleCommand(root)}` });
  if (activity?.title && activity.rows.length) rows.push({ text: activity.title, tone: "heading" }, ...activity.rows.map(text => ({ text, ...(/: error/.test(text) ? { tone: "warning" as const } : {}) })));
  rows.push({ text: "Keys: r refresh, h help. /hub help says what this pane never does.", tone: "dim" });
  return rows;
}
export const lines = (reading: Reading, now: number, root = ""): string[] => paneRows(reading, now, root).map(row => row.text);
