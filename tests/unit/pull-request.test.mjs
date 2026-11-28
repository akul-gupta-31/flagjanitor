// Run with: npm run test:unit
import { createJiti } from "jiti";
import { fileURLToPath } from "node:url";
const ROOT = fileURLToPath(new URL("../../src", import.meta.url)).split(String.fromCharCode(92)).join("/");
const jiti = createJiti(import.meta.url, { alias: { "@": ROOT } });
const { createMockClient } = await jiti.import(`${ROOT}/lib/api/mock-client.ts`);
const { ApiError } = await jiti.import(`${ROOT}/lib/api/errors.ts`);
const E = await jiti.import(`${ROOT}/lib/github/pr-errors.ts`);
const api = createMockClient();
let pass = 0, fail = 0;
const ok = (c, m, x = "") => { if (c) pass++; else fail++; console.log(`${c ? "ok  " : "FAIL"} ${m} ${x}`); };
const rejects = async (p, code, m) => { try { await p; ok(false, m, "(resolved)"); } catch (e) { ok(e.code === code, `${m} -> ${e.code}`, e.code === code ? "" : e.message); } };
const req = { title: "chore(flags): remove legacy_search_v1", body: "Body" };

// Pending proposal
const pending = await api.generateProposal("fnd_legacy_search_v1");
await rejects(api.createPullRequest(pending.id, req), "not_approved", "pending proposal cannot create PR (direct API call)");
// Rejected proposal
const holiday = await api.generateProposal("fnd_holiday_banner_2025");
await api.decideProposal(holiday.id, { decision: "reject", reason: "no" });
await rejects(api.createPullRequest(holiday.id, req), "not_approved", "rejected proposal cannot create PR");
// Revision-requested proposal
const promo = await api.generateProposal("fnd_promo_free_shipping_q3");
const rev = await api.requestRevision(promo.id, { note: "split it please" });
await rejects(api.createPullRequest(promo.id, req), "not_approved", "revision_requested proposal cannot create PR");
// Empty approval is impossible
await rejects(api.decideProposal(rev.id, { decision: "approve", includedFiles: [] }), "validation_error", "approval with no files is rejected");
await rejects(api.decideProposal(rev.id, { decision: "approve", includedFiles: ["not/in/proposal.ts"] }), "validation_error", "approval with only unknown paths is rejected");

// Approved with an excluded file
const excluded = "src/components/search/SearchBox.tsx";
const included = pending.files.map(f => f.path).filter(p => p !== excluded);
await api.decideProposal(pending.id, { decision: "approve", includedFiles: included });
await rejects(api.createPullRequest(pending.id, { title: "   ", body: "" }), "validation_error", "blank title rejected");
await rejects(api.createPullRequest(pending.id, { title: "x".repeat(257), body: "" }), "validation_error", "title over 256 chars rejected");
// Forged request trying to smuggle files in
const forged = { ...req, files: [excluded, "src/evil.ts"], includedFiles: [excluded] };
const pr = await api.createPullRequest(pending.id, forged);
ok(JSON.stringify([...pr.files].sort()) === JSON.stringify([...included].sort()), "PR files == approved includedFiles exactly", JSON.stringify(pr.files));
ok(!pr.files.includes(excluded) && !pr.files.includes("src/evil.ts"), "excluded/forged files never appear (request has no file list)");
ok(pr.title === req.title && pr.baseBranch === "main" && pr.repoFullName === "demo-org/storefront-web" && pr.branch.startsWith("flagjanitor/"), "PR details from backend", `${pr.repoFullName} ${pr.baseBranch} <- ${pr.branch}`);
ok(pr.additions === 3 && pr.deletions === 22, "line counts only for approved files (+3 −22)", `+${pr.additions} -${pr.deletions}`);
ok(pr.url.startsWith("https://github.example/"), "mock PR URL uses reserved .example domain (never real GitHub)");
const after = await api.getProposal(pending.id);
ok(after.status === "pr_created" && after.pullRequest.number === pr.number, "proposal -> pr_created with the PR attached");
// Duplicate
await rejects(api.createPullRequest(pending.id, req), "already_exists", "duplicate submission refused");
const acts = (await api.getActivity({ limit: 100 })).events;
ok(acts.filter(e => e.type === "pr_created").length === 1, "exactly one pr_created event (no duplicate PR)");
ok(acts.some(e => e.type === "pr_creation_started") && acts.some(e => e.type === "pr_existing_detected"), "started + existing-detected events recorded");
ok(!acts.some(e => e.type === "pr_creation_failed"), "no fabricated failure events");

// Error guidance
const d = (code, status, msg = "m") => E.describePrError(new ApiError(code, msg, status));
for (const [code, status, retry] of [["github_auth_expired", 401, true], ["github_forbidden", 403, false], ["repo_not_found", 404, false], ["invalid_base_branch", 422, false], ["rate_limited", 429, true], ["github_error", 502, true], ["not_approved", 409, false], ["no_approved_files", 422, false]]) {
  const info = d(code, status);
  ok(info.retryable === retry && info.title.length > 0 && info.hint.length > 0, `${code}: title/hint, retryable=${retry}`);
}
ok(d("already_exists", 409).checkExisting === true, "already_exists -> show existing PR");
ok(d("weird_code", 429).title === "GitHub rate limit reached" && d("weird_code", 401).title.includes("expired"), "unknown codes fall back on HTTP status");
ok(d("weird_code", 500).retryable === true, "generic fallback is retryable");
// Redaction
// Fake token-shaped strings, assembled at runtime so no token-like literal sits in the source.
const fakeGhp = ["ghp", "ABCDEFGHIJKLMNOPQRSTUVWX123"].join("_");
const fakePat = ["github", "pat", "11ABCDEFG0123456789", "abcdefghijklmnop"].join("_");
const leaked = `auth failed for ${fakeGhp} and ${fakePat} with Bearer eyJhbGciOiJIUzI1NiJ9.x.y token=supersecretvalue123`;
const red = E.redactSecrets(leaked);
ok(!/ghp_|github_pat_|eyJhbGci|supersecretvalue/.test(red) && (red.match(/\[redacted\]/g) || []).length === 4, "tokens redacted from error messages", red);
ok(d("github_auth_expired", 401, leaked).message === red, "describePrError always redacts");
ok(E.redactSecrets("Base branch 'main' does not exist.") === "Base branch 'main' does not exist.", "normal messages untouched");
console.log(`\n${pass}/${pass + fail} PR checks passed`);

if (typeof fail !== "undefined" && fail > 0) process.exitCode = 1;
