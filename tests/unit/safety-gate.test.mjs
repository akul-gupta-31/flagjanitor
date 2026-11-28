// Run with: npm run test:unit
// Safety Gate decisions on DEMO data and on REAL backend output (Person A's service in-process).
import { createJiti } from "jiti";
import { fileURLToPath, pathToFileURL } from "node:url";
const ROOT = fileURLToPath(new URL("../../src", import.meta.url)).split(String.fromCharCode(92)).join("/");
const jiti = createJiti(import.meta.url, { alias: { "@": ROOT } });
const SG = await jiti.import(`${ROOT}/lib/intelligence/safety-gate.ts`);
const R = await jiti.import(`${ROOT}/lib/intelligence/risk.ts`);
const E = await jiti.import(`${ROOT}/lib/intelligence/evidence.ts`);
const M = await jiti.import(`${ROOT}/server/person-a/map.ts`);
const { mockFindingDetails } = await jiti.import(`${ROOT}/lib/mock-data/findings.ts`);
const { makeService } = await import(pathToFileURL(fileURLToPath(new URL("../../person-a-backend/src/service.mjs", import.meta.url))).href);
let pass = 0, fail = 0;
const ok = (c, m, x = "") => { if (c) pass++; else fail++; console.log(`${c ? "ok  " : "FAIL"} ${m} ${x}`); };
const now = Date.now();
// Same rule as the cleanup panel (src/components/findings/cleanup-panel.tsx).
const panelOffers = (f) => f.proposalAvailable ?? f.status === "potentially_stale";

// ---------------- demo data
const demo = mockFindingDetails(now);
const demoPicks = SG.pickGateScenarios(demo);
ok(demoPicks.candidate.flagKey === "legacy_search_v1" && demoPicks.withheld.flagKey === "maintenance_mode" && demoPicks.inconclusive.flagKey === "experiment_pricing_ab", "demo: legacy_search_v1 / maintenance_mode / experiment_pricing_ab", JSON.stringify(Object.values(demoPicks).map((p) => p.flagKey)));
const d = (k) => SG.summarizeGate(demo.find((f) => f.flagKey === k), now);
ok(d("legacy_search_v1").decision === "candidate" && d("legacy_search_v1").reason.source === "risk preview", "demo candidate: proceeds to review, warning from the risk preview");
ok(d("maintenance_mode").decision === "withheld" && d("maintenance_mode").reason.source === "scanner signal" && /request middleware/.test(d("maintenance_mode").reason.text), "demo withheld: reason quoted from its real active signal", d("maintenance_mode").reason.text);
ok(d("experiment_pricing_ab").decision === "inconclusive" && /runtime-built key|Dynamic/i.test(d("experiment_pricing_ab").reason.text), "demo inconclusive: reason is the missing/unresolvable evidence", d("experiment_pricing_ab").reason.text);
ok(d("beta_reviews_api").decision === "inconclusive" && d("beta_reviews_api").risk === "unknown", "demo zero references: inconclusive, risk Unknown (not Low)");

// ---------------- real backend output (fixture)
const backend = makeService({});
const scan = await backend.start({ mode: "demo", repository: "demo" });
const summaries = backend.findings(scan.scan_id).map((f) => M.mapFindingSummary(scan.scan_id, f));
const details = await Promise.all(summaries.map(async (s) => { const { finding, brief } = await backend.inspect(scan.scan_id, s.flagKey); return M.mapFindingDetail(scan, finding, brief, null); }));
const livePicks = SG.pickGateScenarios(summaries);
ok(livePicks.candidate.flagKey === "checkout_v2" && livePicks.withheld.flagKey === "invoice_v2" && livePicks.inconclusive.flagKey === "offer_student", "backend: checkout_v2 / invoice_v2 / offer_student", JSON.stringify(Object.values(livePicks).map((p) => p.flagKey)));
const b = (k) => SG.summarizeGate(details.find((f) => f.flagKey === k), now);
const inv = b("invoice_v2");
ok(inv.decision === "withheld" && inv.reason.source === "backend blocker" && inv.reason.text === "The Legacy billing segment has its own rule in Production.", "backend withheld: the exact backend blocker");
ok(inv.reason.citations.map((c) => c.id).join() === "E2,W1" && inv.reason.citations.every((c) => !/not returned/.test(c.text)), "backend withheld: cited evidence resolved from the backend's records");
const off = b("offer_student");
ok(off.decision === "inconclusive" && off.reason.source === "backend blocker" && /possible lookup/.test(off.reason.text), "backend inconclusive: the substantive blocker (not 'no retirement signal')", off.reason.text);
ok(b("checkout_v2").decision === "candidate", "backend candidate: proposal_available");
const offEv = E.analyzeEvidence(details.find((f) => f.flagKey === "offer_student"), now);
ok(!offEv.supporting.some((i) => /No references/.test(i.label)) && offEv.missing.some((i) => /possible reference/.test(i.label)), "possible reference is missing evidence, never \"no references\"");
ok(b("winter_banner").decision === "inconclusive" && b("express_shipping").decision === "withheld", "backend: other flags land in the right category");

// ---------------- consistency with the finding pages
for (const [name, list] of [["demo", demo], ["backend", details]]) {
  ok(list.every((f) => (SG.gateDecision(f) === "candidate") === panelOffers(f)), `${name}: gate decision = cleanup panel's offer rule for every flag`);
  ok(list.every((f) => SG.summarizeGate(f, now).risk === R.assessRisk(f).overall), `${name}: gate risk = Risk preview overall for every flag`);
  ok(list.every((f) => { const g = SG.summarizeGate(f, now), e = E.analyzeEvidence(f, now); return g.counts.supporting === e.supporting.length && g.counts.contradicting === e.contradicting.length && g.counts.missing === e.missing.length; }), `${name}: gate evidence counts = Evidence tab`);
  ok(list.every((f) => SG.gateDecision(f) !== "candidate" || f.status === "potentially_stale"), `${name}: only potentially stale flags can be candidates`);
  ok(list.every((f) => !/safe to (delete|remove)/i.test(JSON.stringify(SG.summarizeGate(f, now)))), `${name}: no "safe to delete" language`);
}
ok(JSON.stringify(SG.pickGateScenarios([])) === JSON.stringify({ candidate: null, withheld: null, inconclusive: null }), "no findings: no scenarios invented");

console.log(`\n${pass}/${pass + fail} safety gate checks passed`);
if (fail > 0) process.exitCode = 1;
