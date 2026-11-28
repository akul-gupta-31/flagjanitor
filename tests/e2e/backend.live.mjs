// INTEGRATED STACK: the dashboard (live mode, /api server routes) + Person A's REAL backend
// (person-a-backend, offline fixture mode). No stubs. Real GitHub/Flagsmith are NOT involved:
// the backend's fixture repository and invented Flagsmith records are used.
//
// Prerequisites (see tests/README.md):
//   1. person-a-backend: FLAGJANITOR_API_TOKEN=<secret> npm start            (port 4317)
//   2. dashboard:        NEXT_PUBLIC_FLAGJANITOR_API_MODE=live FLAGJANITOR_API_TOKEN=<same> npm run dev
//   3. FLAGJANITOR_API_TOKEN=<same> node tests/e2e/backend.live.mjs
import { chromium } from "playwright-core";
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const BACKEND = process.env.FLAGJANITOR_BACKEND_URL ?? "http://127.0.0.1:4317";
const TOKEN = process.env.FLAGJANITOR_API_TOKEN ?? "";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
let pass = 0, fail = 0; const errors = [], requests = [];
const check = (label, cond, extra = "") => { if (cond) pass++; else fail++; console.log(`${cond ? "PASS" : "FAIL"} [integrated] ${label} ${extra}`); };
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("pageerror", (e) => errors.push(e.message));
// 404 on /api/scans/latest before the first scan is the expected "no scans yet" answer.
page.on("console", (m) => { if (m.type() === "error" && !/status of 404/.test(m.text())) errors.push(m.text().slice(0, 200)); });
page.on("request", (r) => requests.push({ url: r.url(), auth: r.headers().authorization ?? null }));
const main = () => page.locator("main");
const shows = (t, timeout = 15000) => main().getByText(t).first().waitFor({ timeout }).then(() => true, () => false);

// ---- 0. Preconditions: real backend up, dashboard wired to it
const direct = await fetch(`${BACKEND}/v1/connections`).then((r) => r.status, () => 0);
check("backend reachable and protected (no token → 401)", direct === 401, `status=${direct}`);
const conn = await fetch(`${BASE}/api/connections`).then((r) => r.json());
check("dashboard /api/connections answers from Person A's backend (fixture mode)", conn.backend?.mode === "demo" && conn.flagsmith.projectName === "Parcel Shop (fixture)", JSON.stringify(conn.backend));

// ---- 1. Dashboard (first load may include a cold dev-server compile)
await page.goto(BASE + "/", { waitUntil: "networkidle", timeout: 120000 });
check("1 dashboard: backend-fixture banner + chip, no demo-mode banner", await page.getByTestId("backend-fixture-banner").isVisible() && await page.getByText("Backend fixture", { exact: true }).first().isVisible() && !(await page.getByText("Demo mode", { exact: true }).count()));
check("1 dashboard: value proposition strip", await page.getByRole("region", { name: "How FlagJanitor works" }).isVisible());
// ---- 2/3. Repository + Flagsmith context
check("2 repository context: fixture named honestly, not a GitHub org", await page.getByText("Not on GitHub").first().isVisible() && await page.getByText("Backend fixture (Parcel Shop)").first().isVisible());
check("3 Flagsmith context: fixture project + environments", await page.getByText("Parcel Shop (fixture) · Staging + Production").first().isVisible());
// ---- 4. Scan
await page.getByRole("button", { name: /Run scan/ }).first().click();
check("4 scan: real backend scan completes; metrics from its findings", await shows("Backend scan completed: 5 findings.", 60000) && await shows("Flags scanned", 30000));
// ---- Safety Gate on real backend data
const gateCard = (d) => page.locator(`[data-testid='safety-gate'] article[data-gate='${d}']`).locator("visible=true").first();
await page.locator("[data-testid='safety-gate'] [data-testid='gate-decision']").nth(2).waitFor({ timeout: 30000 });
check("gate: labelled backend data; decisions from the backend's deterministic policy", await page.getByTestId("safety-gate").getByText("Backend data", { exact: true }).isVisible() && await page.getByTestId("safety-gate").getByText(/deterministic policy/).isVisible());
check("gate candidate: checkout_v2 (proposal_available)", (await gateCard("candidate").getAttribute("data-flag")) === "checkout_v2");
const invReason = await gateCard("withheld").getByTestId("gate-reason").innerText();
check("gate withheld: invoice_v2 with the exact backend blocker and its cited evidence", (await gateCard("withheld").getAttribute("data-flag")) === "invoice_v2" && invReason.includes("The Legacy billing segment has its own rule in Production.") && /W1/.test(invReason) && /backend blocker/.test(invReason), invReason.replace(/\n/g, " | "));
check("gate inconclusive: offer_student, reason from the backend", (await gateCard("inconclusive").getAttribute("data-flag")) === "offer_student" && /possible lookup/.test(await gateCard("inconclusive").getByTestId("gate-reason").innerText()));
check("gate: no actions that bypass a blocker", (await page.getByTestId("safety-gate").getByRole("button").count()) === 0);
await page.getByTestId("tour-start").click(); await page.getByTestId("guided-tour").waitFor();
check("tour (backend fixture): labelled backend data", await page.getByTestId("guided-tour").getByText("Backend data", { exact: true }).isVisible());
await page.getByTestId("guided-tour").getByRole("button", { name: /^Next$/ }).click();
await page.waitForURL(/~checkout_v2\?tab=detective/, { timeout: 30000 });
check("tour step 2 opens the real candidate's Dependency Detective (checkout_v2)", page.url().includes("~checkout_v2?tab=detective"));
await page.getByRole("button", { name: "Exit tour" }).click();
await page.goto(BASE + "/", { waitUntil: "networkidle" });

// ---- 5. Findings
await page.goto(BASE + "/findings", { waitUntil: "networkidle" });
await shows("checkout_v2");
const findingsText = await main().innerText();
check("5 findings: all five fixture flags with unknown risk shown as 'Unknown'", ["checkout_v2", "invoice_v2", "express_shipping", "offer_student", "winter_banner"].every((k) => findingsText.includes(k)) && /Unknown risk/.test(findingsText));
const hrefs = await main().locator("a[href*='/findings/']").evaluateAll((as) => [...new Set(as.map((a) => a.getAttribute("href").split("?")[0]))]);
const href = (k) => hrefs.find((h) => h.endsWith("~" + k));
// ---- 6. Open a flag
await page.goto(BASE + href("checkout_v2"), { waitUntil: "networkidle" });
await shows("Why it was classified this way");
check("6 checkout_v2: deterministic brief labelled accurately (no 'AI' claim)", await page.getByTestId("backend-explanation").getAttribute("data-mode") === "deterministic" && await shows("Deterministic · no model used"));
check("6 checkout_v2: per-environment Flagsmith state", await page.getByTestId("environments").getByText("Staging").isVisible() && await page.getByTestId("environments").getByText("Production").isVisible());
check("6 checkout_v2: evaluation dates shown as unavailable (not invented)", (await main().innerText()).includes("Unavailable"));
// ---- 7. Dependencies
await page.goto(BASE + href("checkout_v2") + "?tab=detective", { waitUntil: "networkidle" });
await page.getByRole("heading", { name: "Dependency Detective" }).waitFor();
check("7 detective: 1 file · 1 reference, mapped by line (backend gives no function names)", await shows("1 file · 1 reference") && await shows("references are shown by line"));
await page.getByRole("button", { name: /^File src\/checkout\.ts/ }).click();
const lineNode = page.locator("[data-node]").filter({ hasText: /4/ }).last();
await page.getByRole("button", { name: /^Reference / }).first().click();
check("7 detective: reference detail says source not returned, cites R1", await page.getByRole("complementary", { name: "Selection details" }).getByText(/Source line not returned by the backend · evidence R1/).isVisible());
void lineNode;
// ---- 8. Evidence
await page.goto(BASE + href("invoice_v2") + "?tab=evidence", { waitUntil: "networkidle" });
await page.getByTestId("evidence-supporting").waitFor();
check("8 evidence: owner marker supports, segment rule contradicts, missing evaluation data", await page.getByTestId("evidence-supporting").getByText("Owner marked the flag for cleanup").isVisible() && await page.getByTestId("evidence-contradicting").getByText("A segment has its own rule").isVisible() && await page.getByTestId("evidence-missing").getByText("No evaluation data").isVisible());
await page.goto(BASE + href("express_shipping") + "?tab=evidence", { waitUntil: "networkidle" });
await page.getByTestId("evidence-supporting").waitFor();
check("8 evidence: environment split reported as a split, not as unknown", await shows("Different state per environment") && !(await page.getByTestId("evidence-missing").getByText("Enabled state unknown").count()));
// ---- 9. Risk
await page.goto(BASE + href("offer_student") + "?tab=risk", { waitUntil: "networkidle" });
await shows("What could break? Risk preview");
const dyn = await page.getByTestId("risk-table").locator('tr[data-factor="dynamic"] td').nth(2).innerText();
check("9 risk: offer_student's runtime-built key rated High (possible reference counted)", /High/.test(dyn), dyn);
await page.goto(BASE + href("offer_student") + "?tab=detective", { waitUntil: "networkidle" });
await page.getByRole("heading", { name: "Dependency Detective" }).waitFor();
check("9 detective: reference node carries the backend's facts (line · runtime key · evidence ID)", (await page.locator("[data-node]").filter({ hasText: "line 4 · runtime key · R1" }).count()) === 1);
await page.getByRole("button", { name: /^Reference / }).first().click();
check("9 detective: selected reference shows the backend blocker it causes", await page.getByTestId("reference-blockers").getByText("A possible lookup or code shape needs inspection.").isVisible());
await page.goto(BASE + href("invoice_v2") + "?tab=timeline", { waitUntil: "networkidle" });
await page.getByText("Lifecycle timeline").waitFor();
const tl = await page.locator("[data-testid='lifecycle'] > li").evaluateAll((els) => els.map((e) => e.dataset.stage));
check("9 timeline: backend's own timestamped inspection event, nothing invented", tl.includes("investigated") && tl.includes("inspected") && !tl.some((s) => /created|evaluated|merge/.test(s)), JSON.stringify(tl));
await page.goto(BASE + href("invoice_v2"), { waitUntil: "networkidle" });
await shows("Why it was classified this way");
check("9 invoice_v2: withheld with the backend's reason + Legacy billing comparison", await page.getByTestId("blockers").getByText("The Legacy billing segment has its own rule in Production.").first().isVisible() && await page.getByTestId("branch-comparison").locator('tr[data-changes="true"]').getByText("Legacy billing").isVisible() && await page.getByTestId("cleanup-withheld").isVisible() && !(await page.getByRole("button", { name: /Generate/ }).count()));
// ---- 10/11. Proposal + diff
await page.goto(BASE + href("checkout_v2"), { waitUntil: "networkidle" });
await page.getByRole("button", { name: "Generate cleanup proposal" }).click();
await page.waitForURL(/\/proposals\/[0-9a-f]{64}$/, { timeout: 30000 });
await page.locator("section[aria-label^='Changes to']").first().waitFor();
const proposalUrl = page.url();
const diffText = await page.locator("section[aria-label^='Changes to']").first().innerText();
check("10 proposal generated by the backend (64-hex proposal ID)", /\/proposals\/[0-9a-f]{64}$/.test(proposalUrl));
check("11 real diff parsed and rendered (-5 +1), no 'Unparsed'", diffText.includes("Continue to payment") && diffText.includes("return 'Pay securely';") && !(await main().getByText("Unparsed").count()));
check("11 approval binding shown (fixture source, base revision)", await page.getByTestId("provenance").getByText("Backend fixture (offline sample)").isVisible() && await page.getByTestId("provenance").getByText(/^fixture-/).isVisible());
check("11 summary badge accurate (deterministic), no 'AI-generated'", await shows("Deterministic · no model used") && !(await main().getByText("AI-generated").count()));
check("11 proposal review shows the same risk preview as the finding page", await page.getByTestId("risk-compact").isVisible());
check("11 'Request revision' hidden: backend has no revision endpoint", await page.getByTestId("revisions-unsupported").isVisible() && !(await page.getByRole("button", { name: "Request revision" }).count()));
// ---- 12. Exclude a file (single-file proposal: excluding it blocks approval)
await page.getByRole("checkbox", { name: "Include src/checkout.ts" }).uncheck();
check("12 excluding every file disables approval", await page.getByRole("button", { name: "Approve proposal" }).isDisabled());
await page.getByRole("checkbox", { name: "Include src/checkout.ts" }).check();
// ---- 13. Approve
await page.getByRole("button", { name: "Approve proposal" }).click();
await page.getByRole("dialog").getByRole("button", { name: /^Approve 1 file$/ }).click();
await page.getByText(/^Approved/).first().waitFor({ timeout: 10000 });
check("13 approved (server-side review state)", (await fetch(`${BASE}/api/proposals/${proposalUrl.split("/").pop()}`).then((r) => r.json())).status === "approved");
// ---- 14. Prepare the PR
await page.getByRole("link", { name: /^Create pull request$/ }).locator("visible=true").first().click();
await page.waitForURL(/pull-request$/); await page.getByText("Pull request details").waitFor();
check("14 PR text prepared from the brief (title + cited evidence)", (await page.locator("input").first().inputValue()).includes("checkout_v2") && (await page.locator("textarea").inputValue()).includes("[M1]"));
check("14 PR creation explained and disabled for the fixture (no fake PR)", await page.getByTestId("pr-unavailable").isVisible() && await page.getByRole("button", { name: "Create pull request" }).isDisabled());
const forced = await fetch(`${BASE}/api/proposals/${proposalUrl.split("/").pop()}/pull-request`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: "t", body: "b" }) });
check("14 server refuses a forced PR request too (409 fixture_revision)", forced.status === 409 && (await forced.json()).error.code === "fixture_revision");
const injected = await fetch(`${BASE}/api/proposals/${proposalUrl.split("/").pop()}/decision`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ decision: "approve", includedFiles: ["src/evil.ts"] }) });
check("14 server rejects re-decision / injected files", injected.status === 409 || injected.status === 400);
// ---- 15. Impact report
await page.goto(proposalUrl + "/report", { waitUntil: "networkidle" });
await page.getByTestId("impact-report").waitFor();
const stages = await page.locator("li[data-stage]").evaluateAll((els) => Object.fromEntries(els.map((e) => [e.dataset.stage, e.dataset.reached === "true"])));
check("15 impact report: proposed + approved; PR not created; not merged", stages.proposed && stages.approved && !stages.pr_created && !stages.merged, JSON.stringify(stages));
check("15 impact report Markdown has no demo label and no token", !/Demo data/.test(await page.getByTestId("impact-markdown").innerText()) && (!TOKEN || !(await page.content()).includes(TOKEN)));
// ---- 16. Activity
await page.goto(BASE + "/activity", { waitUntil: "networkidle" });
await shows("Proposal approved");
const actText = await main().innerText();
check("16 activity: backend events + human approval + refused PR, attributed honestly", /Backend scan completed: 5 findings/.test(actText) && /Cleanup proposal generated for checkout_v2/.test(actText) && /approved \(1 of 1 file\)/.test(actText) && /not signed in/.test(actText) && /offline fixture/.test(actText));

// ---- Security
check("security: browser never called Person A's backend directly", !requests.some((r) => r.url.startsWith(BACKEND)));
check("security: browser sent no Authorization header", requests.every((r) => !r.auth));
if (TOKEN) {
  const leaks = [];
  for (const u of ["/", "/findings", "/settings"]) { const html = await (await fetch(BASE + u)).text(); if (html.includes(TOKEN)) leaks.push(u); }
  const storage = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
  check("security: token absent from pages and browser storage", leaks.length === 0 && !storage.includes(TOKEN), leaks.join(","));
  const api = await (await fetch(BASE + "/api/connections")).text();
  check("security: token absent from API responses", !api.includes(TOKEN));
} else console.log("SKIP [integrated] token-leak checks (FLAGJANITOR_API_TOKEN not set in the test environment)");

await browser.close();
console.log(`\n${pass}/${pass + fail} checks passed`);
console.log(`console/page errors: ${errors.length}`); errors.forEach((e) => console.log("  " + e));
if (fail > 0 || errors.length) process.exitCode = 1;
