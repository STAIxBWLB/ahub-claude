import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { consoleCommand } from "../hooks/status.ts";

// The contract copy (contract/companion-cli-v1.json, source in contract/SOURCE.md) is all this companion may assume about ahub's CLI (agent-hub#1387).
// These tests hold the readers (hooks/status.ts, hooks/attention.ts) to it: the quoting against the golden vectors, every command against the listed argv forms, the no-hub prefix,
// and every status field the reader touches against the listed paths.
const ROOT = join(import.meta.dir, "..");
const contract = JSON.parse(readFileSync(join(ROOT, "contract/companion-cli-v1.json"), "utf8"));
const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/ .*$/gm, "");
const status = code(read("hooks/status.ts")), attention = code(read("hooks/attention.ts")), controller = code(read("hooks/controller.ts")), register = code(read("hooks/register.tsx")), doctor = code(read("hooks/doctor.ts"));

test("the contract copy is the version this companion was written against", () => {
  expect(contract.contract).toBe("companion-cli");
  expect(contract.version).toBe(1);
  expect(read("contract/SOURCE.md")).toMatch(/ahub version: \d+\.\d+\.\d+/);
});

test("the console command the companion types quotes its root exactly as the contract's shellQuote vectors do", () => {
  expect(contract.shellQuote.length).toBeGreaterThanOrEqual(11);
  for (const vector of contract.shellQuote) expect(consoleCommand(vector.in), JSON.stringify(vector.in)).toBe(`ahub --project ${vector.out} console`);
});

test("every ahub command the companion runs or types is a listed argv form", () => {
  const listed = (argv: string[]) => contract.commands.some((c: { bin?: string; argv: string[] }) => (c.bin ?? "ahub") === "ahub" && JSON.stringify(c.argv) === JSON.stringify(argv));
  // the read: `ahub --project <root> status --json`, run once per refresh through a typed argv tuple
  expect(controller).toContain('argv: ["--project", root, "status", "--json"]');
  expect(controller).toContain('readonly ["--project", string, "status", "--json"]');
  expect(listed(["--project", "<id|root>", "status", "--json"])).toBe(true);
  // the typed console command
  expect(status).toContain("ahub --project '${root.replaceAll(\"'\", \"'\\\\''\")}' console");
  expect(listed(["--project", "<id|root>", "console"])).toBe(true);
  // no other ahub subcommand is run or typed: the only command words in the shipped code are status and console
  // Printed for the person to run, never run by the companion: `ahub up`, `ahub init` (onboarding) and `ahub version` (a doctor check).
  const words = [...(status + controller + register + attention + doctor).matchAll(/\bahub (?!up\b|init\b|version\b|executable\b|read\b|output\b)(--project|\w+)/g)].map(m => m[1]);
  expect(new Set(words)).toEqual(new Set(["--project"]));
  expect(status + controller + register + attention + doctor).not.toMatch(/\bahub (board|projects|ui)\b|"projects"|"board"/);
});

test("the no-hub stderr prefix and exit code the controller relies on are the contract's", () => {
  expect(controller).toContain(`result.exitCode === ${contract.noHub.exitCode} && (result.stderr ?? "").startsWith(${JSON.stringify(contract.noHub.stderrPrefix)})`);
});

test("every status field the reader touches is a listed path, and the closed sets it recognises are the contract's", () => {
  const touched = new Set<string>();
  // only `needs` is read one level down (as `raw.needs.first`); `raw.version.length` and the like are properties of a string
  for (const m of status.matchAll(/\braw\.(\w+)(?:\.(first)\b)?/g)) touched.add(m[2] && m[1] === "needs" ? `${m[1]}.${m[2]}` : m[1]!);
  for (const m of status.matchAll(/\bpeer\.(\w+)/g)) touched.add(`peers.<id>.${m[1]}`);
  for (const m of status.matchAll(/\bfirst\??\.(\w+)/g)) touched.add(`needs.first.${m[1]}`);
  for (const m of status.matchAll(/\bcontext\??\.(\w+)/g)) touched.add(`peers.<id>.context.${m[1]}`);
  // a guard against the scan finding nothing: these are the paths the readers are known to use today
  expect([...touched].sort()).toEqual([
    "cwd", "needs", "needs.first", "needs.first.kind", "needs.first.level", "needs.first.peer", "needs.first.until",
    "peers", "peers.<id>.attached", "peers.<id>.context", "peers.<id>.context.freshness", "peers.<id>.context.used", "peers.<id>.needsReview", "peers.<id>.paused", "peers.<id>.queued", "peers.<id>.state",
    "projectId", "tasks", "version",
  ]);
  for (const path of touched) expect(contract.status[path], `${path} is not a listed status path`).toBeDefined();
  // The scans above read dot access only, so a bracket read of ahub output (`raw["x"]`, `peer?.["x"]`, `context[key]`) is refused outright.
  const bracket = /\b(?:raw|peer|context|first|needs)\??\.?\s*\[[^\]]*\]/.exec(status)?.[0];
  expect(bracket, `hooks/status.ts reads ahub output with bracket access (${bracket}); use a dot path the contract lists (contract.status)`).toBeUndefined();
  // Destructuring escapes the dot scan the same way (`const { measuredAt } = context`).
  const destructured = /\{[^{}]*\}\s*=\s*(?:raw|peer|context|first|needs)\b/.exec(status)?.[0];
  expect(destructured, `hooks/status.ts destructures ahub output (${destructured}); use a dot path the contract lists (contract.status)`).toBeUndefined();
  // closed sets: peer states and task states in the reader are the contract's lists
  const quoted = (source: string) => [...source.matchAll(/"([a-z_]+)"/g)].map(m => m[1]!);
  const peerStates = /\[("idle"[^\]]*)\]\.includes\(String\(peer\.state\)\)/.exec(status)?.[1];
  expect(quoted(peerStates ?? "")).toEqual(contract.status["peers.<id>.state"].values);
  const taskStates = /const states = \[([^\]]*)\]/.exec(status)?.[1];
  expect([...quoted(taskStates ?? "")].sort()).toEqual([...contract.status.tasks.values].sort());
  // `paused` is read as "manual" or the "budget: " prefix, and `needs.first.level` is read only as "act"
  expect(contract.status["peers.<id>.paused"].values).toEqual(["manual"]);
  expect(contract.status["peers.<id>.paused"].prefixes).toEqual(["budget: "]);
  expect(status).toContain('peer.paused.startsWith("budget: ")');
  expect(status).toContain('peer.paused !== "manual"');
  expect(contract.status["needs.first.level"].values).toContain("act");
  expect(contract.status["needs.first.kind"].presence).toContain("approval");
});

// The text scan above sees only names it knows. This one runs the reader on a complete status through a recording proxy, so
// any read reaches it whatever the syntax (alias, destructuring, bracket, spread): every property touched must be a listed path.
export function touchedPaths(read: (raw: unknown) => unknown, raw: unknown): Set<string> {
  const seen = new Set<string>();
  const wrap = (value: unknown, path: string[]): unknown => value === null || typeof value !== "object" ? value : new Proxy(value as object, {
    get(target, key, receiver) {
      const result = Reflect.get(target, key, receiver);
      if (typeof key !== "string" || (Array.isArray(target) && (key === "length" || /^\d+$/.test(key)))) return Array.isArray(target) ? wrap(result, path) : result;
      if (typeof result === "function") return result;
      // Keys of the two maps are data, not field names: a peer's id and a task state.
      const next = path.length === 1 && path[0] === "peers" ? [...path, "<id>"] : path.length === 1 && path[0] === "tasks" ? [...path, "<state>"] : [...path, key];
      seen.add(next.join("."));
      return wrap(result, next);
    },
    ownKeys(target) { return Reflect.ownKeys(target); },
  });
  read(wrap(raw, []));
  return seen;
}
// peers.<id> and tasks.<state> are entries of the listed maps peers and tasks.
const unlistedPath = (path: string) => !(path in contract.status) && path !== "peers.<id>" && path !== "tasks.<state>";
test("a run of the reader on a complete status touches only listed paths", async () => {
  const { bindStatus, projectReading } = await import("../hooks/status.ts");
  const root = "/fixture/contract root";
  const raw = { cwd: root, projectId: "p_contract", version: "0.52.0", tasks: { in_review: 1, in_progress: 2 },
    needs: { state: "act", act: 1, watch: 0, first: { kind: "approval", level: "act", until: Date.now() + 60000, peer: "claude" } },
    peers: { claude: { state: "idle", queued: 1, attached: true, needsReview: 1, paused: "budget: tokens", pullOnly: false, context: { used: 0.91, freshness: "fresh" }, detached: { cause: "x", command: "y" } } } };
  // Every branch of the context and peer readers: fresh, stale, unknown, malformed, absent.
  const variants = [raw, ...[{ used: 0.5, freshness: "stale" }, { used: 0.5, freshness: "unknown" }, { used: null, freshness: "fresh" }, "0.5", undefined].map(context =>
    ({ ...raw, peers: { claude: { ...raw.peers.claude, context }, gone: { state: "offline" } }, needs: { state: "watch" } }))];
  const touched = new Set(variants.flatMap(variant => [...touchedPaths(value => { const binding = bindStatus(value, root); return projectReading(value, binding, Date.now()); }, variant)]));
  const unlisted = [...touched].filter(unlistedPath);
  expect(unlisted, `hooks/status.ts reads paths the contract does not list: ${unlisted.join(", ")}; add them to the contract (agent-hub docs/contracts) or stop reading them`).toEqual([]);
  expect(touched).toContain("peers.<id>.context.used");
  const aliased = touchedPaths(value => { const snapshot = (value as any).peers.claude.context; return snapshot.measuredAt; }, raw);
  expect([...aliased].filter(unlistedPath)).toEqual(["peers.<id>.context.measuredAt"]);
});

test("the attention view reads only the closed projection the status reader builds, never ahub's raw output", () => {
  expect(attention).not.toMatch(/\braw\b|JSON\.parse|\.cwd\b|\.projectId\b|\.needs\b/);
});
