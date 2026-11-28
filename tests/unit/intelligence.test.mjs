// Run with: npm run test:unit
// Dependency Detective graph, Evidence Intelligence, Risk Preview, Impact Report, Lifecycle.
import { createJiti } from "jiti";
import { fileURLToPath } from "node:url";
const ROOT = fileURLToPath(new URL("../../src", import.meta.url)).split(String.fromCharCode(92)).join("/");
const jiti = createJiti(import.meta.url, { alias: { "@": ROOT } });
const G = await jiti.import(`${ROOT}/lib/intelligence/graph.ts`);
const E = await jiti.import(`${ROOT}/lib/intelligence/evidence.ts`);
const R = await jiti.import(`${ROOT}/lib/intelligence/risk.ts`);
const I = await jiti.import(`${ROOT}/lib/intelligence/impact.ts`);
const L = await jiti.import(`${ROOT}/lib/intelligence/lifecycle.ts`);
const { mockFindingDetails } = await jiti.import(`${ROOT}/lib/mock-data/findings.ts`);
const { createMockClient } = await jiti.import(`${ROOT}/lib/api/mock-client.ts`);
let pass = 0, fail = 0;
const ok = (c, m, x = "") => { if (c) pass++; else fail++; console.log(`${c ? "ok  " : "FAIL"} ${m} ${x}`); };
const NOW = Date.parse("2026-11-28T12:00:00Z");
const F = Object.fromEntries(mockFindingDetails(NOW).map((f) => [f.flagKey, f]));
const base = (over = {}) => ({ ...F.holiday_banner_2025, ...over, flagsmith: { ...F.holiday_banner_2025.flagsmith, ...(over.flagsmith ?? {}) } });

// ---------------- Graph ----------------
let g = G.buildReferenceGraph(F.legacy_search_v1);
const kinds = (k) => g.nodes.filter((n) => n.kind === k);
ok(kinds("flag").length === 1 && kinds("file").length === 4, "legacy: 1 flag + 4 file nodes");
ok(g.meta.hasSymbols && kinds("symbol").map((n) => n.label).includes("GET") && kinds("symbol").some((n) => n.label === "(module scope)"), "symbols used as leaves, module scope labelled", kinds("symbol").map((n) => n.label).join(","));
ok(g.edges.every((e) => g.nodes.some((n) => n.id === e.from) && g.nodes.some((n) => n.id === e.to)), "every edge connects existing nodes");
ok(g.edges.filter((e) => e.from === "flag").length === 4, "only direct edges flag→file (no invented indirect edges)");
const routeSym = g.nodes.find((n) => n.id === "sym:src/app/api/search/route.ts#GET");
ok(routeSym && routeSym.refs.length === 2 && g.edges.find((e) => e.to === routeSym.id).context === "condition", "refs grouped per function, strongest context on edge");
g = G.buildReferenceGraph(F.promo_free_shipping_q3);
ok(g.meta.testFiles === 1 && g.nodes.find((n) => n.path === "src/lib/pricing/shipping.test.ts" && n.kind === "file").isTest, "test file detected");
ok(g.nodes.filter((n) => n.kind === "file").pop().isTest, "test files ordered after source files");
// No symbol info -> reference leaves
const noSym = { flagKey: "x", referenceCount: 3, references: [{ path: "a.ts", line: 1, snippet: "f()" }, { path: "a.ts", line: null, snippet: "g()" }, { path: "b.ts", line: 7, snippet: "h()" }] };
g = G.buildReferenceGraph(noSym);
ok(!g.meta.hasSymbols && g.nodes.filter((n) => n.kind === "reference").length === 3, "no symbol info -> per-line reference nodes");
ok(g.meta.missingLines === 1 && g.nodes.some((n) => n.label === "line unknown"), "missing line numbers handled + counted");
// Duplicates
g = G.buildReferenceGraph({ flagKey: "x", referenceCount: 3, references: [noSym.references[0], noSym.references[0], noSym.references[2]] });
ok(g.meta.duplicatesRemoved === 1 && g.meta.references === 2, "duplicate references removed and counted");
// Zero + incomplete
g = G.buildReferenceGraph(F.beta_reviews_api);
ok(g.nodes.length === 1 && g.edges.length === 0 && g.meta.files === 0, "zero references -> flag node only");
g = G.buildReferenceGraph(F.new_checkout_flow);
ok(g.meta.incomplete && g.meta.reportedCount === 14 && g.meta.references === 3, "incomplete scanner output flagged (3 of 14)");
// Layout
g = G.buildReferenceGraph(F.legacy_search_v1);
let lay = G.layoutGraph(g);
ok(lay.nodes.length === g.nodes.length && lay.nodes.every((n) => n.x >= 0 && n.y >= 0 && n.y + n.h <= lay.height), "layout places every node inside bounds");
const leaves = lay.nodes.filter((n) => n.kind === "symbol").sort((a, b) => a.y - b.y);
ok(leaves.every((n, i) => !i || n.y >= leaves[i - 1].y + n.h), "leaf nodes don't overlap");
lay = G.layoutGraph(g, new Set(["file:src/lib/search/index.ts"]));
ok(!lay.nodes.some((n) => n.fileId === "file:src/lib/search/index.ts") && lay.edges.every((e) => lay.nodes.some((n) => n.id === e.to)), "collapsing a file hides its leaves and edges");

// ---------------- Evidence ----------------
let ev = E.analyzeEvidence(F.holiday_banner_2025, NOW);
ok(ev.supporting.length >= 1 && ev.supporting.some((x) => x.label.startsWith("Unchanged")), "supporting: scanner stale signals");
ok(ev.contradicting.some((x) => x.label.includes("references still in code")) && ev.contradicting.some((x) => x.label.startsWith("Evaluated")), "contradicting: references remain + recent evaluation", ev.contradicting.map((x) => x.label).join(" | "));
ok(ev.missing.some((x) => x.source === "scanner limitation"), "missing: limitations always included");
ev = E.analyzeEvidence(F.legacy_search_v1, NOW);
ok(ev.missing.some((x) => x.label === "Incomplete scan") && ev.missing.some((x) => x.label === "Paths not scanned" && x.detail.includes("src/generated/")), "incomplete scan + skipped paths reported as missing");
ok(!ev.supporting.some((x) => x.source === "Flagsmith" && x.label === "Disabled in Flagsmith"), "no duplicate 'disabled' item when a scanner signal already covers it");
ev = E.analyzeEvidence(F.experiment_pricing_ab, NOW);
ok(F.experiment_pricing_ab.status === "inconclusive" && ev.missing.some((x) => x.label.includes("runtime-built key")) && ev.nextSteps.some((x) => x.includes("owning team")), "inconclusive: dynamic-key gap + ask-the-team next step");
ev = E.analyzeEvidence(F.recommendations_widget, NOW);
ok(ev.missing.some((x) => x.label === "Scan coverage not reported"), "missing coverage reported as missing evidence");
ev = E.analyzeEvidence(F.beta_reviews_api, NOW);
ok(ev.supporting.some((x) => x.label.includes("No references")) && ev.missing.some((x) => x.label === "Usage outside this repository"), "zero refs: weak support + 'usage elsewhere' gap");
ev = E.analyzeEvidence(base({ flagsmith: { lastEvaluatedAt: null, enabled: null } }), NOW);
ok(ev.missing.some((x) => x.label === "No evaluation data") && ev.missing.some((x) => x.label === "Enabled state unknown"), "missing evaluation + unknown state");
const allItems = Object.values(F).flatMap((f) => { const a = E.analyzeEvidence(f, NOW); return [...a.supporting, ...a.contradicting, ...a.missing, ...a.context]; });
ok(allItems.every((x) => ["scanner signal", "code references", "Flagsmith", "scan coverage", "scanner limitation"].includes(x.source)), "every evidence item has a factual source (no AI text)");
ok(allItems.every((x) => !/safe to delete/i.test(x.label + x.detail)), "no 'safe to delete' anywhere");
ok(Object.values(F).every((f) => !JSON.stringify(E.analyzeEvidence(f, NOW)).includes(f.rationale)), "backend rationale is not copied into scanner evidence");

// ---------------- Risk ----------------
let r = R.assessRisk(F.legacy_search_v1);
const fac = (id) => r.factors.find((x) => x.id === id);
ok(r.overall === "high" && fac("server").level === "high" && fac("coverage").level === "high", "legacy: high (server route + incomplete scan)");
ok(fac("tests").value === "None found" && fac("tests").level === "medium" && /not make the cleanup safer/.test(fac("tests").why), "no tests -> medium, never 'safer'");
ok(fac("conditions").value === "3", "conditional branches counted from context", fac("conditions").value);
r = R.assessRisk(F.promo_free_shipping_q3);
ok(fac("tests").level === "low" && fac("files").level === "low" && fac("server").level === "low", "promo: tests found, few files, no server code");
ok(r.overall === "medium" && fac("conditions").level === "medium", "promo overall medium (one conditional branch removed still needs review)", r.overall);
r = R.assessRisk(F.onboarding_tooltips_v2);
ok(["medium", "high"].includes(r.overall) && fac("files").level === "medium", "onboarding: medium-level factors", r.overall);
r = R.assessRisk(F.recommendations_widget);
ok(fac("coverage").level === "unknown" && r.overall === "unknown", "missing coverage -> Unknown overall (not guessed)", r.overall);
r = R.assessRisk(F.beta_reviews_api);
ok(fac("files").level === "unknown" && fac("references").level === "unknown" && fac("tests").value === "Unknown", "zero references -> Unknown, not low");
r = R.assessRisk(F.new_checkout_flow);
ok(fac("references").value.includes("details for 3"), "incomplete reference details shown", fac("references").value);
r = R.assessRisk({ ...F.legacy_search_v1, references: F.legacy_search_v1.references.map((ref) => { const x = { ...ref }; delete x.context; return x; }) });
ok(fac("conditions").level === "unknown", "no context info -> conditions Unknown");
ok(Object.values(F).every((f) => R.assessRisk(f).factors.every((x) => ["low", "medium", "high", "unknown"].includes(x.level) && !/%|\d+\.\d/.test(x.value))), "only coarse bands; no percentages or decimals");

// ---------------- Impact report ----------------
const api = createMockClient();
const p = await api.generateProposal("fnd_legacy_search_v1");
const excluded = "src/components/search/SearchBox.tsx";
const approved = await api.decideProposal(p.id, { decision: "approve", includedFiles: p.files.map((x) => x.path).filter((x) => x !== excluded) });
let rep = I.buildImpactReport(approved, F.legacy_search_v1, "demo-org/storefront-web");
ok(rep.filesIncluded.length === 3 && !rep.filesIncluded.includes(excluded) && JSON.stringify(rep.filesExcluded) === JSON.stringify([excluded]), "files included/excluded accurate");
ok(rep.lines.additions === 3 && rep.lines.deletions === 22 && rep.lines.source === "proposal diffs", "line counts computed from included diffs only (+3 −22)");
ok(rep.referencesAddressed === 7 && rep.referencesRemaining.length === 2 && rep.referencesRemaining.every((x) => x.path === excluded), "references addressed vs remaining (excluded file)");
ok(rep.stages.find((s) => s.stage === "approved").reached && !rep.stages.find((s) => s.stage === "pr_created").reached && !rep.stages.find((s) => s.stage === "merged").reached, "approved, no PR, not merged");
const pr = await api.createPullRequest(p.id, { title: "t", body: "b" });
rep = I.buildImpactReport(await api.getProposal(p.id), F.legacy_search_v1, "demo-org/storefront-web");
ok(rep.pr.number === pr.number && rep.lines.source === "backend" && rep.stages.find((s) => s.stage === "merged").note.includes("Not merged"), "PR created: numbers from backend, explicitly not merged");
let mdText = I.impactReportMarkdown(rep, "2026-11-28T12:00:00Z", true);
ok(mdText.includes(`[#${pr.number}](${pr.url})`) && mdText.includes("- [ ] Pull request merged") && mdText.includes("never merges") && mdText.includes("Demo data"), "markdown: PR link, unchecked merge, safety + demo notes");
ok(!mdText.includes(`- \`${excluded}\``.replace("- ", "- ")) || mdText.indexOf(excluded) > mdText.indexOf("## Files excluded"), "markdown: excluded file only under 'Files excluded'");
ok(!/merged on|was merged|have been applied/i.test(mdText), "markdown makes no merge/applied claim");
const pend = await api.generateProposal("fnd_promo_free_shipping_q3");
rep = I.buildImpactReport(pend, F.promo_free_shipping_q3, "demo-org/storefront-web");
ok(!rep.stages.find((s) => s.stage === "approved").reached && rep.filesIncluded.length === 2 && rep.pr === null, "pending proposal: only 'proposed'");
ok(rep.suggestedTests.includes("src/lib/pricing/shipping.test.ts"), "suggested tests come from discovered test files");
rep = I.buildImpactReport({ ...approved, pullRequest: { ...pr, status: "merged" }, status: "pr_created" }, F.legacy_search_v1, "x");
ok(rep.stages.find((s) => s.stage === "merged").reached && rep.stages.find((s) => s.stage === "merged").at === null, "merged only when backend reports it; no invented merge time");

// ---------------- Lifecycle ----------------
const events = [
  { id: "e3", type: "pr_created", message: "PR #9", actor: "u", createdAt: "2026-11-28T10:00:00Z", meta: { findingId: "fnd_holiday_banner_2025", proposalId: "p1", pullRequestUrl: "https://github.example/x/pull/9" } },
  { id: "e2", type: "proposal_approved", message: "ok", actor: "u", createdAt: "2026-11-28T09:00:00Z", meta: { flagKey: "holiday_banner_2025", proposalId: "p1" } },
  { id: "e1", type: "proposal_created", message: "draft", actor: "s", createdAt: "2026-11-28T08:00:00Z", meta: { findingId: "fnd_holiday_banner_2025", proposalId: "p1" } },
  { id: "x", type: "proposal_created", message: "other flag", actor: "s", createdAt: "2026-11-28T08:30:00Z", meta: { findingId: "fnd_other" } },
  { id: "bad", type: "proposal_approved", message: "no time", actor: "s", createdAt: "not-a-date", meta: { findingId: "fnd_holiday_banner_2025" } },
];
const scan = { scanId: "s1", status: "completed", startedAt: "2026-11-27T10:00:00Z", completedAt: "2026-11-27T10:00:08Z", progress: 100, currentStep: null, commitSha: "abc" };
let lc = L.buildLifecycle(F.holiday_banner_2025, { events, eventsComplete: true, scan });
const st = lc.entries.map((e) => e.stage);
ok(lc.entries.every((e, i) => !i || Date.parse(lc.entries[i - 1].at) <= Date.parse(e.at)), "entries in chronological order", st.join(","));
ok(!lc.entries.some((e) => e.detail === "other flag") && !lc.entries.some((e) => e.at === "not-a-date"), "only this flag's events; invalid timestamps dropped");
const given = new Set([F.holiday_banner_2025.flagsmith.createdAt, F.holiday_banner_2025.flagsmith.lastEvaluatedAt, scan.completedAt, ...events.map((e) => e.createdAt)]);
ok(lc.entries.every((e) => given.has(e.at)), "no fabricated timestamps (every time comes from the input)");
ok(lc.undated.some((x) => x.includes("Currently enabled")) && lc.gaps.some((x) => x.includes("Enable/disable history")), "current state undated + history gap stated");
lc = L.buildLifecycle(base({ flagsmith: { createdAt: null, lastEvaluatedAt: null } }), { events: [], eventsComplete: false, scan: null });
ok(lc.entries.length === 0 && lc.gaps.some((x) => x.includes("creation time")) && lc.gaps.some((x) => x.includes("older events")), "missing history: no entries, gaps explained");
// Activity arrives newest first; events sharing a timestamp must keep their real order.
const same = "2026-11-28T11:00:00Z";
lc = L.buildLifecycle(F.holiday_banner_2025, { scan: null, eventsComplete: true, events: [
  { id: "b", type: "pr_created", message: "created", actor: "u", createdAt: same, meta: { findingId: "fnd_holiday_banner_2025" } },
  { id: "a", type: "pr_creation_started", message: "started", actor: "u", createdAt: same, meta: { findingId: "fnd_holiday_banner_2025" } },
] });
const ps = lc.entries.map((e) => e.stage).filter((s) => s.startsWith("pr_"));
ok(JSON.stringify(ps) === JSON.stringify(["pr_started", "pr_created"]), "same-timestamp events keep real order (started before created)", ps.join(","));
console.log(`\n${pass}/${pass + fail} intelligence checks passed`);
if (fail > 0) process.exitCode = 1;
