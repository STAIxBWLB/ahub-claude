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
declare module "claude-code" {
  interface PluginState { "agent-hub-companion": { reading: AgentHubCompanionReading; compactRows: { expandedIds: string[] }; signals: { notified: string[]; showingStatus: boolean; owner?: number; ended?: true } } }
}
