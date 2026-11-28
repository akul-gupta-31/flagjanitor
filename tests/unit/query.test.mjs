// Run with: npm run test:unit
import { createJiti } from "jiti";
import { fileURLToPath } from "node:url";
const ROOT = fileURLToPath(new URL("../../src", import.meta.url)).split(String.fromCharCode(92)).join("/");
const jiti = createJiti(import.meta.url, { alias: { "@": ROOT } });
const Q = await jiti.import(`${ROOT}/lib/findings/query.ts`);
const { createMockClient } = await jiti.import(`${ROOT}/lib/api/mock-client.ts`);
const api = createMockClient();
const latest = await api.getLatestScan();
const { findings } = await api.getFindings(latest.scanId);

let pass = 0, fail = 0;
const ok = (c, m, extra = "") => { if (c) pass++; else fail++; console.log(`${c ? "ok  " : "FAIL"} ${m} ${extra}`); };
const p = (s) => Q.parseFindingsQuery(new URLSearchParams(s));
const keys = (q) => Q.applyFindingsQuery(findings, q).map((f) => f.flagKey);

ok(findings.length === 10, "10 findings from mock API");
ok(JSON.stringify(p("")) === JSON.stringify(Q.DEFAULT_QUERY), "empty params -> default query");
const junk = p("status=safe_to_delete&risk=extreme&sort=evil&q=" + "x".repeat(500));
ok(junk.status === null && junk.risk === null && junk.sort === "priority" && junk.q.length === 200, "invalid values ignored, q capped");
ok(keys(p("status=potentially_stale")).length === 4, "status filter: 4 stale");
ok(keys(p("status=inconclusive")).join() === "experiment_pricing_ab,beta_reviews_api", "status inconclusive in priority order");
ok(JSON.stringify(keys(p("risk=high"))) === JSON.stringify(["legacy_search_v1", "dark_mode", "maintenance_mode", "new_checkout_flow"]), "risk=high, stale first then active alphabetical", JSON.stringify(keys(p("risk=high"))));
ok(JSON.stringify(keys(p("status=potentially_stale&risk=low"))) === JSON.stringify(["holiday_banner_2025", "promo_free_shipping_q3"]), "status + risk combine (AND)");
ok(JSON.stringify(keys(p("q=SEARCH"))) === JSON.stringify(["legacy_search_v1"]), "search is case-insensitive");
ok(keys(p("q=flow&status=likely_active")).join() === "new_checkout_flow", "search + status combine");
ok(keys(p("q=zzz")).length === 0, "no-match search -> empty");
const refsDesc = Q.applyFindingsQuery(findings, p("sort=references-desc")).map((f) => f.referenceCount);
ok(refsDesc.every((v, i) => i === 0 || refsDesc[i - 1] >= v) && refsDesc[0] === 22, "sort references desc", JSON.stringify(refsDesc));
const refsAsc = Q.applyFindingsQuery(findings, p("sort=references-asc")).map((f) => f.referenceCount);
ok(refsAsc.every((v, i) => i === 0 || refsAsc[i - 1] <= v) && refsAsc[0] === 0, "sort references asc", JSON.stringify(refsAsc));
const rank = { high: 0, medium: 1, low: 2 };
const confDesc = Q.applyFindingsQuery(findings, p("sort=confidence-desc")).map((f) => rank[f.confidence]);
ok(confDesc.every((v, i) => i === 0 || confDesc[i - 1] <= v), "sort confidence high->low", JSON.stringify(confDesc));
const confAsc = Q.applyFindingsQuery(findings, p("sort=confidence-asc")).map((f) => rank[f.confidence]);
ok(confAsc.every((v, i) => i === 0 || confAsc[i - 1] >= v), "sort confidence low->high", JSON.stringify(confAsc));
ok(Q.applyFindingsQuery(findings, Q.DEFAULT_QUERY).length === findings.length && findings.length === 10, "apply does not mutate input");
const q = p("q=flow&status=likely_active&risk=high&sort=references-desc");
ok(JSON.stringify(p(Q.serializeFindingsQuery(q))) === JSON.stringify(q), "serialize/parse round-trip");
ok(Q.findingsListHref(Q.DEFAULT_QUERY) === "/findings", "default href has no query string");
// Back-link safety: hostile 'back' values can only ever produce a /findings URL.
for (const evil of ["javascript:alert(1)", "//evil.example/x", "q=a&status=javascript:x", "https://evil.example"]) {
  const href = Q.findingsListHref(p(evil));
  ok(href.startsWith("/findings") && !href.includes("javascript") && !href.includes("//"), `hostile back value sanitised: ${evil}`, href);
}
console.log(`\n${pass}/${pass + fail} query checks passed`);

if (typeof fail !== "undefined" && fail > 0) process.exitCode = 1;
