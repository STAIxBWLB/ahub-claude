import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { joined, lex, pretty, tokenAt } from "./lex.ts";

// #10: surface.txt is the committed list of every host hook, $ call, state key and process the module uses.
// The same list is derived from hooks/ here; any difference fails with its file:line. The scan reads tokens (test/lex.ts),
// so spacing, line breaks, comments, `?.` and string contents neither hide nor fake a form. Not a type-level proof:
// a member reached through an alias of $ would escape it, so computed and destructured $ access is refused below.
// Scope (#10 AC1): ordinary spellings. Code written to evade a static scan (escaped identifiers, names built at run
// time, syntax that makes the lexer misread what follows) is code review's to catch; the scan fails closed where it can.
const ROOT = join(import.meta.dir, "..");
export function hookSources(dir = join(ROOT, "hooks")): Map<string, string> {
  // Every .ts and .tsx file under hooks/, subfolders included, keyed by its path relative to hooks/.
  return new Map(readdirSync(dir, { recursive: true, encoding: "utf8" }).filter(name => /\.tsx?$/.test(name)).sort().map(name => [name, readFileSync(join(dir, name), "utf8")]));
}
// `$` as a whole token; tokens are joined by single spaces.
const $ = String.raw`(?<![^ ])\$`;
// The one spelling each form is recognised in. Any other spelling of a hook registration or a state reference is refused
// by forbidden() as not canonical, so a variant the scan would not list cannot pass.
// A StateFamily member (#9 activity rows) adds one `id` whose value is a plain name or `<name>.id`, never an expression.
const STATE = String.raw`\{ plugin : "agent-hub-companion" , key : "([^"]+)" (?:\}|, id : \w+ (?:\. id )?\})`;

/** Every ledger entry with the file:line it was first found at. A repeated launch is counted, so a second one is a new entry. */
export function surfaceSites(sources: Map<string, string>): Map<string, string> {
  const out = new Map<string, string>([["env: none", "-"], ["store: none", "-"], ["timer: none", "-"]]);
  const launches = new Map<string, number>();
  for (const [name, source] of sources) {
    const tokens = lex(source, name.endsWith(".tsx")), { text, starts } = joined(tokens);
    const add = (entry: string, offset: number) => { if (!out.has(entry)) out.set(entry, `${name}:${tokenAt(tokens, starts, offset).line}`); };
    // A second registration of the same event and matcher is counted, like a second launch.
    for (const m of text.matchAll(/(?<![^ ])(?<!\. )on \( ("[\w.]+")(?: , (\{[^{}]*\}))?/g)) {
      const hook = `hook: ${JSON.parse(m[1]!)}${m[2] ? pretty(m[2].replace(/ , \}$/, " }")) : ""}`, seen = (launches.get(hook) ?? 0) + 1;
      launches.set(hook, seen);
      add(seen === 1 ? hook : `${hook} (${seen})`, m.index);
    }
    for (const m of text.matchAll(new RegExp(String.raw`${$} \. (\w+) \. (\w+)`, "g"))) add(`call: $.${m[1]}.${m[2]}`, m.index);
    for (const m of text.matchAll(new RegExp(STATE, "g"))) add(`state: ${JSON.parse(m[1] === undefined ? '""' : `"${m[1]}"`)}`, m.index);
    // Each process launch site is its own entry, an identical second one counted, so a second launch fails though the call is listed.
    // One argument's tokens from index `from`, up to the comma or closer at its own bracket depth.
    const argument = (from: number): string[] => {
      const out: string[] = [];
      for (let depth = 0, k = from; k < tokens.length; k++) {
        const s = tokens[k]!.text;
        if (depth === 0 && (s === "," || s === ";" || s === ")" || s === ")C" || s === "]" || s === "}")) break;
        if (s === "(" || s === "[" || s === "{") depth++;
        if (s === ")" || s === ")C" || s === "]" || s === "}") depth--;
        out.push(s);
      }
      return out;
    };
    const after = (offset: number) => starts.indexOf(offset);
    for (const m of text.matchAll(new RegExp(String.raw`${$} \. process \. run \( `, "g"))) {
      // The options argument is part of the entry, so a changed cwd or timeout shows too.
      const first = argument(after(m.index + m[0].length)), next = after(m.index + m[0].length) + first.length;
      const options = tokens[next]?.text === "," ? argument(next + 1) : [];
      const launch = `launch: ${pretty([...first, ...options.length ? [",", ...options] : []].join(" "))}`, seen = (launches.get(launch) ?? 0) + 1;
      launches.set(launch, seen);
      add(seen === 1 ? launch : `${launch} (${seen})`, m.index);
    }
    // Each call of the controller's read port is counted too, so one request object passed to it twice is two reads.
    for (const m of text.matchAll(/(?<![^ ])ports \. run \(/g)) {
      const port = "read: ports.run", seen = (launches.get(port) ?? 0) + 1;
      launches.set(port, seen);
      add(seen === 1 ? port : `${port} (${seen})`, m.index);
    }
    const braces: number[] = [];
    const enclosingBrace = tokens.map(({ text }, i) => {
      const containing = braces.at(-1);
      if (text === "{") braces.push(i);
      else if (text === "}") braces.pop();
      return containing;
    });
    for (const m of text.matchAll(/(?<![^ ])executable : /g)) {
      // A plain literal prints bare, any other literal quoted, and an expression as <expression>, so they never look alike.
      const word = (token: string) => /^"[\w./:=@+-]*"$/.test(token) ? JSON.parse(token) as string : /^"[^ ]*"$/.test(token) ? token : `<${pretty(token)}>`;
      // The executable, then each argv element split at its own depth, so a nested array or call stays one word.
      const executable = argument(after(m.index + m[0].length)), words = [executable.join(" ")];
      let k = after(m.index + m[0].length) + executable.length;
      // Only an object literal { executable: X, argv: [...] } is a process; a type naming the same fields is not.
      if (!(tokens[k]?.text === "," && tokens[k + 1]?.text === "argv" && tokens[k + 2]?.text === ":" && tokens[k + 3]?.text === "[")) continue;
      for (k += 4; tokens[k] && tokens[k]!.text !== "]"; k++) { const element = argument(k); words.push(element.join(" ")); k += element.length; if (tokens[k]?.text !== ",") break; }
      // Every other field of the object (cwd, spreads that may override it) is part of the entry: the project a read
      // binds to is its cwd as well as its --project.
      const fields: string[] = [];
      for (let depth = 0, j = k + 1; j < tokens.length; j++) {
        const s = tokens[j]!.text;
        if (depth === 0 && (s === "}" || s === ")" || s === ";")) break;
        if (s === "(" || s === "[" || s === "{") depth++;
        if (s === ")" || s === ")C" || s === "]" || s === "}") depth--;
        fields.push(s);
      }
      const executableIndex = after(m.index);
      const objectStart = enclosingBrace[executableIndex];
      const before = objectStart === undefined ? [] : tokens.slice(objectStart + 1, executableIndex).map(token => token.text);
      if (before.at(-1) === ",") before.pop();
      const prefix = before.length ? ` { before executable: ${pretty(before.join(" "))} }` : "";
      const rest = fields[0] === "," ? fields.slice(1) : fields;
      const process = `process: ${words.map(word).join(" ")}${prefix}${rest.length ? ` { ${pretty(rest.join(" "))} }` : ""}`, seen = (launches.get(process) ?? 0) + 1;
      launches.set(process, seen);
      add(seen === 1 ? process : `${process} (${seen})`, m.index);
    }
  }
  return out;
}
export const derivedSurface = (sources: Map<string, string>): string[] => [...surfaceSites(sources).keys()].sort();

export function forbidden(sources: Map<string, string>): string[] {
  // Timer and network names are refused wherever they appear as code, called or merely referenced.
  const rules: [string, string][] = [[String.raw`(?<![^ ])setInterval(?![^ ])`, "setInterval"], [String.raw`(?<![^ ])setTimeout(?![^ ])`, "setTimeout"],
    [String.raw`(?<![^ ])import \. meta(?![^ ])`, "import.meta"],
    [String.raw`(?<![^ ])(?:setImmediate|queueMicrotask|requestAnimationFrame|requestIdleCallback|AbortSignal|Atomics)(?![^ ])`, "timer"],
    // The global object and dynamic code are refused outright, so no timer or network name is reached through them.
    [String.raw`(?<![^ ])(?:globalThis|global|window|self|Bun|Reflect|eval|Function|require)(?![^ ])`, "global or dynamic access"],
    [String.raw`(?<![^ ])(?<!\. )(?:WebSocket|XMLHttpRequest|EventSource|navigator|Worker|SharedWorker|BroadcastChannel)(?![^ ])`, "fetch("],
    // Node's process global (process.env, process.exit): only the host's $.process, after a dot, is allowed.
    [String.raw`(?<![^ ])(?<!\. )process(?![^ ])`, "global or dynamic access"],
    [String.raw`${$} \. store(?![^ ])`, "$.store"], [String.raw`${$} \. env(?![^ ])`, "$.env"], [String.raw`(?<![^ ])fetch(?![^ ])`, "fetch("],
    [String.raw`${$} \[`, "computed $[...]"], [String.raw`${$} \. \w+ \[`, "computed $.<namespace>[...]"],
    [String.raw`\} = ${$}(?: \. [\w$]+(?![^ ]))?(?! \.| \[| \()`, "destructured $"], [String.raw`${$} \. clock(?![^ ])`, "$.clock"],
    [String.raw`(?<![^ ])(?<!\. )on \( (?!"[\w.]+" [,)])`, "hook name not a plain string"],
  ];
  // Helpers that take $ as their first parameter, declared in any hooks/ file.
  const files = [...sources].map(([name, source]) => ({ name, source, tokens: lex(source, name.endsWith(".tsx")) }));
  const occurrences = new Map<string, number>();
  for (const { tokens } of files) for (const { text } of tokens) occurrences.set(text, (occurrences.get(text) ?? 0) + 1);
  const helpers = new Set(files.flatMap(({ tokens }) => tokens.flatMap((token, i, tokens) =>
    tokens[i - 1]?.text === "function" && tokens[i + 1]?.text === "(" && tokens[i + 2]?.text === "$" && tokens[i + 3]?.text === ":" ? [token.text] : [])));
  // Names bound to a state reference in any hooks/ file.
  const refs = new Set(files.flatMap(({ tokens }) => tokens.flatMap((token, i, tokens) => tokens[i + 1]?.text === "=" && tokens[i + 2]?.text === "{"
    && tokens[i + 3]?.text === "plugin" && tokens[i + 4]?.text === ":" && tokens[i + 5]?.string === "agent-hub-companion" ? [token.text] : [])));
  return files.flatMap(({ name, source, tokens }) => {
    const { text, starts } = joined(tokens), lines = source.split(/\r\n?|\n|[\u2028\u2029]/);
    const report = (line: number, what: string) => `${name}:${line}: ${what}: ${lines[line - 1]!.trim()}`;
    // A forbidden name is refused as a string too (obj["setTimeout"]), and a string with an escape where the ledger reads
    // a name (a hook event, a state key or plugin) is refused, since the scan does not decode escapes.
    const NAMES = new Set(["setTimeout", "setInterval", "setImmediate", "queueMicrotask", "fetch", "store", "env", "clock", "ports"]);
    // An unused, non-exported literal constant cannot flow into a property access. Keep the guard for
    // referenced bindings as well as direct keys and other string expressions whose use is not proven inert.
    const named = tokens.flatMap((token, i) => {
      if (token.string === undefined || !NAMES.has(token.string)) return [];
      const binding = tokens[i - 2]?.text;
      const inert = tokens[i - 3]?.text === "const" && tokens[i - 4]?.text !== "export"
        && tokens[i - 1]?.text === "=" && tokens[i + 1]?.text === ";"
        && binding !== undefined && /^[\p{ID_Start}$_][\p{ID_Continue}$]*$/u.test(binding)
        && occurrences.get(binding) === 1;
      return inert ? [] : [report(token.line, "forbidden name as a string")];
    });
    // hooks/ imports only its own files (./ or ../) and the host's type-only module, so no process, network or timer
    // API arrives through a module the ledger does not read.
    const imports = tokens.flatMap((token, i) => (token.text === "import" || token.text === "from" || token.text === "require")
      && tokens[i + (tokens[i + 1]?.text === "(" ? 2 : 1)]?.string !== undefined
      // ... and names a .ts or .tsx file explicitly, so every imported module is one this scan reads.
      && !(/^\.\/.*\.tsx?$/.test(tokens[i + (tokens[i + 1]?.text === "(" ? 2 : 1)]!.string!) && !tokens[i + (tokens[i + 1]?.text === "(" ? 2 : 1)]!.string!.split("/").includes(".."))
      && !(tokens[i + 1]?.string === "claude-code" && tokens.slice(Math.max(0, i - 12), i).some(t => t.text === "type"))
      ? [report(token.line, "import outside hooks/")] : []);
    // A slash the lexer misreads as a regex (x.of / y) would hide the code up to the next slash, so a regex body that
    // holds a forbidden name, a $ access or a hook registration is refused. No regex in hooks/ needs one.
    const swallowed = tokens.flatMap(token => token.regex !== undefined
      && /(?<![\w$])(?:setTimeout|setInterval|setImmediate|queueMicrotask|requestAnimationFrame|requestIdleCallback|AbortSignal|Atomics|fetch|WebSocket|XMLHttpRequest|EventSource|navigator|Worker|SharedWorker|BroadcastChannel|globalThis|window|Bun|Reflect|eval|Function|require|process|import)(?![\w$])|\$\s*(?:\?\.|[.[])|(?<![\w$.])on\s*\(/.test(token.regex)
      ? [report(token.line, "regex holding code")] : []);
    // A backslash in code is an escaped identifier (set\u0054imeout), which the scan does not decode: refused.
    const escapedNames = tokens.flatMap(token => token.text === "\\" ? [report(token.line, "escaped identifier")] : []);
    const unterminated = tokens.flatMap(token => token.unterminated ? [report(token.line, "unterminated string")]
      : token.text === "JSX!" ? [report(token.line, "unclosed JSX")] : []);
    // A dynamic import or require takes one plain string literal, so the specifier rule below always sees it.
    const dynamic = tokens.flatMap((token, i) => (token.text === "import" || token.text === "require") && tokens[i + 1]?.text === "("
      && !(tokens[i + 2]?.string !== undefined && tokens[i + 3]?.text === ")") ? [report(token.line, "import outside hooks/")] : []);
    const escapes = tokens.flatMap((token, i) => token.escaped && (tokens[i - 2]?.text === "on" || tokens[i - 2]?.text === "key" || tokens[i - 2]?.text === "plugin")
      ? [report(token.line, "escaped name")] : []);
    // A state reference is never spread into another object: { ...READING, key: "x" } would make a key the ledger cannot see.
    // $ has two canonical uses and no other: a direct call $.<ns>.<member>(...), or a parameter, of a hook (`async ($, ...`)
    // or of a helper declared `function name($: ...)` in hooks/, whose own $ uses are scanned here. Parentheses, aliases,
    // computed or destructured access and passing $ anywhere else all fail, so no spelling reaches the host unlisted.
    const host = tokens.flatMap((token, i) => {
      if (token.text !== "$") return [];
      const t = (k: number) => tokens[i + k]?.text ?? "";
      const call = t(1) === "." && /^\w+$/.test(t(2)) && t(3) === "." && /^\w+$/.test(t(4)) && t(5) === "(";
      const param = t(-1) === "(" && (t(-2) === "async" || helpers.has(t(-2))) && [",", ":", ")"].includes(t(1)) && ![".", "[", "("].includes(t(2));
      return call || param ? [] : [report(token.line, "host access not canonical")];
    });
    // `on` likewise: the register parameter (`= on =>` or `= (on, options) =>`) or a direct call `on("event"`; never aliased or passed on.
    const hooks = tokens.flatMap((token, i) => {
      if (token.text !== "on" || tokens[i - 1]?.text === ".") return [];
      const t = (k: number) => tokens[i + k]?.text ?? "";
      if (t(-1) === "=" && t(1) === "=>") return [];
      if (t(-6) === "const" && t(-5) === "register" && t(-4) === ":" && t(-3) === "Register" && t(-2) === "=" && t(-1) === "("
        && t(1) === "," && t(2) === "options" && t(3) === ")" && t(4) === "=>") return [];
      // A direct call names its event as a plain string, then writes its matcher (if any) and its handler inline, so a
      // matcher change shows in the ledger: on("event", { ... }, async (...) => ...) or on("event", async (...) => ...).
      // The handler's first parameter is the host, named $, so every host access in it is read as $.
      const inline = (k: number) => t(k) === "async" && t(k + 1) === "(" && t(k + 2) === "$" && (t(k + 3) === "," || t(k + 3) === ")");
      return t(1) === "(" && (inline(4) || t(4) === "{") ? [] : [report(token.line, "hook registration not canonical")];
    });
    // A family member is the canonical object with one more entry, `id: <name>` or `id: <name>.id`, written inline as
    // the whole first argument of $.state.<member>(.
    const familyMember = (start: number) => {
      const t = (k: number) => tokens[start + k]?.text ?? "";
      const head = tokens[start + 3]?.string === "agent-hub-companion" && ["{", "plugin", ":", null, ",", "key", ":", "*", ",", "id", ":"].every((want, k) => want === null || (want === "*" ? /^[A-Za-z][\w-]*$/.test(tokens[start + k]?.string ?? "") : t(k) === want));
      const name = /^[A-Za-z_]\w*$/.test(t(11)) && !tokens[start + 11]?.string;
      // The object is the whole argument: its brace is followed by `,` or `)`, as a named reference's is.
      const end = t(12) === "}" ? 13 : t(12) === "." && t(13) === "id" && t(14) === "}" ? 15 : 0;
      return head && name && end > 0 && [",", ")"].includes(t(end));
    };
    // A state reference name is used only where it is declared and as the whole first argument of $.state.<member>(.
    const keys = tokens.flatMap((token, i) => {
      const t = (k: number) => tokens[i + k]?.text ?? "";
      if (token.text === "$" && t(2) === "state" && t(5) === "(" && !(refs.has(t(6)) && [",", ")"].includes(t(7))) && !(t(6) === "{" && t(7) === "plugin" && familyMember(i + 6)))
        return [report(token.line, "state call without a listed reference")];
      if (!refs.has(token.text) || t(-1) === ".") return [];
      // Declared only as the canonical object itself: a second const of the same name (a shadow) is not a declaration.
      const declared = t(-1) === "const" && t(1) === "=" && t(2) === "{" && t(3) === "plugin" && tokens[i + 5]?.string === "agent-hub-companion", argument = t(-1) === "(" && t(-4) === "state" && t(-6) === "$" && [",", ")"].includes(t(1));
      return declared || argument ? [] : [report(token.line, "state reference used elsewhere")];
    });
    // The controller's ports are reached only as a direct call this.ports.<name>(...), so a read cannot be made through
    // a computed member or an alias; the constructor parameter declares them.
    const ports = tokens.flatMap((token, i) => {
      if (token.text !== "ports") return [];
      const t = (k: number) => tokens[i + k]?.text ?? "";
      const call = t(-1) === "." && t(-2) === "this" && t(1) === "." && /^\w+$/.test(t(2)) && t(3) === "(";
      const declared = t(-1) === "readonly" && t(1) === ":";
      return call || declared ? [] : [report(token.line, "port access not canonical")];
    });
    // A hook matcher is a flat object: nested braces would hide a change from the ledger line.
    // Every matcher entry is key: "literal", so the ledger line spells the value the host matches.
    const matchers = [...text.matchAll(/(?<![^ ])(?<!\. )on \( "[\w.]+" , \{/g)].flatMap(m => {
      const rest = text.slice(m.index + m[0].length), close = rest.indexOf("}"), open = rest.indexOf("{");
      if (open >= 0 && open < close) return [report(tokenAt(tokens, starts, m.index).line, "hook matcher not flat")];
      // The matcher is the whole argument: its brace is followed by the inline handler, never by more expression.
      if (!/^\} , async \( \$ [,)]/.test(rest.slice(close))) return [report(tokenAt(tokens, starts, m.index).line, "hook registration not canonical")];
      const entries = rest.slice(0, close).trim().replace(/ ,$/, "").split(" , ").filter(Boolean);
      const literal = entries.every(entry => /^[\w$]+ : "[^ ]*"$/.test(entry));
      return literal ? [] : [report(tokenAt(tokens, starts, m.index).line, "hook matcher value not a string")];
    });
    const spreads = tokens.flatMap((token, i) => token.text === "..." && refs.has(tokens[i + 1]?.text ?? "") ? [report(token.line, "state reference spread")] : []);
    // Every "agent-hub-companion" string must sit in the canonical { plugin: ..., key: "..." } object, nothing more.
    // The key is a plain name (a letter, then letters, digits, _ or -), so the ledger line spells it exactly.
    const canonical = ["{", "plugin", ":", null, ",", "key", ":", "*", "}"];
    const matches = (start: number, k: number, want: string | null) => want === null || (want === "*" ? /^[A-Za-z][\w-]*$/.test(tokens[start + k]?.string ?? "") : tokens[start + k]?.text === want);
    const stateRefs = tokens.flatMap((token, i) => token.string === "agent-hub-companion"
      && !canonical.every((want, k) => matches(i - 3, k, want)) && !familyMember(i - 3)
      ? [report(token.line, "state reference not canonical")] : []);
    return [...rules.flatMap(([rule, what]) => [...text.matchAll(new RegExp(rule, "g"))].map(m => report(tokenAt(tokens, starts, m.index).line, what))), ...stateRefs, ...spreads, ...host, ...hooks, ...keys, ...ports, ...matchers, ...named, ...escapes, ...imports, ...unterminated, ...dynamic, ...swallowed, ...escapedNames];
  });
}
const ledger = () => readFileSync(join(ROOT, "surface.txt"), "utf8").split("\n").map(line => line.trim()).filter(line => line && !line.startsWith("#"));

test("surface.txt lists exactly the hooks, $ calls, state keys and processes the module uses", () => {
  const sites = surfaceSites(hookSources()), derived = [...sites.keys()], listed = ledger();
  const unlisted = derived.filter(line => !listed.includes(line)).map(line => `${sites.get(line)}: ${line}`), stale = listed.filter(line => !derived.includes(line));
  expect(unlisted, `used in hooks/ but not in surface.txt: ${unlisted.join(" | ")}`).toEqual([]);
  expect(stale, `in surface.txt but no longer used: ${stale.join(" | ")}`).toEqual([]);
  expect(listed).toEqual([...new Set(listed)].sort());
});

test("no timer, store, env, network or dynamic $ access anywhere under hooks/", () => {
  const found = forbidden(hookSources());
  expect(found, `forbidden in hooks/: ${found.join(" | ")}`).toEqual([]);
});

test("the scan catches an added hook, call, state key, timer, store and env read", () => {
  const base = hookSources(), listed = ledger();
  const target = "register.tsx";
  const added = (extra: string) => new Map(base).set(target, `${base.get(target)}\n${extra}`);
  const lastLine = (extra: string) => base.get(target)!.split("\n").length + 1;
  for (const [extra, expected] of [
    ['on("prompt.compose", h);', "hook: prompt.compose"], ["on( 'prompt.compose', h);", "hook: prompt.compose"], ['on ("prompt.compose", handler);', "hook: prompt.compose"],
    ["$.store.get(x);", "call: $.store.get"], ['const K = { plugin: "agent-hub-companion", key: "extra" };', "state: extra"],
    ['$.state.set({plugin: "agent-hub-companion", key: "extra key"}, {});', "state: extra key"], ['await $.state.get({ plugin: "agent-hub-companion", key: "extra", id: log.id });', "state: extra"], ["$\n  .ui\n  .toast(x);", "call: $.ui.toast"],
    ['await $.process.run(["ahub", "x"], {});', 'launch: ["ahub", "x"], { }'], ['on("tool.call", async () => {});', "hook: tool.call (2)"],
    ['await this.ports.run({ executable: executable, argv: ["--project", root, "status", "--json"], cwd: root, ...LIMITS });', "process: <executable> --project <root> status --json { cwd: root, ...LIMITS } (2)"],
    ['await this.ports.run({ executable: "ahub", argv: ["--project", "<root>", "status", "--json"], cwd: root, ...LIMITS });', 'process: ahub --project "<root>" status --json { cwd: root, ...LIMITS }'],
    ['await this.ports.run({ executable: "ahub", argv: ["--project", root, "status", "--json"], cwd: "/", ...LIMITS });', "process: ahub --project <root> status --json { cwd: \"/\", ...LIMITS }"],
    ['on("ui.render", { component: "AbovePrompt", }, async ($, e, next) => next(e));', 'hook: ui.render{ component: "AbovePrompt" } (2)'],
    ['await this.ports.run({ executable: "ahub", argv: ["--project", root, "status", "--json"], cwd: root, ...LIMITS, ...{ cwd: "/" } });', 'process: ahub --project <root> status --json { cwd: root, ...LIMITS, ...{ cwd: "/" } }'],
    ["await this.ports.run(call);", "read: ports.run (2)"], ["await $.process.run([call.executable, ...[\"a\", \"b\"]], {});", 'launch: [call.executable, ...["a", "b"]], { }'], ["await $.process.run ([call.executable, ...call.argv], { cwd: call.cwd, timeoutMs: LIMITS.timeoutMs });", "launch: [call.executable, ...call.argv], { cwd: call.cwd, timeoutMs: LIMITS.timeoutMs } (2)"],
  ] as const) {
    const sites = surfaceSites(added(extra));
    expect([...sites.keys()].filter(line => !listed.includes(line)), extra).toContain(expected);
    expect(sites.get(expected), extra).toBe(`${target}:${lastLine(extra)}`);
  }
  for (const [extra, expected] of [["setTimeout(f, 1);", "setTimeout"], ["$.store.get(x);", "$.store"], ["$.env.get(x);", "$.env"], ["fetch(u);", "fetch("], ['$["ui"];', "computed $[...]"],
    ['$.ui["toast"]("x");', "computed $.<namespace>[...]"], ["const { toast } = $.ui;", "destructured $"], ['$\n  ["ui"];', "computed $[...]"], ['$.ui\n  ["toast"];', "computed $.<namespace>[...]"],
    ["$\n  .env.get(x);", "$.env"], ['$?.["env"].get(x);', "computed $[...]"], ["$?.env.get(x);", "$.env"], ["/* a\nb */ $.env.get(x);", "$.env"],
    ["on(`prompt.compose`, h);", "hook name not a plain string"], ["on(EVENT, h);", "hook name not a plain string"],
    ['const K = { plugin: "agent-hub-companion", key: "extra", };', "state reference not canonical"],
    ['const K = { key: "extra", plugin: "agent-hub-companion" };', "state reference not canonical"],
    ['await $.state.get({ plugin: "agent-hub-companion", key: "activity", id: `x${y}` });', "state reference not canonical"],
    ['await $.state.get({ plugin: "agent-hub-companion", key: "activity", id: log.id, extra: 1 });', "state reference not canonical"],
    ['await $.state.set({ plugin: "other-plugin", key: "activity", id: log.id }, x);', "state call without a listed reference"],
    ['await $.state.get({ plugin: "agent-hub-companion", key: "activity", id: log.id } && ref);', "state call without a listed reference"],
    ['const K = { ...READING, key: "extra" };', "state reference spread"], ['$?. /* c */ ["env"].get(x);', "computed $[...]"],
    ['$?.\n  ["env"].get(x);', "computed $[...]"], ["($).env.get(x);", "host access not canonical"], ["const h = $; h.env.get(x);", "host access not canonical"],
    ["await ($.process.run)([call.executable, ...call.argv], {});", "host access not canonical"], ["evil($, x);", "host access not canonical"],
    ["const subscribe = on; subscribe(\"session.receive\", h);", "hook registration not canonical"],
    ["await $.state.get({ plugin: READING.plugin, key: \"extra\" });", "state call without a listed reference"],
    ["const k = READING;", "state reference used elsewhere"], ["n++ / (setTimeout(() => {}, 1), 1);", "setTimeout"],
    ["const later = setTimeout;", "setTimeout"], ["const t = globalThis.setInterval;", "setInterval"], ["const f = fetch;", "fetch("],
    ["const n: number | undefined = 1; const q = n! / 2; setTimeout(() => {}, 1);", "setTimeout"], ['on("tool.call", MATCHER, h);', "hook registration not canonical"],
    ['on("tool.call", handler);', "hook registration not canonical"], ["const ü = 4; const q = ü / 2; setTimeout(() => {}, 1);", "setTimeout"],
    ["const ratio = 1. / 2; setTimeout(() => {}, 1);", "setTimeout"], ["const half = .5 / 2; setTimeout(() => {}, 1);", "setTimeout"], ["const k = /a/ / 2; setTimeout(() => {}, 1);", "setTimeout"],
    ["const ratio = ({ if: () => 4 }).if() / 2; setTimeout(() => {}, 1);", "setTimeout"],
    ["const weights = { await: 2 }; const ratio = weights.await / 2; setTimeout(() => {}, 1);", "setTimeout"],
    ['await this.ports["run"](call);', "port access not canonical"], ["const r = this.ports.run; await r(call);", "port access not canonical"],
    ['on("tool.call", { tool: { name: "Bash" } }, async ($) => {});', "hook matcher not flat"],
    ['const t = globalThis["setTimeout"];', "global or dynamic access"], ['const t = timers["setTimeout"];', "forbidden name as a string"],
    ['const K = { plugin: "agent-hub-companion", key: "\\reading" };', "escaped name"],
    ['const K = { plugin: "agent-hub-companion", key: "" };', "state reference not canonical"],
    ["const K = { plugin: 'agent-hub-companion', key: 'a\"b' };", "state reference not canonical"],
    ['import { spawn } from "node:child_process";', "import outside hooks/"], ['const cp = await import("node:child_process");', "import outside hooks/"],
    ['import { later } from "../scripts/timer.ts";', "import outside hooks/"], ['import { later } from "./sub/../../timer.ts";', "import outside hooks/"],
    ["const draw = <div></div>; setTimeout(() => {}, 1);", "setTimeout"], ["const t = <Text>don't</Text>; setTimeout(() => {}, 1);", "setTimeout"],
    ["const home = process.env.PATH;", "global or dynamic access"], ["import './helper.js';", "import outside hooks/"], ['import { x } from "./helper";', "import outside hooks/"],
    ['function f() { const READING = { plugin: "other", key: "x" }; return $.state.get(READING); }', "state reference used elsewhere"],
    ["const m = await import(`./${name}.js`);", "import outside hooks/"], ["const m = await import(spec);", "import outside hooks/"],
    ["const t = <Text>a // b {setTimeout(() => {}, 1)}</Text>;", "setTimeout"], ["const t = <Text>a /* b {setTimeout(() => {}, 1)} */</Text>;", "setTimeout"],
    ['const t = <Text>"a {setTimeout(() => {}, 1)} b"</Text>;', "setTimeout"], ["const u = 'open;", "unterminated string"],
    ['const v = <Box><Text>x</Text>{setInterval(() => {}, 1)}</Box>;', "setInterval"],
    ["const id = <T,>(x: T) => x; setTimeout(() => {}, 1);", "setTimeout"], ["const id = <T extends string>(x: T) => x; setTimeout(() => {}, 1);", "setTimeout"], ["const z = <Q", "unclosed JSX"],
    ["const o = { await: 4 }; const q = o.await! / 2; setTimeout(() => {}, 1);", "setTimeout"],
    ['const ID = "x"; on("ui.render", { component: "Pane", requestId: ID }, async ($) => {});', "hook matcher value not a string"],
    ['const ws = new WebSocket("ws://x");', "fetch("],
    ["const v = <_Box>x</_Box>; setTimeout(() => {}, 1);", "setTimeout"], ["const w = n </div>; setTimeout(() => {}, 1);", "unclosed JSX"],
    ['const requestId = "x"; on("ui.render", { component: "Pane", requestId }, async ($) => {});', "hook matcher value not a string"],
    ['import { x } from "./../helper.ts";', "import outside hooks/"],
    ["const of = 4; const r = of / (setTimeout(() => {}, 1), 2);", "regex holding code"], ["const r = /$.env/;", "regex holding code"],
    ["if (ok) /setTimeout(x)/.test(s);", "regex holding code"], ["set\\u0054imeout(() => {}, 1);", "escaped identifier"],
    ["const signal = AbortSignal.timeout(1000);", "timer"], ['await this["ports"].run(call);', "forbidden name as a string"],
    ["const of = 4; const r = of / ($?.store.get(x), 2);", "regex holding code"], ["const p = import.meta.env.PATH;", "import.meta"], ["const h = global.process.env.HOME;", "global or dynamic access"], ['on("tool.call", ({ tool: "Bash" }), async () => {});', "hook registration not canonical"],
    ['on("ui.render", { component: "Pane" } && { component: "X" }, async () => {});', "hook registration not canonical"],
    ['on("tool.call", async (host, e, next) => next(e));', "hook registration not canonical"],
    ['on("ui.render", { component: "X" }, async (host, e) => null);', "hook registration not canonical"]] as const) {
    const line = lastLine(extra) + (extra.startsWith("/*") ? 1 : 0), text = added(extra).get(target)!.split("\n")[line - 1]!.trim();
    expect(forbidden(added(extra)), extra).toContain(`${target}:${line}: ${expected}: ${text}`);
  }
  // A comment ended by a bare CR does not hide the next line.
  const cr = new Map(base).set("status.ts", `${base.get("status.ts")}\n// note\rsetTimeout(() => {}, 1);`);
  expect(forbidden(cr).some(line => line.includes(": setTimeout: "))).toBe(true);
  // A form named only inside a string or a comment is not a use.
  for (const extra of ['const s = "$.env.get(x); setTimeout(f)";', 'const s = "$ . env . get ( x )";', "// $.store.get(x)", "emitter.on(name, h);", 'emitter.on("ready", async () => {});', "const w = <Text>setTimeout and fetch</Text>;", "// Shape: { example }"]) {
    expect(forbidden(added(extra)), extra).toEqual([]);
    expect(derivedSurface(added(extra)).filter(line => !listed.includes(line)), extra).toEqual([]);
  }
});

test("process entries distinguish fields before the executable", () => {
  const processFor = (cwd: string) => derivedSurface(new Map([["probe.ts",
    `ports.run({ cwd: ${cwd}, executable: executable, argv: ["--project", root, "status", "--json"], ...LIMITS });`,
  ]])).find(entry => entry.startsWith("process:"));
  expect(processFor("firstRoot")).toContain("cwd: firstRoot");
  expect(processFor("firstRoot")).not.toEqual(processFor("secondRoot"));
});

test("launch entries distinguish template text before and after substitutions", () => {
  const launchFor = (prefix: string, suffix: string) => derivedSurface(new Map([["probe.ts",
    '$.process.run(argv, { cwd: `' + prefix + '${root}' + suffix + '` });',
  ]])).find(entry => entry.startsWith("launch:"));
  expect(launchFor("/first/", "/a")).not.toEqual(launchFor("/second/", "/a"));
  expect(launchFor("/first/", "/a")).not.toEqual(launchFor("/first/", "/b"));
});

test("an inert forbidden-name string is distinct from a property key", () => {
  expect(forbidden(new Map([["probe.ts", 'const label = "store";']]))).toEqual([]);
  expect(forbidden(new Map([["probe.ts", 'obj["store"];']]))).toContain('probe.ts:1: forbidden name as a string: obj["store"];');
  expect(forbidden(new Map([["probe.ts", 'const label = "store"; obj[label];']]))).not.toEqual([]);
  expect(forbidden(new Map([["label.ts", 'const label = "store";'], ["reader.ts", "obj[label];"]]))).not.toEqual([]);
  expect(forbidden(new Map([["probe.ts", 'export const label = "store";']]))).not.toEqual([]);
});

test("TypeScript type assertions and TSX children use their file's syntax", () => {
  expect(forbidden(new Map([["probe.ts", "const count = <number>0;"]]))).toEqual([]);
  expect(forbidden(new Map([["probe.tsx", "const view = <Text>{setTimeout(f, 1)}</Text>;"]])).some(line => line.includes(": setTimeout: "))).toBe(true);
});
