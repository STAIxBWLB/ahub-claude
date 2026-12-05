/** Public session-state contract. No host globals or persistence API declarations. */
export type AgentHubCompanionReading = {
  state: "running" | "stale" | "partial" | "offline" | "unavailable_version" | "unknown" | "binding" | "missing_cli" | "invalid_path" | "missing_path" | "timeout" | "nonzero" | "oversized" | "unrecognized";
  fetchedAt?: number;
  version?: string;
  permissionAbsent?: true;
  permission?: { until: number; peer?: string };
  peers?: { id: string; state: string; queued?: number; attached?: boolean; needsReview?: number; budgetPaused?: boolean; contextUsed?: number; contextMark?: "!" | "!!" }[];
  tasks?: { state: string; count: number }[];
  missing?: string[];
};
/** This session's own hub calls (#9): closed metadata only, never a body, note, path or output. */
export type AgentHubCompanionActivity = {
  rows: { id: string; tool: string; task?: number; verdict?: "approved" | "changes_requested"; to?: string[]; toUnlisted?: true; state: "running" | "returned" | "error" | "interrupted"; startedAt: number; endedAt?: number; folded?: number }[];
  errors: number;
};
declare module "claude-code" {
  interface PluginState { "agent-hub-companion": { reading: AgentHubCompanionReading; compactRows: { expandedIds: string[] }; signals: { notified: string[]; showingStatus: boolean; owner?: number; ended?: true }; activity: StateFamily<AgentHubCompanionActivity> } }
}
