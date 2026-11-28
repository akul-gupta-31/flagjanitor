// Test runner: `node tests/run.mjs unit` or `node tests/run.mjs e2e`.
// Runs each suite in sequence, prints its summary line, exits 1 if any fail.
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const kind = process.argv[2];
const dirs = { unit: ["unit", /\.test\.mjs$/], e2e: ["e2e", /\.e2e\.mjs$/] };
if (!dirs[kind]) {
  console.error("Usage: node tests/run.mjs <unit|e2e>");
  process.exit(2);
}
const [sub, pattern] = dirs[kind];
const dir = fileURLToPath(new URL(`./${sub}/`, import.meta.url));
// The final journey runs first: it expects fresh demo data.
const files = readdirSync(dir).filter((f) => pattern.test(f)).sort((a, b) => (a.startsWith("final") ? -1 : b.startsWith("final") ? 1 : a.localeCompare(b)));

let failed = 0;
for (const file of files) {
  const res = spawnSync(process.execPath, [dir + file], { encoding: "utf8", cwd: fileURLToPath(new URL("..", import.meta.url)) });
  const out = `${res.stdout}\n${res.stderr}`;
  const summary = out.split("\n").filter((l) => /checks passed|passed\b|FAIL|Error/.test(l)).slice(-6).join("\n  ");
  const ok = res.status === 0 && !/^FAIL/m.test(out);
  if (!ok) failed++;
  console.log(`${ok ? "✔" : "✘"} ${file}\n  ${summary || "(no summary)"}`);
}
console.log(`\n${files.length - failed}/${files.length} ${kind} suites passed`);
process.exit(failed ? 1 : 0);
