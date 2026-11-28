// Scores PERSON A's real scanner on the controlled repository (tests/fixtures/scanner-repo).
//
//   node tests/fixtures/score-person-a.mjs
//
// Copies the fixture into a temporary git checkout, reads it with Person A's own
// repository reader (local-checkout mode), scans it with Person A's scanner, maps the
// result through the dashboard's adapter, and runs score-scanner.mjs. Local only.
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createJiti } from "jiti";

const here = fileURLToPath(new URL(".", import.meta.url));
const ROOT = fileURLToPath(new URL("../../src", import.meta.url)).split(String.fromCharCode(92)).join("/");
const backend = (f) => pathToFileURL(fileURLToPath(new URL(`../../person-a-backend/src/${f}`, import.meta.url))).href;
const { readRepo } = await import(backend("repository.mjs"));
const { scanRepository } = await import(backend("scanner.mjs"));
const { mapReference } = await createJiti(import.meta.url, { alias: { "@": ROOT } }).import(`${ROOT}/server/person-a/map.ts`);
const expected = (await import(pathToFileURL(join(here, "scanner-repo/expected.json")).href, { with: { type: "json" } })).default;

const dir = mkdtempSync(join(tmpdir(), "fj-scanner-"));
try {
  cpSync(join(here, "scanner-repo"), dir, { recursive: true });
  const git = (...a) => execFileSync("git", ["-C", dir, ...a], { stdio: "pipe" });
  git("init", "-q");
  git("add", "-A");
  git("-c", "user.name=fixture", "-c", "user.email=fixture@example.invalid", "commit", "-q", "-m", "fixture");

  const snapshot = await readRepo({ id: "fixture", path: dir, ref: "HEAD" });
  const keys = Object.keys(expected.flags);
  const analysis = scanRepository(snapshot, keys);
  const output = Object.fromEntries(
    keys.map((k) => [k, analysis.byKey.get(k).map((r, i) => mapReference({ ...r, evidence_id: `R${i + 1}`, patch_supported: Boolean(r.edit) }))]),
  );

  console.log(`Person A scanner on the controlled repository (revision ${snapshot.revision.slice(0, 12)})`);
  console.log(`  AST-scanned: ${snapshot.files.map((f) => f.path).join(", ")}`);
  console.log(`  text-only:   ${snapshot.textFiles.map((f) => f.path).join(", ") || "none"}`);
  console.log(`  ignored:     ${snapshot.ignored.join(", ") || "none"}`);
  console.log(`  gaps:        ${analysis.gaps.join(" | ") || "none"}`);
  for (const k of keys) console.log(`  ${k}: ${output[k].map((r) => `${r.path}:${r.line} ${r.kind}${r.context ? "/" + r.context : ""}`).join(", ") || "(none)"}`);

  const out = join(dir, "scanner-output.json");
  writeFileSync(out, JSON.stringify(output, null, 2));
  const res = spawnSync(process.execPath, [join(here, "score-scanner.mjs"), out], { stdio: "inherit" });
  process.exitCode = res.status ?? 1;
} finally {
  rmSync(dir, { recursive: true, force: true });
}
