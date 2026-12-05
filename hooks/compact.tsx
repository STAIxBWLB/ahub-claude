/** View metadata only. No host calls, raw-output parsing or logical outcome inference. */
export interface CompactToolProps {
  tool: string;
  tool_use_id: string;
  input: unknown;
  isRunning: boolean;
  isErrored: boolean;
  isInterrupted: boolean;
  isExpanded?: boolean;
}
export const MAX_COMPACT_IDS = 64;
export const compactId = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_.:-]{1,128}$/.test(value) && !/[\p{Cc}\p{Cf}]/u.test(value);
const object = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
const toolName = /^(?:mcp__agent-hub__|mcp__plugin_agent-hub_agent-hub__)(hub_review|hub_task_done|hub_send|hub_delivery_done)$/;
const anyHubTool = /^mcp__(?:agent-hub|plugin_agent-hub_agent-hub)__(hub_[a-z_]+)$/;
export type HubToolState = "running" | "returned" | "error" | "interrupted";
/** Closed metadata of a hub tool call: name, positive task id, requested verdict, up to 8 recipient ids. Never a body, note, path or output. */
/** `toUnlisted`: a hub_send named recipients that are not shown (more than eight, or not plain IDs). */
export interface HubToolMeta { tool: string; task?: number; verdict?: "approved" | "changes_requested"; to?: string[]; toUnlisted?: true }
export function hubToolMeta(tool: unknown, input: unknown): HubToolMeta | undefined {
  const any = typeof tool === "string" ? anyHubTool.exec(tool) : null;
  if (!any || any[0] !== tool) return undefined;
  const name = any[1]!;
  if (toolName.exec(tool)?.[0] !== tool) return { tool: name };
  const source = object(input) ? input : {};
  const meta: HubToolMeta = { tool: name };
  if (["hub_review", "hub_task_done"].includes(name) && Number.isSafeInteger(source.id) && Number(source.id) > 0) meta.task = Number(source.id);
  if (name === "hub_review" && typeof source.verdict === "string" && (source.verdict === "approved" || source.verdict === "changes_requested")) meta.verdict = source.verdict;
  if (name === "hub_send" && Array.isArray(source.to) && source.to.length > 0) {
    if (source.to.length <= 8 && source.to.every(compactId)) meta.to = [...source.to];
    else meta.toUnlisted = true;
  }
  return meta;
}
/** The one text function shared by compact rows and pane activity rows. */
export function hubToolText(meta: HubToolMeta, state: HubToolState): string {
  return `${meta.tool}${meta.task ? ` #${meta.task}` : ""}: ${state}${meta.verdict ? ` (requested ${meta.verdict})` : ""}${meta.to ? ` (requested to ${meta.to.join(", ")})` : ""}`;
}
export function compactHubToolRow(props: CompactToolProps): string | undefined {
  const match = typeof props.tool === "string" ? toolName.exec(props.tool) : null;
  if (match?.[0] !== props.tool || !compactId(props.tool_use_id) || ![props.isRunning, props.isErrored, props.isInterrupted].every(value => typeof value === "boolean")) return undefined;
  const meta = hubToolMeta(props.tool, props.input);
  if (!meta) return undefined;
  return hubToolText(meta, props.isInterrupted ? "interrupted" : props.isErrored ? "error" : props.isRunning ? "running" : "returned");
}
/** Bounded session-only UI metadata; never retain input, output or a rendered original tree. */
export function compactIds(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter(compactId))].slice(-MAX_COMPACT_IDS) : [];
}
export function toggledCompactIds(value: unknown, id: string): string[] {
  const ids = compactIds(value);
  return !compactId(id) ? ids : ids.includes(id) ? ids.filter(candidate => candidate !== id) : [...ids, id].slice(-MAX_COMPACT_IDS);
}
