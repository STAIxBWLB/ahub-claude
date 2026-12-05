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
export function derivedSurface(sources: Map<string, string>): string[] {
  const out = new Set<string>(["env: none", "store: none", "timer: none"]);
  for (const source of sources.values()) {
    for (const m of source.matchAll(/\bon\(\s*(["'`])([\w.]+)\1(?:\s*,\s*(\{[^}]*\}))?/g)) out.add(`hook: ${m[2]}${m[3] ? m[3].replace(/\s+/g, " ").replace(/'/g, '"') : ""}`);
    for (const m of source.matchAll(/\$\.(\w+)\.(\w+)/g)) out.add(`call: $.${m[1]}.${m[2]}`);
    for (const m of source.matchAll(/\{\s*plugin:\s*"agent-hub-companion",\s*key:\s*"(\w+)"\s*\}/g)) out.add(`state: ${m[1]}`);
    // Each process launch site is its own line, so a second $.process.run is caught even though the call is listed.
    for (const m of source.matchAll(/\$\.process\.run\(\s*(\[[^\]]*\]|[^,)]+)/g)) out.add(`launch: ${m[1]!.replace(/\s+/g, " ")}`);
    for (const m of source.matchAll(/executable:\s*([^,]+),\s*argv:\s*\[([^\]]*)\]/g)) {
      const word = (token: string) => /^".*"$/.test(token.trim()) ? token.trim().slice(1, -1) : `<${token.trim()}>`;
      out.add(`process: ${[m[1]!, ...m[2]!.split(",")].map(word).join(" ")}`);
    }
  }
  return [...out].sort();
}
export function forbidden(sources: Map<string, string>): string[] {
  const rules: [RegExp, string][] = [[/\bsetInterval\s*\(/, "setInterval"], [/\bsetTimeout\s*\(/, "setTimeout"], [/\$\.store\b/, "$.store"], [/\$\.env\b/, "$.env"],
    [/\bfetch\s*\(/, "fetch("], [/\$\s*\[/, "computed $[...]"], [/\$\.\w+\s*\[/, "computed $.<namespace>[...]"], [/\}\s*=\s*\$(?:\.\w+)?\s*[;,)\n]/, "destructured $"], [/\$\.clock\b/, "$.clock"]];
  // Matched over the whole source, not line by line, so an access split across lines is caught; reported at its first line.
  const lines = (source: string) => source.split("\n");
  return [...sources].flatMap(([name, source]) => rules.flatMap(([rule, what]) =>
    [...`${source}\n`.matchAll(new RegExp(rule.source, "g"))].map(m => {
      const index = source.slice(0, m.index).split("\n").length;
      return `${name}:${index}: ${what}: ${lines(source)[index - 1]!.trim()}`;
    })));
}
const ledger = () => readFileSync(join(ROOT, "surface.txt"), "utf8").split("\n").map(line => line.trim()).filter(line => line && !line.startsWith("#"));

test("surface.txt lists exactly the hooks, $ calls, state keys and processes the module uses", () => {
  const derived = derivedSurface(hookSources()), listed = ledger();
  const unlisted = derived.filter(line => !listed.includes(line)), stale = listed.filter(line => !derived.includes(line));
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
    ['$.ui["toast"]("x");', "computed $.<namespace>[...]"], ["const { toast } = $.ui;", "destructured $"], ["$\n  [\"ui\"];", "computed $[...]"], ["$.ui\n  [\"toast\"];", "computed $.<namespace>[...]"]] as const) {
    const source = `${base.get("status.ts")}\n${extra}`, line = source.split("\n").length - extra.split("\n").length + 1;
    expect(forbidden(new Map(base).set("status.ts", source))).toContain(`status.ts:${line}: ${expected}: ${extra.split("\n")[0]}`);
  }
  const launch = new Map(base).set("status.ts", `${base.get("status.ts")}\nawait $.process.run(["ahub", "x"], {});`);
  expect(derivedSurface(launch).filter(line => !listed.includes(line))).toContain('launch: ["ahub", "x"]');
});
