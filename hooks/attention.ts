import { consoleCommand, LIMITS, type Reading } from "./status.ts";

import { freshReading } from "./signals.ts";

const peerId = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= LIMITS.maxText && !/[\p{Cc}\p{Cf}]/u.test(value);
/** A fresh partial snapshot may prove one kind independently of unrelated missing fields. */
export function attentionFacts(reading: Reading, root: string, now: number): Map<string, string> {
  const facts = new Map<string, string>();
  if (!root.startsWith("/") || !freshReading(reading, now)) return facts;
  const command = consoleCommand(root);
  for (const peer of (reading.peers ?? []).slice(0, LIMITS.maxRows)) {
    if (!peerId(peer.id)) continue;
    if (Number.isSafeInteger(peer.needsReview) && Number(peer.needsReview) > 0) facts.set(`held:${peer.id}`, `${peer.id}: ${peer.needsReview} held deliveries need review. Terminal: ${command}`);
    if (peer.budgetPaused === true) facts.set(`budget:${peer.id}`, `${peer.id}: budget pause reported. Terminal: ${command}`);
  }
  const permission = reading.permission;
  if (permission && Number.isSafeInteger(permission.until) && permission.until > now && (permission.peer === undefined || peerId(permission.peer))) {
    facts.set("permission", `Permission request${permission.peer ? ` for ${permission.peer}` : ""} awaits you. Terminal: ${command}`);
  }
  // ponytail: status lacks exact offline-owned-in_progress facts; a bounded public read would be a separate task.
  return facts;
}

export function attentionLines(reading: Reading, root: string, now: number): string[] {
  return [...attentionFacts(reading, root, now).values()];
}
