/** Pure activity rows for this session's own hub tool calls (#9). Names and closed metadata only; no host calls, no timer. */
import { compactId, hubToolText, type HubToolMeta, type HubToolState } from "./compact.tsx";

export const MAX_ROWS = 12;
/** Running rows take at most half the list. */
export const MAX_RUNNING_SHOWN = MAX_ROWS / 2;
/** Stored running rows are bounded too, so a lost close can never grow the state without end. */
export const MAX_RUNNING_STORED = 64;

export interface ActivityRow extends HubToolMeta {
  id: string;
  state: HubToolState;
  startedAt: number;
  endedAt?: number;
  /** Finished calls folded into this one, beyond itself. */
  folded?: number;
}
export interface Activity { rows: ActivityRow[]; errors: number }
export const EMPTY: Activity = { rows: [], errors: 0 };

/** Calls whose recipients are not shown never fold: their lists may differ. */
const sameMeta = (a: HubToolMeta, b: HubToolMeta) =>
  !a.toUnlisted && !b.toUnlisted && a.tool === b.tool && a.task === b.task && a.verdict === b.verdict && (a.to ?? []).join("\u0000") === (b.to ?? []).join("\u0000");

const count = (value: unknown) => Number.isSafeInteger(value) && Number(value) > 0;
/** Copy only the closed fields, each held to the allowlist hubToolMeta applies, so nothing else can reach the state or
 * the pane, even from a stored value another plugin's state.set hook rewrote. */
function clean(row: ActivityRow): ActivityRow {
  const out: ActivityRow = { id: row.id, tool: row.tool, state: row.state, startedAt: row.startedAt };
  if (count(row.task) && (row.tool === "hub_review" || row.tool === "hub_task_done")) out.task = row.task;
  if (row.tool === "hub_review" && (row.verdict === "approved" || row.verdict === "changes_requested")) out.verdict = row.verdict;
  if (row.tool === "hub_send" && Array.isArray(row.to) && row.to.length > 0 && row.to.length <= 8 && row.to.every(compactId)) out.to = [...row.to];
  else if (row.tool === "hub_send" && row.toUnlisted === true) out.toUnlisted = true;
  if (Number.isFinite(row.endedAt)) out.endedAt = row.endedAt;
  if (count(row.folded)) out.folded = row.folded;
  return out;
}

/** Fold consecutive finished rows with the same tool, state and metadata into the newest, then bound the list. */
export function normalize(rows: ActivityRow[]): ActivityRow[] {
  const folded: ActivityRow[] = [];
  for (const row of rows.map(clean)) {
    const last = folded.at(-1);
    if (last && last.state !== "running" && row.state !== "running" && last.state === row.state && sameMeta(last, row)) {
      folded[folded.length - 1] = { ...row, folded: (last.folded ?? 0) + 1 + (row.folded ?? 0) };
    } else folded.push(row);
  }
  // Running rows are never evicted by newer rows; finished rows keep the newest that fit.
  const running = folded.filter(row => row.state === "running").slice(-MAX_RUNNING_STORED);
  const finished = folded.filter(row => row.state !== "running").slice(-MAX_ROWS);
  const keep = new Set([...running, ...finished]);
  return folded.filter(row => keep.has(row));
}

export function openRow(activity: Activity, meta: HubToolMeta, id: string, now: number): Activity {
  return { rows: normalize([...activity.rows, { ...meta, id, state: "running", startedAt: now }]), errors: activity.errors };
}

export function closeRow(activity: Activity, id: string, state: Exclude<HubToolState, "running">, now: number): Activity {
  const index = activity.rows.findIndex(row => row.id === id && row.state === "running");
  // A row the 64-row running bound let go still counts its error, so a failure never disappears from the header.
  if (index < 0) return state === "error" ? { rows: activity.rows, errors: activity.errors + 1 } : activity;
  const rows = [...activity.rows];
  // A closed row moves to the end: it is the newest finished call.
  const [row] = rows.splice(index, 1);
  rows.push({ ...row!, state, endedAt: now });
  return { rows: normalize(rows), errors: activity.errors + (state === "error" ? 1 : 0) };
}

export interface ViewRow { row: ActivityRow; more?: number }
/** At most MAX_ROWS rows: running at most half (the last marked +N for the rest), finished rows fill the remainder. */
export function viewRows(rows: ActivityRow[]): ViewRow[] {
  const running = rows.filter(row => row.state === "running");
  const shownRunning = running.slice(0, MAX_RUNNING_SHOWN);
  const hidden = running.length - shownRunning.length;
  const finished = rows.filter(row => row.state !== "running").slice(-(MAX_ROWS - shownRunning.length));
  const keep = new Set([...shownRunning, ...finished]);
  const last = shownRunning.at(-1);
  return rows.filter(row => keep.has(row)).map(row => (row === last && hidden > 0 ? { row, more: hidden } : { row }));
}

/** Read stored state defensively: anything malformed reads as empty. */
export function activityOf(value: unknown): Activity {
  if (!value || typeof value !== "object") return EMPTY;
  const v = value as { rows?: unknown; errors?: unknown };
  const states = ["running", "returned", "error", "interrupted"];
  const rows = Array.isArray(v.rows) ? v.rows.filter((row): row is ActivityRow => !!row && typeof row === "object" && typeof (row as ActivityRow).tool === "string" && /^hub_[a-z_]+$/.test((row as ActivityRow).tool) && compactId((row as ActivityRow).id) && states.includes((row as ActivityRow).state) && typeof (row as ActivityRow).startedAt === "number").map(clean) : [];
  return { rows, errors: Number.isSafeInteger(v.errors) && Number(v.errors) > 0 ? Number(v.errors) : 0 };
}

/** Pane text for the rows, durations from the stored open/close times; a running row shows its age at draw time only. */
export function activityLines(activity: Activity, now: number): { title?: string; errorsNote?: string; rows: string[] } {
  const view = viewRows(activity.rows);
  const seconds = (from: number, to: number) => (Number.isFinite(from) && Number.isFinite(to) && to >= from ? ` ${Math.round((to - from) / 100) / 10}s` : "");
  const rows = view.map(({ row, more }) =>
    `${hubToolText(row, row.state)}${row.folded ? ` +${row.folded}` : ""}${more ? ` +${more} running` : ""}${seconds(row.startedAt, row.endedAt ?? now)}`);
  return { ...(rows.length ? { title: "This session's hub calls" } : {}), ...(activity.errors ? { errorsNote: `${activity.errors} hub call error${activity.errors === 1 ? "" : "s"}` } : {}), rows };
}
