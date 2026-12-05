import { aged, object, type Reading } from "./status.ts";

export type SignalSettings = {
  statusLine: "off" | "summary";
  notify: "off" | "attention";
  ahubPath: string;
};

export function signalSettings(options: unknown): SignalSettings {
  const config = object(options) ? options : {};
  return {
    statusLine: config.statusLine === "summary" ? "summary" : "off",
    notify: config.notify === "attention" ? "attention" : "off",
    ahubPath: typeof config.ahubPath === "string" ? config.ahubPath : "",
  };
}

export function freshReading(reading: Reading, now: number): boolean {
  return Number.isFinite(now) && Number.isFinite(reading.fetchedAt) && now >= reading.fetchedAt!
    && ["running", "partial"].includes(aged(reading, now).state);
}

export function statusSummary(reading: Reading, now: number): string | undefined {
  if (!freshReading(reading, now)) return;
  const peers = reading.peers;
  const active = peers?.filter(peer => peer.attached ?? peer.state !== "offline").length;
  const reviews = reading.tasks?.find(task => task.state === "in_review")?.count;
  const held = peers?.every(peer => peer.needsReview !== undefined)
    ? peers.reduce((total, peer) => total + peer.needsReview!, 0)
    : undefined;
  return `ahub ${reading.version ?? "unknown"} · ${active ?? "?"}/${peers?.length ?? "?"} peers · ${reviews ?? "?"} review · ${held ?? "?"} held`;
}

export function diffAttention(previous: ReadonlySet<string>, current: ReadonlyMap<string, string>) {
  return {
    raised: [...current].filter(([key]) => !previous.has(key)),
    cleared: [...previous].filter(key => !current.has(key)),
  };
}

/** Notification hooks can forward this text, so use fixed messages without project or peer metadata. */
export function notificationText(key: string): string {
  if (key.startsWith("held:")) return "Held deliveries need review. Run /hub console.";
  if (key.startsWith("budget:")) return "A peer is paused for budget. Run /hub console.";
  return "A permission request awaits you. Run /hub console.";
}

export function knownAbsent(reading: Reading, key: string, now: number): boolean {
  if (key === "permission") return reading.permissionAbsent === true || (reading.permission?.until ?? Infinity) <= now;
  if (!reading.peers) return false;
  const [kind, id] = [key.slice(0, key.indexOf(":")), key.slice(key.indexOf(":") + 1)];
  const peer = reading.peers.find(row => row.id === id);
  if (!peer) return true;
  return kind === "held" ? peer.needsReview === 0 : peer.budgetPaused === false;
}
