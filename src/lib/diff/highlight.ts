/**
 * Tiny, dependency-free token colouring for diff lines ("syntax-like"):
 * comments, strings, numbers and keywords for JS/TS-family files. It works
 * per line, so multi-line comments/strings are only partially coloured,
 * which is fine for review purposes.
 */
export type TokenKind = "plain" | "keyword" | "string" | "comment" | "number";
export interface Token {
  kind: TokenKind;
  text: string;
}

const CODE_EXT = /\.(m|c)?(t|j)sx?$/i;

const TOKEN_RE =
  /(\/\/.*$|\/\*.*?\*\/)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|\b(import|from|export|default|const|let|var|function|return|if|else|await|async|new|type|interface|extends|implements|class|true|false|null|undefined|for|while|of|in|typeof|instanceof|throw|try|catch|finally|switch|case|break|continue)\b|\b(\d+(?:\.\d+)?)\b/g;

export function supportsHighlight(path: string): boolean {
  return CODE_EXT.test(path);
}

export function tokenize(line: string): Token[] {
  const tokens: Token[] = [];
  let last = 0;
  for (const m of line.matchAll(TOKEN_RE)) {
    const idx = m.index ?? 0;
    if (idx > last) tokens.push({ kind: "plain", text: line.slice(last, idx) });
    const kind: TokenKind = m[1] ? "comment" : m[2] ? "string" : m[3] ? "keyword" : "number";
    tokens.push({ kind, text: m[0] });
    last = idx + m[0].length;
  }
  if (last < line.length) tokens.push({ kind: "plain", text: line.slice(last) });
  return tokens;
}
