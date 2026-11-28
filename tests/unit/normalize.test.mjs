// Run with: npm run test:unit
// Live response shape checks (src/lib/api/normalize.ts) and HTTP status messages,
// plus the real HTTP client against a stubbed fetch (empty body, bad JSON, status codes, timeout).
import { createJiti } from "jiti";
import { fileURLToPath } from "node:url";
const ROOT = fileURLToPath(new URL("../../src", import.meta.url)).split(String.fromCharCode(92)).join("/");
const jiti = createJiti(import.meta.url, { alias: { "@": ROOT } });
const N = await jiti.import(`${ROOT}/lib/api/normalize.ts`);
const H = await jiti.import(`${ROOT}/lib/api/http-client.ts`);
let pass = 0, fail = 0;
const ok = (c, m, x = "") => { if (c) pass++; else fail++; console.log(`${c ? "ok  " : "FAIL"} ${m} ${x}`); };
const throwsCode = (fn, code) => { try { fn(); return false; } catch (e) { return e.code === code; } };

const base = { id: "f1", flagKey: "k", status: "potentially_stale", confidence: "high", cleanupRisk: "low", referenceCount: 3 };

// --- normalizeFinding
let f = N.normalizeFinding({ ...base, references: [{ path: "a.ts", line: 1, snippet: "x" }], signals: [], flagsmith: { enabled: false, lastEvaluatedAt: null, createdAt: null }, limitations: ["L"], rationale: "R", evidenceSummary: "E", latestProposalId: null });
ok(f.limitations.length === 1 && f.references.length === 1 && f.rationale === "R", "complete finding passes through unchanged");
f = N.normalizeFinding({ ...base });
ok(Array.isArray(f.references) && f.references.length === 0 && f.referenceCount === 3, "missing references → [] but reported count kept (not 'zero references')");
ok(f.limitations.some((l) => /did not return code reference details/.test(l)), "missing references stated as a limitation");
ok(f.limitations.some((l) => /evidence signals/.test(l)) && f.limitations.some((l) => /Flagsmith state was not included/.test(l)), "missing signals / Flagsmith stated as limitations");
ok(f.flagsmith.enabled === null && f.flagsmith.lastEvaluatedAt === null && f.flagsmith.createdAt === null, "missing Flagsmith state → unknown (null), not disabled");
ok(f.rationale === "No explanation was provided by the backend." && f.latestProposalId === null, "missing explanation stated plainly; latestProposalId null");
f = N.normalizeFinding({ ...base, flagsmith: { enabled: "yes", lastEvaluatedAt: 0 } });
ok(f.flagsmith.enabled === null && f.flagsmith.lastEvaluatedAt === null && f.flagsmith.createdAt === null, "malformed Flagsmith fields → unknown");
ok(throwsCode(() => N.normalizeFinding(null), "invalid_response"), "null finding rejected");
ok(throwsCode(() => N.normalizeFinding({ ...base, status: "safe_to_delete" }), "invalid_response"), "unknown classification (e.g. 'safe_to_delete') rejected");
ok(throwsCode(() => N.normalizeFinding({ ...base, referenceCount: undefined }), "invalid_response"), "missing reference count rejected (never defaulted to 0)");
ok(throwsCode(() => N.normalizeFinding({ ...base, confidence: 0.93 }), "invalid_response"), "numeric confidence rejected (bands only)");

// --- normalizeFindings / normalizeActivity
const list = { scan: { scanId: "s1" }, summary: { totalFlags: 1 }, findings: [base] };
ok(N.normalizeFindings(list).findings.length === 1, "valid findings list accepted");
ok(N.normalizeFindings({ ...list, findings: [] }).findings.length === 0, "empty findings list is valid");
ok(throwsCode(() => N.normalizeFindings({ ...list, findings: undefined }), "invalid_response"), "missing findings array rejected");
ok(throwsCode(() => N.normalizeFindings({ ...list, scan: null }), "invalid_response"), "missing scan rejected");
ok(throwsCode(() => N.normalizeFindings({ ...list, findings: [{ id: "x" }] }), "invalid_response"), "incomplete finding row rejected");
ok(N.normalizeActivity({ events: [] }).nextCursor === null, "activity: missing cursor → null");
ok(throwsCode(() => N.normalizeActivity({}), "invalid_response"), "activity without events rejected");

// --- status messages
ok(/not signed in or the session expired/.test(H.statusMessage(401)) && /permissions/.test(H.statusMessage(403)) && /Wait a minute/.test(H.statusMessage(429)) && /internal error \(HTTP 502\)/.test(H.statusMessage(502)), "bare HTTP errors get specific guidance");

// --- real HTTP client against a stubbed fetch
const realFetch = globalThis.fetch;
const respond = (status, body) => async () => new Response(body, { status });
const client = H.createHttpClient("http://backend.test/api");
const code = async (fn) => { try { await fn(); return "ok"; } catch (e) { return `${e.code}:${e.status}`; } };
globalThis.fetch = respond(200, "");
ok((await code(() => client.getConnections())) === "invalid_response:200", "empty 200 body → invalid_response (not treated as data)");
globalThis.fetch = respond(200, "<html>proxy error</html>");
ok((await code(() => client.getConnections())) === "invalid_response:200", "non-JSON 200 → invalid_response");
globalThis.fetch = respond(429, "");
ok((await code(() => client.getFinding("f1"))) === "http_error:429", "429 without body → http_error 429");
globalThis.fetch = respond(401, JSON.stringify({ error: { code: "github_auth_expired", message: "GitHub token expired." } }));
ok((await code(() => client.getConnections())) === "github_auth_expired:401", "backend error body code + message preserved");
globalThis.fetch = respond(200, JSON.stringify({ ...base }));
const partial = await client.getFinding("f1");
ok(partial.references.length === 0 && partial.limitations.length === 3, "incomplete finding from client → normalised with stated gaps");
globalThis.fetch = respond(404, "");
ok((await client.getLatestScan()) === null, "latest scan 404 → null (no scans yet)");
globalThis.fetch = async () => { throw new TypeError("Failed to fetch"); };
ok((await code(() => client.getConnections())) === "network_error:0", "network failure → network_error");
globalThis.fetch = async () => { throw new DOMException("t", "TimeoutError"); };
ok((await code(() => client.getConnections())) === "timeout:0", "timeout → timeout error (no infinite loading)");
let sent = null;
globalThis.fetch = async (url, init) => { sent = { url, init }; return new Response(JSON.stringify({ url: "https://github.com/o/r/pull/1", number: 1, status: "open", branch: "b", createdAt: "2026-01-01T00:00:00Z" }), { status: 200 }); };
await client.createPullRequest("p1", { title: "t", body: "b" });
ok(JSON.stringify(JSON.parse(sent.init.body)) === JSON.stringify({ title: "t", body: "b" }) && !("Authorization" in (sent.init.headers ?? {})), "PR request carries only {title, body}; no Authorization header from the browser");
ok(sent.init.credentials === "include" && sent.init.signal instanceof AbortSignal, "requests use session cookies only and have a timeout signal");
globalThis.fetch = realFetch;

console.log(`\n${pass}/${pass + fail} normalize/http checks passed`);
if (fail > 0) process.exitCode = 1;
