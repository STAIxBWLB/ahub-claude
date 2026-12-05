import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { lex } from "./lex.ts";

// #10: every "Checked by" entry in PRINCIPLES.md names a test that exists, so removing or renaming one fails here.
const ROOT = join(import.meta.dir, "..");
// A test is declared by the tokens `test` or `measure`, `(`, then its title as a string literal (test/lex.ts): a title
// inside a comment, or a `test(...)` written inside a string, is not a declaration.
// Limit: this proves the declaration exists in the file, not that bun runs it (one moved into an uncalled helper still counts).
const declares = (source: string, title: string) => lex(source).some((token, i, tokens) =>
  (token.text === "test" || token.text === "measure") && tokens[i + 1]?.text === "(" && tokens[i + 2]?.string === title && tokens[i + 3]?.text === "," && tokens[i - 1]?.text !== ".");
export function checks(markdown: string): { section: string; file: string; title: string }[] {
  const out: { section: string; file: string; title: string }[] = [];
  let section = "", inChecks = false;
  for (const line of markdown.split(/\r\n?|\n/)) {
    if (line.startsWith("# ")) { section = line.slice(2); inChecks = false; continue; }
    if (/^- \*\*Checked by:\*\*/.test(line)) { inChecks = true; continue; }
    if (/^- /.test(line)) { inChecks = false; continue; }
    const m = /^\s+(?:[-*+]|\d+[.)]) `(test\/[\w./-]+\.tsx?)`: (.+)$/.exec(line);
    // An entry that does not parse is kept as unresolvable, so it fails instead of being skipped.
    if (inChecks && m) out.push({ section, file: m[1]!, title: m[2]! });
    else if (inChecks && /^\s+(?:[-*+]|\d+[.)]) /.test(line)) out.push({ section, file: "(unparsed)", title: line.trim() });
  }
  return out;
}
export const missing = (entries: ReturnType<typeof checks>, read: (file: string) => string | undefined) => entries.filter(({ file, title }) => {
  const source = read(file);
  return source === undefined || !declares(source, title);
}).map(({ file, title }) => `${file}: ${title}`);
const read = (file: string) => existsSync(join(ROOT, file)) ? readFileSync(join(ROOT, file), "utf8") : undefined;
const markdown = readFileSync(join(ROOT, "PRINCIPLES.md"), "utf8");

test("every promise in PRINCIPLES.md names at least one check, and every named test exists", () => {
  const entries = checks(markdown);
  const sections = [...markdown.matchAll(/^# (.+)$/gm)].map(m => m[1]!).filter(name => name !== "Principles");
  expect(sections.length, "PRINCIPLES.md has 7 promise sections; when adding or removing one, change this count in the same PR").toBe(7);
  for (const section of sections) expect(entries.some(entry => entry.section === section), `${section} names no check`).toBe(true);
  const gone = missing(entries, read);
  expect(gone, `named in PRINCIPLES.md but not found: ${gone.join(" | ")}`).toEqual([]);
});

test("a renamed or removed test is caught", () => {
  const entries = checks(markdown), first = entries[0]!;
  expect(missing([first], file => read(file)?.replace(first.title, `${first.title} (renamed)`))).toEqual([`${first.file}: ${first.title}`]);
  expect(missing([{ ...first, file: "test/absent.test.ts" }], read)).toHaveLength(1);
  // A CRLF checkout reads the same entries.
  expect(checks(markdown.replace(/\n/g, "\r\n"))).toEqual(entries);
  const nested = checks("# P\n- **Checked by:**\n  - `test/sub/absent.test.ts`: gone\n  - test/no-backticks.ts: gone");
  expect(missing(nested, read)).toHaveLength(2);
  expect(missing(checks("# P\n- **Checked by:**\n  * `test/absent.test.ts`: gone\n  + `test/absent.test.ts`: gone too\n  1. `test/absent.test.ts`: gone three"), read)).toHaveLength(3);
  const commented = (file: string) => read(file)?.split("\n").map(line => line.includes(first.title) ? `// ${line}` : line).join("\n");
  expect(missing([first], commented)).toEqual([`${first.file}: ${first.title}`]);
  const trailing = (file: string) => read(file)?.split("\n").map(line => line.includes(first.title) ? `const gone = 1; // ${line}` : line).join("\n");
  expect(missing([first], trailing)).toEqual([`${first.file}: ${first.title}`]);
  const inString = (file: string) => read(file)?.split("\n").map(line => line.includes(first.title) ? `const example = 'test(${JSON.stringify(first.title)}, () => {})';` : line).join("\n");
  expect(missing([first], inString)).toEqual([`${first.file}: ${first.title}`]);
  const extended = (file: string) => read(file)?.replace(JSON.stringify(first.title), `${JSON.stringify(first.title)} + " (more)"`);
  expect(missing([first], extended)).toEqual([`${first.file}: ${first.title}`]);
});
