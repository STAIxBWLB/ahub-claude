import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

// #10: every "Checked by" entry in PRINCIPLES.md names a test that exists, so removing or renaming one fails here.
const ROOT = join(import.meta.dir, "..");
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// A commented-out test must not count: drop block and line comments before looking for declarations.
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");
export function checks(markdown: string): { section: string; file: string; title: string }[] {
  const out: { section: string; file: string; title: string }[] = [];
  let section = "", inChecks = false;
  for (const line of markdown.split("\n")) {
    if (line.startsWith("# ")) { section = line.slice(2); inChecks = false; continue; }
    if (/^- \*\*Checked by:\*\*/.test(line)) { inChecks = true; continue; }
    if (/^- /.test(line)) { inChecks = false; continue; }
    const m = /^\s+- `(test\/[\w./-]+\.tsx?)`: (.+)$/.exec(line);
    // An entry that does not parse is kept as unresolvable, so it fails instead of being skipped.
    if (inChecks && m) out.push({ section, file: m[1]!, title: m[2]! });
    else if (inChecks && /^\s+- /.test(line)) out.push({ section, file: "(unparsed)", title: line.trim() });
  }
  return out;
}
export const missing = (entries: ReturnType<typeof checks>, read: (file: string) => string | undefined) => entries.filter(({ file, title }) => {
  const source = read(file);
  return source === undefined || !new RegExp(`\\b(?:test|measure)\\(\\s*(["\`])${escape(title)}\\1`).test(code(source));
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
  const nested = checks("# P\n- **Checked by:**\n  - `test/sub/absent.test.ts`: gone\n  - test/no-backticks.ts: gone");
  expect(missing(nested, read)).toHaveLength(2);
  const commented = (file: string) => read(file)?.split("\n").map(line => line.includes(first.title) ? `// ${line}` : line).join("\n");
  expect(missing([first], commented)).toEqual([`${first.file}: ${first.title}`]);
  const trailing = (file: string) => read(file)?.split("\n").map(line => line.includes(first.title) ? `const gone = 1; // ${line}` : line).join("\n");
  expect(missing([first], trailing)).toEqual([`${first.file}: ${first.title}`]);
});
