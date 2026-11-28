// Scores scanner output against tests/fixtures/scanner-repo/expected.json.
//
// Usage: node tests/fixtures/score-scanner.mjs <scanner-output.json>
//
// <scanner-output.json> maps flag keys to the `references` array the backend
// returns in FindingDetail (path, line, snippet, kind?, symbol?, context?),
// e.g. { "legacy_search_v1": [ { "path": "src/lib/search.ts", "line": 5, ... } ] }.
// The scanner itself is Person A's; nothing here scans code.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const file = process.argv[2];
if (!file) { console.error("Usage: node tests/fixtures/score-scanner.mjs <scanner-output.json>"); process.exit(2); }
const expected = JSON.parse(readFileSync(fileURLToPath(new URL("./scanner-repo/expected.json", import.meta.url)), "utf8"));
const actual = JSON.parse(readFileSync(file, "utf8"));
const norm = (p) => p.replace(/\\/g, "/").replace(/^\.\//, "");
const key = (r) => `${norm(r.path)}:${r.line}`;
let problems = 0;

for (const [flag, exp] of Object.entries(expected.flags)) {
  const refs = (actual[flag] ?? []).map((r) => ({ ...r, k: key(r) }));
  const allowed = new Set([...exp.required, ...exp.optional].map(key));
  const missed = exp.required.filter((r) => !refs.some((a) => a.k === key(r)));
  const forbidden = exp.forbidden.filter((r) => refs.some((a) => a.k === key(r)));
  const unexpected = refs.filter((a) => !allowed.has(a.k) && !exp.forbidden.some((f) => key(f) === a.k));
  const symbolMismatch = exp.required.filter((r) => r.symbol && refs.some((a) => a.k === key(r) && a.symbol !== undefined && a.symbol !== r.symbol));
  const contextMismatch = exp.required.filter((r) => r.context && refs.some((a) => a.k === key(r) && a.context !== undefined && a.context !== r.context));
  console.log(`\n${flag}: ${exp.required.length - missed.length}/${exp.required.length} required found, ${refs.length} reported`);
  missed.forEach((r) => console.log(`  MISSED      ${key(r)} (${r.context ?? r.kind})`));
  forbidden.forEach((r) => console.log(`  FALSE POS   ${key(r)}: ${r.why}`));
  unexpected.forEach((a) => console.log(`  UNEXPECTED  ${a.k} "${(a.snippet ?? "").trim()}"`));
  symbolMismatch.forEach((r) => console.log(`  SYMBOL      ${key(r)} expected ${r.symbol}`));
  contextMismatch.forEach((r) => console.log(`  CONTEXT     ${key(r)} expected ${r.context}`));
  if (!refs.some((a) => a.symbol !== undefined)) console.log("  note: no `symbol` reported (contract question 26): function-level map unavailable");
  problems += missed.length + forbidden.length + unexpected.length + symbolMismatch.length + contextMismatch.length;
}
for (const d of expected.dynamic) {
  const attributed = Object.entries(actual).filter(([, refs]) => refs.some((r) => key(r) === key(d) && r.kind !== "dynamic")).map(([f]) => f);
  if (attributed.length) { problems++; console.log(`\nFALSE POS   ${key(d)} runtime-built key attributed to ${attributed.join(", ")} without kind "dynamic"`); }
}
console.log("\nNot scored: config/flags.yaml and docs/notes.md are optional. A scanner that skips them should say those files were not inspected.");
console.log(`${problems === 0 ? "PASS" : "FAIL"}: ${problems} problem(s)`);
process.exitCode = problems ? 1 : 0;
