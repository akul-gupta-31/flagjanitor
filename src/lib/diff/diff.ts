/**
 * Diff model + parsers for the proposal review viewer. No dependencies.
 *
 * Two input formats, both from the API (see ProposedFileChange):
 *   - `diff`: a unified diff for one file (preferred)
 *   - `before` / `after`: full file contents, diffed here line by line
 * Nothing is ever synthesised: if neither is supplied, there is no diff.
 */
import type { ProposedFileChange } from "@/types";

export type DiffLineKind = "context" | "add" | "del";

export interface DiffLine {
  kind: DiffLineKind;
  oldNo: number | null;
  newNo: number | null;
  text: string;
  /** "\ No newline at end of file" followed this line. */
  noNewlineAtEnd?: boolean;
}

export interface DiffHunk {
  header: string;
  oldStart: number;
  newStart: number;
  /** Trailing text of the @@ line, often the enclosing function. */
  section: string;
  lines: DiffLine[];
}

export type FileDiff =
  | { kind: "ok"; source: "unified" | "before-after"; hunks: DiffHunk[]; additions: number; deletions: number }
  | { kind: "unparseable"; raw: string; reason: string }
  | { kind: "missing" };

const HUNK_RE = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@ ?(.*)$/;

function count(hunks: DiffHunk[]) {
  let additions = 0;
  let deletions = 0;
  for (const h of hunks) {
    for (const l of h.lines) {
      if (l.kind === "add") additions++;
      else if (l.kind === "del") deletions++;
    }
  }
  return { additions, deletions };
}

/** Parses a unified diff for a single file. File header lines (diff/index/---/+++) are skipped. */
export function parseUnifiedDiff(text: string): FileDiff {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  // A trailing newline produces one empty element that is not a diff line.
  if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();

  const hunks: DiffHunk[] = [];
  let current: DiffHunk | null = null;
  let oldNo = 0;
  let newNo = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const header = HUNK_RE.exec(line);
    if (header) {
      oldNo = Number(header[1]);
      newNo = Number(header[3]);
      // `header` is just the "@@ … @@" range; the trailing context goes in `section`.
      const range = line.slice(0, line.indexOf("@@", 2) + 2);
      current = { header: range, oldStart: oldNo, newStart: newNo, section: (header[5] ?? "").trim(), lines: [] };
      hunks.push(current);
      continue;
    }
    if (!current) {
      // Preamble before the first hunk.
      // git headers, plus the "Index:" and "=====" banner lines emitted by the jsdiff
      // library (createPatch / createTwoFilesPatch), which Person A's backend uses.
      if (/^(diff |index |Index: |--- |\+\+\+ |new file mode|deleted file mode|similarity |rename )/.test(line) || /^=+$/.test(line)) continue;
      return { kind: "unparseable", raw: text, reason: `Unexpected content before the first hunk (line ${i + 1}).` };
    }
    const marker = line[0];
    if (marker === "+") {
      current.lines.push({ kind: "add", oldNo: null, newNo: newNo++, text: line.slice(1) });
    } else if (marker === "-") {
      current.lines.push({ kind: "del", oldNo: oldNo++, newNo: null, text: line.slice(1) });
    } else if (marker === " " || line === "") {
      // An empty line is treated as blank context (some tools strip the space).
      current.lines.push({ kind: "context", oldNo: oldNo++, newNo: newNo++, text: line.slice(1) });
    } else if (marker === "\\") {
      const prev = current.lines[current.lines.length - 1];
      if (prev) prev.noNewlineAtEnd = true;
    } else {
      return { kind: "unparseable", raw: text, reason: `Unrecognised diff line ${i + 1}.` };
    }
  }

  if (hunks.length === 0) {
    return { kind: "unparseable", raw: text, reason: "The diff contains no hunks." };
  }
  return { kind: "ok", source: "unified", hunks, ...count(hunks) };
}

const MAX_LCS_CELLS = 4_000_000;

/**
 * Line diff of full before/after contents (LCS), grouped into hunks with
 * `context` unchanged lines around each change, like `diff -U3`.
 */
export function diffContents(before: string, after: string, context = 3): FileDiff {
  const a = before === "" ? [] : before.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n");
  const b = after === "" ? [] : after.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n");

  // Edit script as a flat list of lines.
  const script: DiffLine[] = [];
  if (a.length * b.length > MAX_LCS_CELLS) {
    // Too large for an exact LCS in the browser: show it as a full replacement.
    a.forEach((t, i) => script.push({ kind: "del", oldNo: i + 1, newNo: null, text: t }));
    b.forEach((t, i) => script.push({ kind: "add", oldNo: null, newNo: i + 1, text: t }));
  } else {
    const n = a.length;
    const m = b.length;
    const lcs: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && a[i] === b[j]) {
        script.push({ kind: "context", oldNo: i + 1, newNo: j + 1, text: a[i] });
        i++;
        j++;
      } else if (i < n && (j === m || lcs[i + 1][j] >= lcs[i][j + 1])) {
        // Prefer removals first within a change block, as git/GitHub do.
        script.push({ kind: "del", oldNo: i + 1, newNo: null, text: a[i] });
        i++;
      } else {
        script.push({ kind: "add", oldNo: null, newNo: j + 1, text: b[j] });
        j++;
      }
    }
  }

  // Keep changed lines plus `context` lines around them; split into hunks at gaps.
  const keep = script.map(() => false);
  script.forEach((l, idx) => {
    if (l.kind === "context") return;
    for (let k = Math.max(0, idx - context); k <= Math.min(script.length - 1, idx + context); k++) keep[k] = true;
  });

  const hunks: DiffHunk[] = [];
  let current: DiffHunk | null = null;
  script.forEach((l, idx) => {
    if (!keep[idx]) {
      current = null;
      return;
    }
    if (!current) {
      const oldStart = l.oldNo ?? (script.slice(0, idx).reverse().find((x) => x.oldNo !== null)?.oldNo ?? 0) + 1;
      const newStart = l.newNo ?? (script.slice(0, idx).reverse().find((x) => x.newNo !== null)?.newNo ?? 0) + 1;
      current = { header: "", oldStart, newStart, section: "", lines: [] };
      hunks.push(current);
    }
    current.lines.push(l);
  });
  for (const h of hunks) {
    const oldLen = h.lines.filter((l) => l.kind !== "add").length;
    const newLen = h.lines.filter((l) => l.kind !== "del").length;
    h.header = `@@ -${h.oldStart},${oldLen} +${h.newStart},${newLen} @@`;
  }
  return { kind: "ok", source: "before-after", hunks, ...count(hunks) };
}

/** Resolves a proposed file change into a renderable diff, preferring the unified diff. */
export function toFileDiff(change: Pick<ProposedFileChange, "diff" | "before" | "after">): FileDiff {
  if (change.diff && change.diff.trim()) return parseUnifiedDiff(change.diff);
  if (change.before !== undefined || change.after !== undefined) {
    return diffContents(change.before ?? "", change.after ?? "");
  }
  return { kind: "missing" };
}
