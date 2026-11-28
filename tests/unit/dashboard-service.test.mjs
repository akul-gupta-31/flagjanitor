// Run with: npm run test:unit
// Dashboard server layer: review rules, PR safety, activity, and the GitHub write path.
// Backend: Person A's REAL service in-process (fixture). GitHub: an in-memory FAKE
// Git Data API (labelled; no network). Nothing here talks to real GitHub or Flagsmith.
import { createHash } from "node:crypto";
import { createJiti } from "jiti";
import { fileURLToPath, pathToFileURL } from "node:url";
const ROOT = fileURLToPath(new URL("../../src", import.meta.url)).split(String.fromCharCode(92)).join("/");
const jiti = createJiti(import.meta.url, { alias: { "@": ROOT } });
const { createService } = await jiti.import(`${ROOT}/server/service.ts`);
const { newStore } = await jiti.import(`${ROOT}/server/store.ts`);
const { serverConfig } = await jiti.import(`${ROOT}/server/config.ts`);
const { createPullRequest } = await jiti.import(`${ROOT}/server/github.ts`);
const { ServiceError } = await jiti.import(`${ROOT}/server/errors.ts`);
const { makeService } = await import(pathToFileURL(fileURLToPath(new URL("../../person-a-backend/src/service.mjs", import.meta.url))).href);
let pass = 0, fail = 0;
const ok = (c, m, x = "") => { if (c) pass++; else fail++; console.log(`${c ? "ok  " : "FAIL"} ${m} ${x}`); };
const code = async (fn) => { try { await fn(); return "ok"; } catch (e) { return e instanceof ServiceError ? `${e.status}:${e.code}` : `threw ${e?.message}`; } };

// Person A's real service behind the client interface (Problem errors → ServiceError, as the HTTP client does).
function inProcessClient(backend, overrides = {}) {
  const wrap = (fn) => async (...a) => { try { return await fn(...a); } catch (e) { if (e?.status) throw new ServiceError(e.status, e.code, e.message, e.details); throw e; } };
  return {
    connections: wrap(async () => backend.connections()),
    projects: wrap((m) => backend.projects(m)),
    environments: wrap((m) => backend.environments(m)),
    startScan: wrap((mode, repository) => backend.start({ mode, repository })),
    scan: wrap(async (id) => backend.scan(id)),
    findings: wrap(async (id) => backend.findings(id)),
    inspect: wrap((id, k) => backend.inspect(id, k)),
    propose: wrap((id, k) => backend.propose(id, k)),
    validate: wrap((id, p) => backend.validate(id, p)),
    events: wrap(async (id) => backend.events(id)),
    ...overrides,
  };
}

// ======================= fixture flow (real backend) =======================
const backend = makeService({});
let inspectCalls = 0;
const client = inProcessClient(backend, { inspect: async (id, k) => { inspectCalls++; return backend.inspect(id, k); } });
const svc = createService({ client, config: serverConfig({}), store: newStore() });

ok((await code(() => svc.latestScan())) === "404:not_found", "no scan yet → 404 (shown as 'no scans yet')");
const scan = await svc.startScan();
ok(scan.status === "completed" && (await svc.latestScan()).scanId === scan.scanId, "scan runs synchronously; becomes the latest scan");
const list = await svc.findings(scan.scanId);
const fid = (k) => list.findings.find((f) => f.flagKey === k).id;
await Promise.all([svc.finding(fid("checkout_v2")), svc.finding(fid("checkout_v2")), svc.finding(fid("checkout_v2"))]);
ok(inspectCalls === 1, "concurrent finding views share ONE backend inspection (one model call at most)", `calls=${inspectCalls}`);
ok((await code(() => svc.finding("bad-id"))) === "404:not_found", "malformed finding ID → 404");
ok((await code(() => svc.generateProposal(fid("invoice_v2")))) === "409:proposal_blocked", "blocked flag: backend's 409 passed through, nothing invented");

const p = await svc.generateProposal(fid("checkout_v2"));
ok(p.status === "pending_review" && p.includedFiles === null, "proposal starts pending");
ok((await svc.finding(fid("checkout_v2"))).latestProposalId === p.id, "finding links to its latest proposal");
ok((await code(() => svc.createPullRequest(p.id, { title: "t", body: "" }))) === "409:not_approved", "pending proposal cannot create a PR");
ok((await code(() => svc.decide(p.id, { decision: "approve", includedFiles: [] }))) === "422:no_approved_files", "approving zero files is rejected");
ok((await code(() => svc.decide(p.id, { decision: "approve", includedFiles: ["src/evil.ts"] }))) === "400:validation_error", "approving a file outside the proposal is rejected");
ok((await code(() => svc.decide(p.id, { decision: "maybe" }))) === "400:validation_error", "unknown decision rejected");
const rejected = await svc.decide(p.id, { decision: "reject", reason: "Not now" });
ok(rejected.status === "rejected" && (await code(() => svc.createPullRequest(p.id, { title: "t", body: "" }))) === "409:not_approved", "rejected proposal cannot create a PR");
ok((await code(() => svc.decide(p.id, { decision: "approve", includedFiles: ["src/checkout.ts"] }))) === "409:already_decided", "a decided proposal cannot be re-decided");
const again = await svc.generateProposal(fid("checkout_v2"));
ok(again.id === p.id && again.status === "pending_review", "asking again after a rejection starts a fresh review of the same bytes");
const approved = await svc.decide(p.id, { decision: "approve", includedFiles: ["src/checkout.ts", "src/checkout.ts"] });
ok(approved.status === "approved" && JSON.stringify(approved.includedFiles) === '["src/checkout.ts"]', "approval stores de-duplicated approved files");
const regenerated = await svc.generateProposal(fid("checkout_v2"));
ok(regenerated.status === "approved", "re-generating identical bytes keeps an existing approval");
ok((await code(() => svc.createPullRequest(p.id, { title: "", body: "" }))) === "400:validation_error", "PR without a title rejected");
ok((await code(() => svc.createPullRequest(p.id, { title: "x".repeat(257), body: "" }))) === "400:validation_error", "PR title over 256 rejected");
ok((await code(() => svc.createPullRequest(p.id, { title: "t", body: "b" }))) === "409:fixture_revision", "fixture proposal: PR refused, nothing sent to GitHub");
ok((await code(() => svc.revision())) === "501:revision_unsupported", "revisions: honest 501 (backend has no revision endpoint)");
const act = await svc.activity({ limit: 200 });
ok(act.events.some((e) => e.type === "proposal_approved" && /not signed in/.test(e.actor)), "activity: human approval recorded with an honest reviewer label");
ok(act.events.some((e) => e.type === "pr_creation_failed" && /offline fixture/.test(e.message)), "activity: refused PR attempt recorded");
ok(act.events.some((e) => e.type === "scan_completed" && e.actor === "FlagJanitor backend"), "activity: backend scan events merged");
ok(act.events.every((e, i) => i === 0 || Date.parse(act.events[i - 1].createdAt) >= Date.parse(e.createdAt)), "activity: newest first");
const page1 = await svc.activity({ limit: 3 });
const page2 = await svc.activity({ limit: 3, before: page1.nextCursor });
ok(page1.events.length === 3 && page2.events.length > 0 && !page2.events.some((e) => page1.events.some((x) => x.id === e.id)), "activity: cursor pagination without overlap");
ok((await code(() => svc.activity({ before: "nope" }))) === "400:validation_error", "activity: unknown cursor rejected");

// ======================= live PR path (fake backend data + fake GitHub) =======================
// Simulates a LIVE scan by taking the real fixture proposal and giving it a GitHub repository and a
// commit SHA. Labelled test double: it proves the dashboard's ordering and safety rules only.
const sha1 = (s) => createHash("sha1").update(s).digest("hex");
const blobSha = (s) => sha1(`blob ${Buffer.byteLength(s)}\0` + s);
function fakeGitHub({ baseContent, headMoved = false, headChanged = false, failPulls = null }) {
  const BASE = "a".repeat(40), HEAD = headMoved ? "b".repeat(40) : BASE;
  const state = { refs: new Map([["main", HEAD]]), blobs: new Map(), trees: new Map(), commits: new Map(), pulls: [], writes: [] };
  const baseBlob = blobSha(baseContent);
  state.trees.set("t-base", [{ path: "src/checkout.ts", mode: "100644", type: "blob", sha: baseBlob }, { path: "README.md", mode: "100644", type: "blob", sha: "c".repeat(40) }]);
  state.trees.set("t-head", [{ path: "src/checkout.ts", mode: "100644", type: "blob", sha: headChanged ? "d".repeat(40) : baseBlob }]);
  state.commits.set(BASE, { sha: BASE, tree: { sha: "t-base" } });
  state.commits.set("b".repeat(40), { sha: "b".repeat(40), tree: { sha: "t-head" } });
  const res = (status, body) => new Response(body === undefined ? "" : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const fetcher = async (url, init) => {
    const u = new URL(url); const path = u.pathname.replace("/repos/acme/shop", ""); const method = init.method; const body = init.body ? JSON.parse(init.body) : null;
    if (!init.headers.Authorization?.startsWith("Bearer ")) return res(401, { message: "no auth" });
    if (method !== "GET") state.writes.push(`${method} ${path}`);
    let m;
    if (method === "GET" && (m = path.match(/^\/git\/ref\/heads\/(.+)$/))) { const r = state.refs.get(decodeURIComponent(m[1])); return r ? res(200, { object: { sha: r } }) : res(404, {}); }
    if (method === "GET" && (m = path.match(/^\/git\/commits\/(\w+)$/))) { const c = state.commits.get(m[1]); return c ? res(200, c) : res(404, {}); }
    if (method === "GET" && (m = path.match(/^\/git\/trees\/([\w-]+)$/))) { const t = state.trees.get(m[1]); return t ? res(200, { truncated: false, tree: t }) : res(404, {}); }
    if (method === "POST" && path === "/git/blobs") { const s = blobSha(body.content); state.blobs.set(s, body.content); return res(201, { sha: s }); }
    if (method === "POST" && path === "/git/trees") { const s = `t-${state.trees.size}`; state.trees.set(s, body.tree); return res(201, { sha: s }); }
    if (method === "POST" && path === "/git/commits") { const s = sha1(JSON.stringify(body)); state.commits.set(s, { sha: s, tree: { sha: body.tree }, parents: body.parents, message: body.message }); return res(201, { sha: s }); }
    if (method === "POST" && path === "/git/refs") { const name = body.ref.replace("refs/heads/", ""); if (state.refs.has(name)) return res(422, {}); state.refs.set(name, body.sha); return res(201, {}); }
    if (method === "GET" && path === "/pulls") { const head = u.searchParams.get("head").split(":")[1]; return res(200, state.pulls.filter((p) => p.head === head)); }
    if (method === "POST" && path === "/pulls") { if (failPulls) return res(failPulls, {}); const pr = { number: 42 + state.pulls.length, html_url: `https://github.com/acme/shop/pull/${42 + state.pulls.length}`, state: "open", draft: false, merged_at: null, created_at: "2026-11-28T12:00:00Z", head: body.head, base: body.base, title: body.title }; state.pulls.push(pr); return res(201, pr); }
    return res(404, {});
  };
  return { fetcher, state, BASE };
}

const realProposal = await backend.propose(scan.scanId, "checkout_v2");
const baseContent = (await import("node:fs")).readFileSync(fileURLToPath(new URL("../../person-a-backend/fixtures/shop/src/checkout.ts", import.meta.url)), "utf8");
async function liveService({ gh, validateError = null, token = "ghs_test" }) {
  const BASE = gh.BASE;
  const liveScan = { ...backend.scan(scan.scanId), mode: "live", repository: { id: "shop", github: "acme/shop", ref: "main", revision: BASE, source_root: "src" } };
  const liveProposal = { ...realProposal, base_revision: BASE };
  let validations = 0;
  const c = inProcessClient(backend, {
    connections: async () => ({ ...backend.connections(), modes: ["demo", "live"], repositories: [{ id: "shop", github: "acme/shop", ref: "main", source_root: "src" }] }),
    startScan: async () => liveScan,
    scan: async () => liveScan,
    propose: async () => liveProposal,
    validate: async () => { validations++; if (validateError) throw validateError; return { valid: true, proposal_id: liveProposal.proposal_id, base_revision: BASE, mode: "live", requires_human_approval: true, checked_at: "2026-11-28T12:00:00Z" }; },
    events: async () => [],
  });
  const s = createService({ client: c, config: { ...serverConfig({}), githubWriteToken: token }, store: newStore(), createPr: (input) => createPullRequest({ ...input, fetcher: gh.fetcher }) });
  const sc = await s.startScan();
  const lp = await s.generateProposal(`${sc.scanId}~checkout_v2`);
  return { s, lp, validations: () => validations };
}

{
  const gh = fakeGitHub({ baseContent });
  const { s, lp, validations } = await liveService({ gh });
  await s.decide(lp.id, { decision: "approve", includedFiles: ["src/checkout.ts"] });
  const [a, b] = await Promise.all([s.createPullRequest(lp.id, { title: "chore: remove checkout_v2", body: "b" }), s.createPullRequest(lp.id, { title: "chore: remove checkout_v2", body: "b" })]);
  ok(a.number === 42 && b.number === 42 && gh.state.pulls.length === 1, "concurrent PR requests share one attempt → exactly one PR", `pulls=${gh.state.pulls.length}`);
  ok(validations() === 1, "backend revalidation runs before the GitHub write");
  const commit = [...gh.state.commits.values()].find((c) => c.message === "chore: remove checkout_v2");
  ok(commit?.parents?.[0] === gh.BASE, "single commit on base_revision (not on the moving branch head)");
  const written = gh.state.blobs.get(realProposal.changes[0].after_blob_sha);
  ok(written === realProposal.changes[0].content, "only the reviewed bytes were written (blob SHA matches after_blob_sha)");
  ok(gh.state.refs.get("main") === gh.BASE && [...gh.state.refs.keys()].some((r) => r.startsWith("flagjanitor/checkout_v2-")), "default branch untouched; work on a new flagjanitor/ branch");
  ok(!gh.state.writes.some((w) => /merge/i.test(w)), "nothing is merged");
  ok((await code(() => s.createPullRequest(lp.id, { title: "t", body: "" }))) === "409:already_exists", "second PR for the same proposal refused (already_exists)");
  const prop = await s.getProposal(lp.id);
  ok(prop.status === "pr_created" && prop.pullRequest.url === "https://github.com/acme/shop/pull/42" && JSON.stringify(prop.pullRequest.files) === '["src/checkout.ts"]', "PR recorded only after GitHub confirmed it, with exactly the approved files");
}
{
  const gh = fakeGitHub({ baseContent, headMoved: true, headChanged: true });
  const { s, lp } = await liveService({ gh });
  await s.decide(lp.id, { decision: "approve", includedFiles: ["src/checkout.ts"] });
  ok((await code(() => s.createPullRequest(lp.id, { title: "t", body: "" }))) === "409:stale_proposal" && gh.state.pulls.length === 0 && !gh.state.writes.length, "file changed on main since the scan → stale_proposal, nothing written");
  ok((await s.getProposal(lp.id)).pullRequest === null, "no PR state recorded after a failure");
}
{
  const gh = fakeGitHub({ baseContent, headMoved: true, headChanged: false });
  const { s, lp } = await liveService({ gh });
  await s.decide(lp.id, { decision: "approve", includedFiles: ["src/checkout.ts"] });
  ok((await s.createPullRequest(lp.id, { title: "t", body: "" })).number === 42, "main moved but the reviewed file is unchanged → PR allowed");
}
{
  const gh = fakeGitHub({ baseContent });
  const { s, lp } = await liveService({ gh, validateError: new ServiceError(409, "stale_proposal", "Code or Flagsmith evidence changed. Rescan and review the new diff.") });
  await s.decide(lp.id, { decision: "approve", includedFiles: ["src/checkout.ts"] });
  ok((await code(() => s.createPullRequest(lp.id, { title: "t", body: "" }))) === "409:stale_proposal" && gh.state.writes.length === 0, "backend says evidence changed → refused before any GitHub write");
}
{
  const gh = fakeGitHub({ baseContent });
  const { s, lp } = await liveService({ gh, token: null });
  await s.decide(lp.id, { decision: "approve", includedFiles: ["src/checkout.ts"] });
  ok((await code(() => s.createPullRequest(lp.id, { title: "t", body: "" }))) === "503:github_unconfigured", "no GitHub write token → 503 github_unconfigured");
}
{
  const gh = fakeGitHub({ baseContent, failPulls: 403 });
  const { s, lp } = await liveService({ gh });
  await s.decide(lp.id, { decision: "approve", includedFiles: ["src/checkout.ts"] });
  ok((await code(() => s.createPullRequest(lp.id, { title: "t", body: "" }))) === "403:github_forbidden", "GitHub 403 → github_forbidden");
  ok((await s.getProposal(lp.id)).status === "approved", "failed attempt leaves the proposal approved (retry possible)");
}
{
  // Retry after a crash between "branch created" and "PR created": the existing branch is reused.
  const gh = fakeGitHub({ baseContent });
  const input = { api: "https://api.github.test", token: "t", repo: "acme/shop", baseBranch: "main", baseRevision: gh.BASE, branch: "flagjanitor/x", title: "t", body: "b", files: [{ path: "src/checkout.ts", content: realProposal.changes[0].content, beforeBlobSha: realProposal.changes[0].before_blob_sha, afterBlobSha: realProposal.changes[0].after_blob_sha }], fetcher: gh.fetcher };
  const first = await createPullRequest(input);
  const second = await createPullRequest(input);
  ok(first.existing === false && second.existing === true && second.number === first.number && gh.state.pulls.length === 1, "github: retry finds the existing PR instead of opening another");
  const bad = await code(() => createPullRequest({ ...input, branch: "flagjanitor/y", files: [{ ...input.files[0], afterBlobSha: "f".repeat(40) }] }));
  ok(bad === "409:content_mismatch", "github: stored bytes differ from the review → content_mismatch, no commit");
  const wrongBase = await code(() => createPullRequest({ ...input, branch: "flagjanitor/z", files: [{ ...input.files[0], beforeBlobSha: "e".repeat(40) }] }));
  ok(wrongBase === "409:stale_proposal", "github: base file differs from the reviewed file → stale_proposal");
  ok((await code(() => createPullRequest({ ...input, token: "" , fetcher: async () => new Response("{}", { status: 401 }) }))) === "401:github_auth_expired", "github: 401 → github_auth_expired");
  ok((await code(() => createPullRequest({ ...input, fetcher: async () => new Response("{}", { status: 403, headers: { "x-ratelimit-remaining": "0" } }) }))) === "429:rate_limited", "github: 403 with exhausted rate limit → rate_limited");
}

console.log(`\n${pass}/${pass + fail} dashboard service checks passed`);
if (fail > 0) process.exitCode = 1;
