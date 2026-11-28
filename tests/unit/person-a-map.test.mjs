// Run with: npm run test:unit
// Person A adapter (src/server/person-a/map.ts), fed with REAL backend output:
// Person A's service runs in-process on its offline fixture (no HTTP, no network).
import { createJiti } from "jiti";
import { fileURLToPath, pathToFileURL } from "node:url";
const ROOT = fileURLToPath(new URL("../../src", import.meta.url)).split(String.fromCharCode(92)).join("/");
const BACKEND = fileURLToPath(new URL("../../person-a-backend/src/service.mjs", import.meta.url));
const jiti = createJiti(import.meta.url, { alias: { "@": ROOT } });
const M = await jiti.import(`${ROOT}/server/person-a/map.ts`);
const R = await jiti.import(`${ROOT}/lib/intelligence/risk.ts`);
const E = await jiti.import(`${ROOT}/lib/intelligence/evidence.ts`);
const G = await jiti.import(`${ROOT}/lib/intelligence/graph.ts`);
const D = await jiti.import(`${ROOT}/lib/diff/diff.ts`);
const { makeService } = await import(pathToFileURL(BACKEND).href);
let pass = 0, fail = 0;
const ok = (c, m, x = "") => { if (c) pass++; else fail++; console.log(`${c ? "ok  " : "FAIL"} ${m} ${x}`); };

const backend = makeService({}); // demo mode: fixture repository + invented Flagsmith records
const scan = await backend.start({ mode: "demo", repository: "demo" });
const raw = backend.findings(scan.scan_id);
const inspect = async (key) => backend.inspect(scan.scan_id, key);
const detail = async (key, latest = null) => { const { finding, brief } = await inspect(key); return M.mapFindingDetail(scan, finding, brief, latest); };

// ---- scan + summaries
const s = M.mapScan(scan);
ok(s.status === "completed" && s.dataSource === "fixture" && s.commitSha.startsWith("fixture-") && s.progress === null, "scan: completed, fixture source, revision as commit, no invented progress");
ok(Date.parse(s.completedAt) - Date.parse(s.startedAt) === scan.metrics.elapsed_ms, "scan: completedAt = started + measured elapsed");
ok(s.details.coverage.textOnlyFiles.includes("src/index.html") && s.details.coverage.dynamicSites.length === 1, "scan: coverage details carried through");
const summaries = raw.map((f) => M.mapFindingSummary(scan.scan_id, f));
const sum = M.summarize(summaries);
ok(sum.totalFlags === 5 && sum.potentiallyStale === 1 && sum.likelyActive === 2 && sum.inconclusive === 2, "handoff acceptance: five findings, one candidate", JSON.stringify(sum));
ok(summaries.find((f) => f.flagKey === "offer_student").cleanupRisk === "unknown", "risk 'unknown' kept (never mapped to low)");
const id = summaries[0].id;
ok(JSON.stringify(M.parseFindingId(id)) === JSON.stringify({ scanId: scan.scan_id, flagKey: summaries[0].flagKey }) && M.parseFindingId("nope") === null, "finding IDs round-trip; malformed rejected");

// ---- invoice_v2: blocked by a segment rule, branch comparison
const inv = await detail("invoice_v2");
ok(inv.proposalAvailable === false && inv.blockers.some((b) => b.code === "segment_rule"), "invoice_v2: proposal withheld by segment rule");
ok(inv.branchComparison?.cases.some((c) => c.audience === "Legacy billing" && c.branchChanges && c.configuredExpression.includes("Request an invoice")), "invoice_v2: Legacy billing case changes behaviour");
ok(inv.references.length === 1 && inv.references[0].snippet === null && inv.references[0].line === 12 && inv.references[0].column === 10, "references: real line/column, no invented snippet");
ok(inv.references[0].context === "condition" && inv.references[0].evidenceId === "R1" && inv.references[0].sdkMethod === "hasFeature", "references: patchable hasFeature = condition; evidence ID and method kept");
ok(inv.flagsmith.lastEvaluatedAt === null && inv.flagsmith.createdAt === null, "no evaluation or creation timestamps invented");
ok(inv.limitations.some((l) => /not read by the backend/.test(l)), "missing history stated as a limitation");
ok(inv.explanation.mode === "deterministic" && inv.explanation.reasoning.every((r) => inv.evidenceRecords.some((e) => e.id === r.citation)), "brief: deterministic mode, every citation exists in the evidence records");
ok(inv.signals.some((x) => x.pointsTo === "active" && x.weight === "strong") && inv.signals.some((x) => x.pointsTo === "stale"), "signals derived from blockers + owner marker");

// ---- express_shipping: split environments are not "unknown"
const exp = await detail("express_shipping");
ok(exp.flagsmith.enabled === null && exp.environments.map((e) => e.enabled).join() === "true,false", "express_shipping: per-environment split preserved");
const expEv = E.analyzeEvidence(exp, Date.now());
ok(expEv.context.some((i) => i.label === "Different state per environment") && !expEv.missing.some((i) => i.label === "Enabled state unknown"), "evidence: split shown as context, not as missing");

// ---- offer_student: zero definite, one possible (runtime-built key)
const off = await detail("offer_student");
ok(off.referenceCount === 0 && off.possibleReferenceCount === 1 && off.references[0].kind === "dynamic", "offer_student: possible dynamic reference kept");
const offRisk = R.assessRisk(off);
const fac = (id) => offRisk.factors.find((x) => x.id === id);
ok(fac("dynamic").level === "high" && fac("files").value === "1" && /possible/.test(fac("references").value), "risk: possible reference counted (not 'no references')", JSON.stringify([fac("files").value, fac("references").value, fac("dynamic").level]));
ok(G.buildReferenceGraph(off).meta.dynamic === 1, "graph: runtime-built key drawn as dynamic edge");
ok(G.buildReferenceGraph(off).nodes.some((n) => n.kind === "reference" && n.label === "line 4 · runtime key · R1"), "graph: reference node labelled with the backend's facts");
ok(G.buildReferenceGraph(inv).nodes.some((n) => n.kind === "reference" && n.label === "line 12 · hasFeature · R1"), "graph: SDK call and evidence ID on direct references");

// ---- winter_banner: no references at all
const win = await detail("winter_banner");
ok(win.references.length === 0 && R.assessRisk(win).factors.find((x) => x.id === "files").level === "unknown", "winter_banner: zero references → unknown, not low");

// ---- checkout_v2: the one candidate, real proposal
const co = await detail("checkout_v2");
ok(co.proposalAvailable === true && co.status === "potentially_stale" && co.blockers.length === 0, "checkout_v2: proposal available, no blockers");
const p = await backend.propose(scan.scan_id, "checkout_v2");
const review = { status: "pending_review", includedFiles: null, createdAt: "2026-01-01T00:00:00Z", decidedAt: null, decisionReason: null, pullRequest: null, validatedAt: null };
const finding = raw.find((f) => f.flag_key === "checkout_v2");
const prop = M.mapProposal(p, scan, review, finding);
ok(prop.id === p.proposal_id && prop.files.length === 1 && prop.files[0].beforeBlobSha === p.changes[0].before_blob_sha, "proposal: ID and blob IDs carried through");
ok(prop.provenance.baseRevision === p.base_revision && prop.provenance.dataSource === "fixture" && prop.provenance.explanationMode === "deterministic", "proposal: provenance (base, source, brief mode)");
ok(/\(R1\)/.test(prop.files[0].explanation), "proposal: per-file explanation cites only that file's sites", prop.files[0].explanation);
const diff = D.toFileDiff(prop.files[0]);
ok(diff.kind === "ok" && diff.deletions === 5 && diff.additions === 1, "diff: Person A's jsdiff output parses (5-line if/else → 1 return)", diff.kind);
ok(/keep ON branch/.test(prop.suggestedPrTitle) && /\[M1\]/.test(prop.suggestedPrBody) && /not changed in Flagsmith/.test(prop.suggestedPrBody), "PR text: suggested from the brief, states Flagsmith is untouched");

// ---- blocked proposal refused by the backend itself
let blocked = null;
try { await backend.propose(scan.scan_id, "invoice_v2"); } catch (e) { blocked = e; }
ok(blocked?.status === 409 && blocked.code === "proposal_blocked", "backend refuses a blocked proposal (409 proposal_blocked)");

// ---- events
const events = M.mapEvents(scan.scan_id, backend.events(scan.scan_id));
ok(events.some((e) => e.type === "scan_completed") && events.some((e) => e.type === "proposal_blocked" && e.meta.flagKey === "invoice_v2") && events.every((e) => e.actor === "FlagJanitor backend"), "events: mapped with flag links; actor is the backend");
ok(events.every((e) => !Number.isNaN(Date.parse(e.createdAt))), "events: real timestamps only");
const L = await jiti.import(`${ROOT}/lib/intelligence/lifecycle.ts`);
const lc = L.buildLifecycle(inv, { events, eventsComplete: true, scan: M.mapScan(scan) });
const stages = lc.entries.map((e) => e.stage);
ok(stages.includes("inspected") && stages.includes("withheld") && !stages.includes("created") && !stages.includes("evaluated"), "timeline: backend inspection + withheld events; no invented creation/evaluation", stages.join(","));
ok(lc.gaps.some((g) => /creation time/.test(g)) && lc.gaps.some((g) => /No evaluation data/.test(g)), "timeline: missing Flagsmith history stated as gaps");

// ---- connections / target selection
const conn = backend.connections();
const sel = M.selectTarget(conn, null, null);
ok(sel.mode === "demo" && sel.repository.id === "demo", "target: fixture chosen when live is not configured");
ok("error" in M.selectTarget(conn, "live", null), "target: explicit live mode without backend support is an error, not a silent fallback");
const cs = M.mapConnections(conn, sel, { projects: [{ id: 1, name: "P" }], environments: [{ id: 1, name: "Prod" }] }, true);
ok(cs.capabilities.pullRequests === "fixture" && cs.capabilities.proposalRevisions === false && cs.backend.mode === "demo", "capabilities: fixture cannot open PRs; no revisions");
const live = M.mapConnections({ ...conn, modes: ["demo", "live"], repositories: [...conn.repositories, { id: "shop", github: "acme/shop", ref: "main", source_root: "src" }] }, { mode: "live", repository: { id: "shop", github: "acme/shop", ref: "main", source_root: "src" } }, { error: "Flagsmith returned HTTP 401." }, false);
ok(live.capabilities.pullRequests === "unconfigured" && live.flagsmith.status === "error" && live.github.repoFullName === "acme/shop", "live without GitHub write token → unconfigured; Flagsmith error surfaced");

console.log(`\n${pass}/${pass + fail} person-a mapping checks passed`);
if (fail > 0) process.exitCode = 1;
