// Run with: npm run test:unit
import { createJiti } from "jiti";
import { fileURLToPath } from "node:url";
const ROOT = fileURLToPath(new URL("../../src", import.meta.url)).split(String.fromCharCode(92)).join("/");
const jiti = createJiti(import.meta.url, { alias: { "@": ROOT } });
const D = await jiti.import(`${ROOT}/lib/diff/diff.ts`);
const H = await jiti.import(`${ROOT}/lib/diff/highlight.ts`);
const { mockProposalTemplates } = await jiti.import(`${ROOT}/lib/mock-data/proposals.ts`);
let pass = 0, fail = 0;
const ok = (c, m, x = "") => { if (c) pass++; else fail++; console.log(`${c ? "ok  " : "FAIL"} ${m} ${x}`); };

// Every mock proposal file parses (unified diff or before/after).
for (const [id, t] of Object.entries(mockProposalTemplates)) {
  for (const f of t.files) {
    const d = D.toFileDiff(f);
    ok(d.kind === "ok" && d.additions + d.deletions > 0, `${id} ${f.path} parses`, d.kind === "ok" ? `+${d.additions} -${d.deletions} (${d.source})` : JSON.stringify(d));
    if (f.changeType === "deleted" && d.kind === "ok") ok(d.additions === 0 && d.hunks.every(h => h.lines.every(l => l.kind === "del")), `${f.path}: deleted file is all removals`);
  }
}

// Line numbering.
const u = D.parseUnifiedDiff(["diff --git a/x.ts b/x.ts", "--- a/x.ts", "+++ b/x.ts", "@@ -10,4 +10,4 @@ function f() {", " a", "-b", "+B", " c", "", "@@ -40,2 +40,3 @@", " y", "+z", " w", "\\ No newline at end of file", ""].join("\n"));
ok(u.kind === "ok" && u.hunks.length === 2, "two hunks parsed, header lines skipped");
const h1 = u.hunks[0].lines;
ok(h1[0].oldNo === 10 && h1[0].newNo === 10 && h1[1].kind === "del" && h1[1].oldNo === 11 && h1[2].kind === "add" && h1[2].newNo === 11 && h1[3].oldNo === 12 && h1[3].newNo === 12, "old/new line numbers advance correctly");
ok(h1.length === 5 && h1[4].kind === "context" && h1[4].text === "", "bare empty line = blank context");
ok(u.hunks[0].section === "function f() {", "hunk section text kept");
ok(u.hunks[1].lines[2].noNewlineAtEnd === true, "'No newline at end of file' attached to previous line");
ok(u.additions === 2 && u.deletions === 1, "add/del counts");
ok(u.hunks[1].lines[1].newNo === 41 && u.hunks[1].lines[2].oldNo === 41, "second hunk numbering");

// Malformed inputs are reported, never guessed.
ok(D.parseUnifiedDiff("hello world\nnot a diff").kind === "unparseable", "garbage -> unparseable");
ok(D.parseUnifiedDiff("--- a\n+++ b\n").kind === "unparseable", "headers without hunks -> unparseable");
ok(D.parseUnifiedDiff("@@ -1 +1 @@\n a\n?weird").kind === "unparseable", "bad marker -> unparseable");
ok(D.toFileDiff({}).kind === "missing", "no diff, no contents -> missing (nothing fabricated)");
ok(D.toFileDiff({ diff: "   " }).kind === "missing", "blank diff -> missing");

// Before/after contents.
const before = Array.from({ length: 20 }, (_, i) => `line ${i + 1}`).join("\n");
const after = before.replace("line 5", "line FIVE").replace("line 18\n", "");
const b = D.diffContents(before, after);
ok(b.kind === "ok" && b.source === "before-after" && b.additions === 1 && b.deletions === 2, "before/after: +1 -2", b.kind === "ok" ? `+${b.additions} -${b.deletions}` : "");
ok(b.kind === "ok" && b.hunks.length === 2, "changes far apart -> 2 hunks", b.kind === "ok" ? b.hunks.map(h => h.header).join(" | ") : "");
ok(b.kind === "ok" && b.hunks[0].header === "@@ -2,7 +2,7 @@", "hunk header computed", b.kind === "ok" ? b.hunks[0].header : "");
ok(b.kind === "ok" && b.hunks[0].lines.filter(l => l.kind === "context").length === 6, "3 lines of context each side");
const created = D.diffContents("", "a\nb\n");
ok(created.kind === "ok" && created.additions === 2 && created.deletions === 0, "new file: all additions");
const removed = D.diffContents("a\nb", "");
ok(removed.kind === "ok" && removed.deletions === 2 && removed.additions === 0, "deleted file: all removals");
ok(D.diffContents("same\n", "same\n").kind === "ok" && D.diffContents("same", "same").hunks.length === 0, "identical contents -> no hunks");
ok(D.toFileDiff({ diff: "@@ -1 +1 @@\n-a\n+b", before: "x", after: "y" }).source === "unified", "unified diff preferred over contents");

// Highlighter.
const toks = H.tokenize(`const x = flags.isEnabled("holiday_banner_2025"); // gone 42`);
ok(toks.map(t => t.text).join("") === `const x = flags.isEnabled("holiday_banner_2025"); // gone 42`, "tokens reassemble the exact line");
ok(toks[0].kind === "keyword" && toks.some(t => t.kind === "string" && t.text === `"holiday_banner_2025"`) && toks.at(-1).kind === "comment", "keyword / string / comment detected");
ok(H.supportsHighlight("a/b.tsx") && H.supportsHighlight("x.mjs") && !H.supportsHighlight("README.md"), "highlight only for JS/TS family");
console.log(`\n${pass}/${pass + fail} diff checks passed`);
// Ordering + header/section split (added after visual review).
const ord = D.diffContents("a\nold\nc", "a\nnew\nc");
ok(ord.kind === "ok" && ord.hunks[0].lines.map(l => l.kind).join(",") === "context,del,add,context", "removals listed before additions in a change block");
const sec = D.parseUnifiedDiff("@@ -10,2 +10,2 @@ function GET() {\n-a\n+b\n");
ok(sec.kind === "ok" && sec.hunks[0].header === "@@ -10,2 +10,2 @@" && sec.hunks[0].section === "function GET() {", "header holds only the range; section separate");
console.log(`${pass}/${pass + fail} diff checks passed (with additions)`);

if (typeof fail !== "undefined" && fail > 0) process.exitCode = 1;
