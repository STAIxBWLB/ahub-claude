/** /hub doctor and /hub help text. Pure: no host, filesystem, process or persistence access. */
import { FIXES, MIN_AHUB, SEMVER, SENTENCES, UPGRADE, older, type Reading } from "./status.ts";

/** The Claude Code declaration the module is checked against (host-contract-v1.json r0). */
export const DECLARED_CLAUDE_CODE = "2.1.337";
export type HostFacts = { claudeCode?: string; paneNote?: string; settings?: string[] };

export const HELP = [
  "/hub: open or close the pane and read the hub once.",
  "/hub refresh: read the hub once.",
  "/hub console: print the command that opens the hub console in a terminal.",
  "/hub doctor: check the setup with at most one read.",
  "/hub help: this text.",
  "Pane keys while the pane has focus: r refresh, h help. The pane shows the console command; /hub console prints it.",
  "It never approves, assigns, completes, settles, sends, resolves, retries, stops, upgrades or starts anything, and never changes what the model reads.",
  "The hub is read once at session start, after each of your turns and after a hub tool call, and on your /hub command or r key; nothing runs on a timer.",
];

const reached = (r: Reading) => ["running", "partial", "stale", "unavailable_version"].includes(r.state);


/** The host's reason names what seats the pane: a width floor, or a surface that places panes (none attached: no-surface). */
export const paneFix = (note: string): string => /^no-surface/.test(note) ? "attach a terminal or desktop session that shows panes, then /hub."
  : /column/i.test(note) ? "widen the terminal to the width the reason names, or close another pane, then /hub."
  : /refused to open/.test(note) ? "disable the other plugin or hook that holds or refuses the pane id agent-hub (/plugin), then /hub."
  : "run /hub to open it again; if it stays hidden, widen the terminal or use a terminal or desktop session that shows panes.";
/** One line per check, each failing one with its fix. */
export function doctorLines(r: Reading, facts: HostFacts): string[] {
  const out = ["Hub doctor:"];
  out.push(r.state === "invalid_path" || r.state === "missing_path" ? `Executable setting: ${SENTENCES[r.state]} Fix: ${FIXES[r.state]}`
    : r.state === "missing_cli" ? `ahub executable: not found. Fix: ${FIXES.missing_cli}` : r.state === "binding" ? "ahub executable: not checked; the project binding was refused, possibly before any read." : r.state === "unknown" ? "ahub executable: unknown; the read failed for a reason the companion cannot name. Fix: /hub refresh; if it repeats, check in a terminal that the ahub executable runs." : "ahub executable: found.");
  if (r.state === "offline") out.push(`Hub: not running for this project. Fix: ${FIXES.offline}`);
  else if (reached(r)) out.push("Hub: running.");
  else if (r.state !== "missing_cli" && r.state !== "invalid_path" && r.state !== "missing_path" && r.state !== "binding") out.push(`Hub read: ${SENTENCES[r.state]}${FIXES[r.state] ? ` Fix: ${FIXES[r.state]}` : ""}`);
  // A hub that answers without a version cannot be shown to meet the contract's minimum: the same fix as an old one.
  out.push(!r.version ? `Hub version: unknown (needs agent-hub ${MIN_AHUB} or later).${r.state === "unavailable_version" || reached(r) ? ` Fix: ${FIXES.unavailable_version}` : ""}`
    : older(r.version, MIN_AHUB) ? `Hub version: ${r.version}, older than ${MIN_AHUB}. Fix: ${FIXES.unavailable_version}`
    : `Hub version: ${r.version} (contract companion-cli-v1, ${MIN_AHUB} or later).`);
  out.push(r.state === "binding" ? `Project binding: refused; the hub's folder or project id is not this session's. Fix: ${FIXES.binding}`
    : reached(r) ? "Project binding: the hub's folder and project id match this session." : "Project binding: not checked.");
  const cc = facts.claudeCode && SEMVER.test(facts.claudeCode) ? facts.claudeCode : undefined;
  out.push(!cc ? "Claude Code: version unknown. Check: claude --version in a terminal."
    : older(cc, DECLARED_CLAUDE_CODE) ? `Claude Code ${cc}: older than the declared types (${DECLARED_CLAUDE_CODE}); some views may not draw. Fix: claude update in a terminal.`
    : `Claude Code ${cc} (declared types ${DECLARED_CLAUDE_CODE}; native qualification per surface: https://github.com/STAIxBWLB/ahub-claude/blob/main/support-matrix.json).`);
  out.push(facts.paneNote ? `Pane: not shown: ${facts.paneNote}. Fix: ${paneFix(facts.paneNote)}` : "Pane: no placement problem reported.");
  if (facts.settings) out.push(`Settings: ${facts.settings.join(", ")}.`);
  return out;
}
