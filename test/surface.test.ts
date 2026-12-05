import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// #10: surface.txt is the committed list of every host hook, $ call, state key and process the module uses.
// The same list is derived from hooks/ source text here; any difference fails with the line named. A text scan, not a
// type-level proof: a member reached dynamically would escape it, so computed and destructured $ access is refused below.
const ROOT = join(import.meta.dir, "..");
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/ .*$/gm, "");
export function hookSources(dir = join(ROOT, "hooks")): Map<string, string> {
  return new Map(readdirSync(dir).filter(name => /\.tsx?$/.test(name)).sort().map(name => [name, code(readFileSync(join(dir, name), "utf8"))]));
}
// A member access may have whitespace, including newlines, around its dots: `$\n  .env`.
const DOT = String.raw`\s*\.\s*`;
const lineOf = (source: string, index: number) => source.slice(0, index).split("\n").length;
/** Every ledger entry with the file and line it was first found at. A repeated launch is counted, so a second one is a new entry. */
export function surfaceSites(sources: Map<string, string>): Map<string, string> {
  const out = new Map<string, string>([["env: none", "-"], ["store: none", "-"], ["timer: none", "-"]]);
  const launches = new Map<string, number>();
  for (const [name, source] of sources) {
    const add = (entry: string, index: number) => { if (!out.has(entry)) out.set(entry, `${name}:${lineOf(source, index)}`); };
    for (const m of source.matchAll(/\bon\(\s*(["'`])([\w.]+)\1(?:\s*,\s*(\{[^}]*\}))?/g)) add(`hook: ${m[2]}${m[3] ? m[3].replace(/\s+/g, " ").replace(/'/g, '"') : ""}`, m.index);
    for (const m of source.matchAll(new RegExp(String.raw`\$${DOT}(\w+)${DOT}(\w+)`, "g"))) add(`call: $.${m[1]}.${m[2]}`, m.index);
    for (const m of source.matchAll(/\{\s*plugin:\s*"agent-hub-companion",\s*key:\s*"(\w+)"\s*\}/g)) add(`state: ${m[1]}`, m.index);
    // Each process launch site is its own line, an identical second one counted, so a second launch fails though the call is listed.
    for (const m of source.matchAll(new RegExp(String.raw`\$${DOT}process${DOT}run\(\s*(\[[^\]]*\]|[^,)]+)`, "g"))) {
      const launch = `launch: ${m[1]!.replace(/\s+/g, " ")}`, seen = (launches.get(launch) ?? 0) + 1;
      launches.set(launch, seen);
      add(seen === 1 ? launch : `${launch} (${seen})`, m.index);
    }
    for (const m of source.matchAll(/executable:\s*([^,]+),\s*argv:\s*\[([^\]]*)\]/g)) {
      const word = (token: string) => /^".*"$/.test(token.trim()) ? token.trim().slice(1, -1) : `<${token.trim()}>`;
      add(`process: ${[m[1]!, ...m[2]!.split(",")].map(word).join(" ")}`, m.index);
    }
  }
  return out;
}
export const derivedSurface = (sources: Map<string, string>): string[] => [...surfaceSites(sources).keys()].sort();
export function forbidden(sources: Map<string, string>): string[] {
  const rules: [string, string][] = [[String.raw`\bsetInterval\s*\(`, "setInterval"], [String.raw`\bsetTimeout\s*\(`, "setTimeout"], [String.raw`\$${DOT}store\b`, "$.store"],
    [String.raw`\$${DOT}env\b`, "$.env"], [String.raw`\bfetch\s*\(`, "fetch("], [String.raw`\$\s*\[`, "computed $[...]"], [String.raw`\$${DOT}\w+\s*\[`, "computed $.<namespace>[...]"],
    [String.raw`\}\s*=\s*\$(?:${DOT}\w+)?\s*[;,)\n]`, "destructured $"], [String.raw`\$${DOT}clock\b`, "$.clock"]];
  // Matched over the whole source, not line by line, so an access split across lines is caught; reported at its first line.
  return [...sources].flatMap(([name, source]) => rules.flatMap(([rule, what]) =>
    [...`${source}\n`.matchAll(new RegExp(rule, "g"))].map(m => {
      const index = lineOf(source, m.index);
      return `${name}:${index}: ${what}: ${source.split("\n")[index - 1]!.trim()}`;
    })));
}
const ledger = () => readFileSync(join(ROOT, "surface.txt"), "utf8").split("\n").map(line => line.trim()).filter(line => line && !line.startsWith("#"));

test("surface.txt lists exactly the hooks, $ calls, state keys and processes the module uses", () => {
  const sites = surfaceSites(hookSources()), derived = [...sites.keys()], listed = ledger();
  const unlisted = derived.filter(line => !listed.includes(line)).map(line => `${sites.get(line)}: ${line}`), stale = listed.filter(line => !derived.includes(line));
  expect(unlisted, `used in hooks/ but not in surface.txt: ${unlisted.join(" | ")}`).toEqual([]);
  expect(stale, `in surface.txt but no longer used: ${stale.join(" | ")}`).toEqual([]);
  expect(listed).toEqual([...listed].sort());
});

test("no timer, store, env, network or dynamic $ access anywhere under hooks/", () => {
  const found = forbidden(hookSources());
  expect(found, `forbidden in hooks/: ${found.join(" | ")}`).toEqual([]);
});

test("the scan catches an added hook, call, state key, timer, store and env read", () => {
  const base = hookSources(), listed = ledger();
  for (const [extra, expected] of [
    ['on("prompt.compose", h);', "hook: prompt.compose"], ["on( 'prompt.compose', h);", "hook: prompt.compose"], ["$.store.get(x);", "call: $.store.get"], ['const K = { plugin: "agent-hub-companion", key: "extra" };', "state: extra"],
  ] as const) {
    const sources = new Map(base).set("status.ts", `${base.get("status.ts")}\n${extra}`);
    expect(derivedSurface(sources).filter(line => !listed.includes(line))).toContain(expected);
  }
  for (const [extra, expected] of [["setTimeout(f, 1);", "setTimeout"], ["$.store.get(x);", "$.store"], ["$.env.get(x);", "$.env"], ["fetch(u);", "fetch("], ['$["ui"];', "computed $[...]"],
    ['$.ui["toast"]("x");', "computed $.<namespace>[...]"], ["const { toast } = $.ui;", "destructured $"], ["$\n  [\"ui\"];", "computed $[...]"], ["$.ui\n  [\"toast\"];", "computed $.<namespace>[...]"], ["$\n  .env.get(x);", "$.env"]] as const) {
    const source = `${base.get("status.ts")}\n${extra}`, line = source.split("\n").length - extra.split("\n").length + 1;
    expect(forbidden(new Map(base).set("status.ts", source))).toContain(`status.ts:${line}: ${expected}: ${extra.split("\n")[0]}`);
  }
  const launch = new Map(base).set("status.ts", `${base.get("status.ts")}\nawait $.process.run(["ahub", "x"], {});`);
  expect(derivedSurface(launch).filter(line => !listed.includes(line))).toContain('launch: ["ahub", "x"]');
  const again = new Map(base).set("status.ts", `${base.get("status.ts")}\nawait $.process.run([call.executable, ...call.argv], {});`);
  expect(derivedSurface(again).filter(line => !listed.includes(line))).toEqual(["launch: [call.executable, ...call.argv] (2)"]);
  expect(surfaceSites(again).get("launch: [call.executable, ...call.argv] (2)")).toBe(`status.ts:${again.get("status.ts")!.split("\n").length}`);
});
