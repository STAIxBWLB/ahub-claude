// #10: a small TypeScript lexer for the surface and principles scans. Comments are dropped, strings become one token
// (single quotes rewritten as double), each template text segment is kept as one token while its `${...}` code is lexed, and
// `?.` reads as `.` (or nothing before `[` and `(`). The scans then match token sequences, so spacing, line breaks,
// comments and string contents cannot hide or fake a form. When jsx is true (for .tsx files), the lexer distinguishes
// tags, child text and {expressions}: child text is one opaque token (quotes, slashes and comment marks in it are text), while
// attributes and {expressions} are lexed as code. Not a parser: it reads tokens, not meaning.
export type Token = { text: string; line: number; string?: string; escaped?: true; unterminated?: true; regex?: string };

const REGEX_AFTER = new Set(["return", "typeof", "case", "do", "else", "in", "of", "new", "delete", "void", "throw", "yield", "await"]);
const PUNCT = ["...", "?.", "=>", "===", "!==", "==", "!=", "<=", ">=", "&&", "||", "??", "++", "--", "+=", "-=", "**"];

export function lex(input: string, jsx = false): Token[] {
  // Every line terminator TypeScript knows (CRLF, CR, LS, PS) becomes LF, so comments and line numbers end where TS ends them.
  const source = input.replace(/\r\n?|[\u2028\u2029]/g, "\n");
  // "tag": inside an opening tag; "ctag": inside a closing tag; "text": the children of an open element.
  const out: Token[] = [], stack: ("brace" | "template" | "tag" | "ctag" | "text")[] = [], parens: boolean[] = [];
  const CONTROL = new Set(["if", "while", "for", "with"]);
  let i = 0, line = 1;
  const push = (text: string, at: number, string?: string) => out.push({ text, line: at, ...(string === undefined ? {} : { string }) });
  const template = () => { // from just after "`" or "}" of a ${...}, to the closing "`" or the next "${"
    const start = line, from = i;
    while (i < source.length && source[i] !== "`" && !(source[i] === "$" && source[i + 1] === "{")) { if (source[i] === "\\") i++; if (source[i] === "\n") line++; i++; }
    push(`\`${JSON.stringify(source.slice(from, i)).replace(/ /g, "\\u0020")}\``, start);
    if (source[i] === "`") { i++; return; }
    if (i >= source.length) { out.at(-1)!.unterminated = true; return; }
    push("{", line); i += 2; stack.push("template");
  };
  // Whether the last token ends an operand, so a following "/" divides and a following "<" compares.
  const operandEnds = () => {
    const prev = out.at(-1)?.text, before = out.at(-2)?.text ?? "";
    // A "!" right after an operand is TypeScript's non-null assertion (x! / y); a keyword after a dot is a name (x.await).
    // (A keyword-named property, x.await!, is an operand too.)
    if (prev === "!" && /^[\p{ID_Continue}$)\]]/u.test(before) && (!REGEX_AFTER.has(before) || out.at(-3)?.text === ".") && before !== ")C") return true;
    if (prev === undefined || prev === ")C" || prev === "+" || prev === "-") return false;
    if (REGEX_AFTER.has(prev)) return before === ".";
    return /^(?:[\p{ID_Continue}$)\]}`"+-]|\.\d|\/R\/)/u.test(prev);
  };
  const jsxText = () => { // the children of an element, up to a "{" expression or a "<" tag
    const start = line, from = i;
    while (i < source.length && source[i] !== "{" && source[i] !== "<") { if (source[i] === "\n") line++; i++; }
    if (i > from) push("`J`", start);
    if (source[i] === "{") { stack.push("brace"); push("{", line); i++; return; }
    if (source[i] === "<" && source[i + 1] === "/") { stack.pop(); stack.push("ctag"); push("<", line); push("/", line); i += 2; return; }
    if (source[i] === "<") { stack.push("tag"); push("<", line); i++; }
  };
  while (i < source.length) {
    if (stack.at(-1) === "text") { jsxText(); continue; }
    const c = source[i]!;
    if (c === "\n") { line++; i++; continue; }
    if (/\s/.test(c)) { i++; continue; }
    if (source.startsWith("//", i)) { while (i < source.length && source[i] !== "\n") i++; continue; }
    if (source.startsWith("/*", i)) {
      const end = source.indexOf("*/", i + 2), stop = end < 0 ? source.length : end + 2;
      line += source.slice(i, stop).split("\n").length - 1; i = stop; continue;
    }
    // "<" where an operand is expected, before a name or ">", opens a JSX element (or fragment).
    // A generic arrow (<T,>(x) => x, <T extends U>(x) => x) is a type parameter list, not an element.
    const generic = /^<\s*[\p{ID_Start}$_][\p{ID_Continue}$]*\s*(?:,|extends\b)/u.test(source.slice(i, i + 200));
    if (jsx && c === "<" && !generic && !operandEnds() && /[\p{ID_Start}$_>]/u.test(source[i + 1] ?? "")) { stack.push("tag"); push("<", line); i++; continue; }
    // "</" outside JSX text means an element was missed: refuse it loudly rather than lex its slash as a regex.
    if (jsx && c === "<" && source[i + 1] === "/" && stack.at(-1) !== "text") { push("JSX!", line); push("<", line); i++; continue; }
    // ">" ends a tag: an opening tag not self-closed ("/>") starts its children's text.
    if (c === ">" && (stack.at(-1) === "tag" || stack.at(-1) === "ctag")) {
      const opening = stack.pop() === "tag" && out.at(-1)?.text !== "/";
      push(">", line); i++;
      if (opening) stack.push("text");
      continue;
    }
    if (c === '"' || c === "'") {
      // An escape is not decoded: the token is marked, and the scans refuse an escaped string where a name is expected.
      let j = i + 1, value = "", escaped = false;
      while (j < source.length && source[j] !== c && source[j] !== "\n") { if (source[j] === "\\") { escaped = true; if (source[j + 1] === "\n") line++; value += source[j] + source[j + 1]; j += 2; continue; } value += source[j]; j++; }
      // Spaces inside a string are escaped, so the space-joined text has no token boundary inside a string.
      push(JSON.stringify(value).replace(/ /g, "\\u0020"), line, value); if (escaped) out.at(-1)!.escaped = true;
      // A quote with no closing quote on its line is marked, and the surface scan refuses it, so it cannot silently
      // swallow the rest of a line.
      if (source[j] !== c) out.at(-1)!.unterminated = true;
      i = j + 1; continue;
    }
    if (c === "`") { i++; template(); continue; }
    if (c === "{") { stack.push("brace"); push("{", line); i++; continue; }
    if (c === "}") { push("}", line); i++; if (stack.pop() === "template") template(); continue; }
    // A slash where an operand is expected opens a regex; after an operand (a postfix ++, x!, 1., /re/) it divides.
    if (c === "/" && stack.at(-1) !== "tag" && stack.at(-1) !== "ctag") {
      if (!operandEnds()) {
        let j = i + 1, inClass = false;
        while (j < source.length && source[j] !== "\n" && (inClass || source[j] !== "/")) { if (source[j] === "\\") j++; else if (source[j] === "[") inClass = true; else if (source[j] === "]") inClass = false; j++; }
        j++; while (/[a-z]/.test(source[j] ?? "")) j++;
        push("/R/", line); out.at(-1)!.regex = source.slice(i + 1, j); i = j; continue;
      }
    }
    // A numeric literal is one token, including 1., .5, 1e-3, 0x1f and 10n, so a slash after it divides.
    const number = /^(?:0[xX][\da-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|(?:\d[\d_]*(?:\.[\d_]*)?|\.\d[\d_]*)(?:[eE][+-]?\d[\d_]*)?)n?/.exec(source.slice(i, i + 200));
    if (number && (/\d/.test(c) || c === ".")) { push(number[0], line); i += number[0].length; continue; }
    const word = /^[\p{ID_Continue}$\u200c\u200d]+/u.exec(source.slice(i, i + 200));
    if (word) { push(word[0], line); i += word[0].length; continue; }
    const punct = PUNCT.find(p => source.startsWith(p, i)) ?? c;
    if (punct === "?." && !/\d/.test(source[i + 2] ?? "")) {
      // What follows ?. after any whitespace or comment decides: [ or ( makes it vanish, anything else reads as "."
      const next = /^(?:\s|\/\*[\s\S]*?\*\/|\/\/[^\n]*\n)*([\s\S])/.exec(source.slice(i + 2))?.[1];
      if (next !== "[" && next !== "(") push(".", line);
      i += 2; continue;
    }
    // A ")" that closes an if/while/for/with condition is marked, so a regex literal right after it lexes as one.
    // A keyword opens a control condition only as a statement, not as a member name (x.if(...)).
    if (punct === "(") parens.push(CONTROL.has(out.at(-1)?.text ?? "") && out.at(-2)?.text !== ".");
    if (punct === ")" && parens.pop()) { push(")C", line); i++; continue; }
    push(punct, line); i += punct.length;
  }
  // An element still open at the end means the lexer misread something as JSX: say so, rather than hide what followed.
  if (stack.some(kind => kind === "tag" || kind === "ctag" || kind === "text")) push("JSX!", line);
  return out;
}

/** Tokens as one space-separated string, with each token's start offset, for matching token sequences by regex. */
export function joined(tokens: Token[]): { text: string; starts: number[] } {
  const starts: number[] = [];
  let text = "";
  for (const token of tokens) { if (text) text += " "; starts.push(text.length); text += token.text; }
  return { text, starts };
}
/** The token at a joined offset. */
export const tokenAt = (tokens: Token[], starts: number[], offset: number): Token => {
  let index = 0;
  while (index + 1 < starts.length && starts[index + 1]! <= offset) index++;
  return tokens[index]!;
};
/** Tokens printed back as source: no space before . , ; : ) ] or after . ( [ ... */
export function pretty(text: string): string {
  return text.replace(/ (?=(?!\.\.\.)[.,;:)\]])/g, "").replace(/(\.\.\.|[.([]) /g, "$1");
}
