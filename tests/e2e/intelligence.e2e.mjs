import { fileURLToPath } from "node:url";
// Signature features (mock mode): Dependency Detective, Evidence Intelligence,
// Risk Preview, Cleanup Impact Report, Lifecycle Timeline.
import { chromium } from "playwright-core";
const OUT = process.argv[2] ?? fileURLToPath(new URL("./.screenshots", import.meta.url)), BASE = process.env.BASE_URL ?? "http://localhost:3000";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const issues = []; let pass = 0, fail = 0; const T0 = Date.now();
const check = (tag, label, cond, extra = "") => { if (cond) pass++; else fail++; console.log(`${cond ? "PASS" : "FAIL"} [${tag}] (${Math.round((Date.now() - T0) / 1000)}s) ${label} ${extra}`); if (!cond) issues.push(`[${tag}] ${label} ${extra}`); };
const watch = (page, tag) => {
  page.on("console", m => { if (["error", "warning"].includes(m.type()) && !/status of 404/.test(m.text())) issues.push(`[${tag}] console.${m.type()}: ${m.text().slice(0, 300)}`); });
  page.on("pageerror", e => issues.push(`[${tag}] pageerror: ${e.message}`));
};
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ["clipboard-read", "clipboard-write"] });
const page = await ctx.newPage(); watch(page, "desk");
const F = id => `${BASE}/findings/${id}`;
const openTab = async (id, tab) => {
  await page.goto(`${F(id)}?tab=${tab}`, { waitUntil: "networkidle" });
  const marker = { detective: page.getByRole("heading", { name: "Dependency Detective" }), evidence: page.getByText("Evidence Intelligence"), risk: page.getByText("What could break? Risk preview"), timeline: page.getByText("Lifecycle timeline") }[tab];
  await marker.first().waitFor({ timeout: 15000 }); await page.waitForTimeout(400);
};
const node = name => page.getByRole("button", { name });
const graphTransform = () => page.locator("svg[aria-label^='Dependency graph'] > g").getAttribute("transform");
const scale = async () => Number(/scale\(([\d.]+)\)/.exec(await graphTransform())[1]);
const nodeCount = () => page.locator("[data-node]").count();
const dimmed = name => node(name).evaluate(el => el.classList.contains("opacity-35"));

// ============ Dependency Detective ============
let tag = "detective";
await openTab("fnd_legacy_search_v1", "detective");
check(tag, "tab selected and labelled direct-reference map + demo data", await page.getByRole("link", { name: "Dependency Detective" }).getAttribute("aria-current") === "page" && await page.getByText("Direct-reference map").isVisible() && await page.getByText("Demo data").last().isVisible());
check(tag, "header counts: 4 files, 9 references, 6 functions", await page.getByText("4 files · 9 references · 6 functions/components").isVisible());
check(tag, "states that indirect dependencies are not analysed", await page.getByText(/Indirect dependencies .* are not analysed/).isVisible());
check(tag, "graph renders flag + 4 files + 6 functions (11 nodes)", (await nodeCount()) === 11, String(await nodeCount()));
check(tag, "multiple files rendered", await node(/^File src\/app\/api\/search\/route\.ts/).isVisible() && await node(/^File src\/lib\/search\/legacy\.ts/).isVisible());
check(tag, "functions rendered (GET, legacySearch, SearchBox)", await node(/^Function or component GET/).isVisible() && await node(/^Function or component legacySearch/).isVisible() && await node(/^Function or component SearchBox/).isVisible());
check(tag, "no invented edges: 10 edges = 4 flag→file + 6 file→function", (await page.locator("svg[aria-label^='Dependency graph'] path").count()) === 10);
check(tag, "flag selected by default; detail shows all 4 files", await page.getByRole("complementary", { name: "Selection details" }).getByText("4 file(s), 9 reference(s)").isVisible());

// click → detail panel
await node(/^Function or component GET/).click(); await page.waitForTimeout(200);
const details = page.getByRole("complementary", { name: "Selection details" });
check(tag, "click node: aria-pressed + detail panel with lines and snippet", await node(/^Function or component GET/).getAttribute("aria-pressed") === "true" && await details.getByText("12, 13").isVisible() && await details.getByText(/legacySearch\(query\)/).isVisible());
check(tag, "focus file: unrelated nodes dimmed", await dimmed(/^File src\/lib\/search\/legacy\.ts/) && !(await dimmed(/^File src\/app\/api\/search\/route\.ts/)));
await details.getByRole("button", { name: "src/app/api/search/route.ts" }).click(); await page.waitForTimeout(200);
check(tag, "detail → file: server-side flag shown (labelled as path heuristic)", await details.getByText("Server-side (by path)").isVisible());
check(tag, "no proposal yet → no 'View in proposal diff' link", (await details.getByRole("link", { name: "View in proposal diff" }).count()) === 0);

// keyboard selection
await node(/^File src\/lib\/search\/legacy\.ts/).focus(); await page.keyboard.press("Enter"); await page.waitForTimeout(200);
check(tag, "keyboard Enter selects node", await node(/^File src\/lib\/search\/legacy\.ts/).getAttribute("aria-pressed") === "true");

// search + highlight
const search = page.getByLabel("Search files and functions");
await search.fill("legacy.ts"); await page.waitForTimeout(200);
check(tag, "search shows match count", await page.getByText(/^\d+ match(es)?$/).isVisible(), await page.getByText(/^\d+ match(es)?$/).innerText().catch(() => ""));
check(tag, "search highlights match, dims non-matches", !(await dimmed(/^File src\/lib\/search\/legacy\.ts/)) && await dimmed(/^File src\/app\/api\/search\/route\.ts/));
await search.fill("zzz-nothing"); await page.waitForTimeout(150);
check(tag, "search with no matches → 0 matches", await page.getByText("0 matches").isVisible());
await page.getByRole("button", { name: "Clear search" }).click();
check(tag, "clear search restores", (await search.inputValue()) === "" && !(await page.getByText(/^\d+ match/).isVisible()));

// zoom / fit / reset / pan
const k0 = await scale();
await page.getByRole("button", { name: "Zoom in" }).click(); await page.waitForTimeout(150);
const k1 = await scale();
check(tag, "zoom in increases scale", k1 > k0, `${k0} → ${k1}`);
await page.getByRole("button", { name: "Zoom out" }).click(); await page.getByRole("button", { name: "Zoom out" }).click(); await page.waitForTimeout(150);
check(tag, "zoom out decreases scale", (await scale()) < k1);
const canvas = page.locator("svg[aria-label^='Dependency graph']");
const box = await canvas.boundingBox();
const t0 = await graphTransform();
await page.mouse.move(box.x + box.width - 30, box.y + box.height - 20); await page.mouse.down(); await page.mouse.move(box.x + box.width - 130, box.y + box.height - 60, { steps: 5 }); await page.mouse.up();
check(tag, "drag pans the graph", (await graphTransform()) !== t0);
await page.getByRole("button", { name: "Fit graph" }).click(); await page.waitForTimeout(150);
check(tag, "fit restores initial view", Math.abs((await scale()) - k0) < 1e-6, `${await scale()} vs ${k0}`);
await node(/^Function or component SearchBox/).click(); await page.getByRole("button", { name: "Zoom in" }).click();
await page.getByRole("button", { name: "Reset graph" }).click(); await page.waitForTimeout(150);
check(tag, "reset restores view and selects flag", Math.abs((await scale()) - k0) < 1e-6 && await node(/^Flag legacy_search_v1/).getAttribute("aria-pressed") === "true");

// collapse / expand
await node(/^File src\/lib\/search\/index\.ts/).dblclick(); await page.waitForTimeout(200);
check(tag, "double-click collapses a file (2 children hidden)", (await nodeCount()) === 9 && (await node(/^Function or component search/).count()) === 0);
await page.getByRole("button", { name: "Collapse all" }).click(); await page.waitForTimeout(200);
check(tag, "collapse all → flag + files only", (await nodeCount()) === 5);
await page.getByRole("button", { name: "Expand all" }).click(); await page.waitForTimeout(200);
check(tag, "expand all → all nodes back", (await nodeCount()) === 11);
await node(/^File src\/lib\/search\/legacy\.ts/).click();
await details.getByRole("button", { name: "Collapse in graph" }).click(); await page.waitForTimeout(150);
check(tag, "detail panel collapse button works", (await nodeCount()) === 9 && await details.getByRole("button", { name: "Expand in graph" }).isVisible());
await details.getByRole("button", { name: "Expand in graph" }).click();

// list view
await page.getByRole("group", { name: "View" }).getByRole("button", { name: "List" }).click(); await page.waitForTimeout(200);
const list = page.getByRole("list", { name: "References by file" });
check(tag, "list view shows files with functions and lines", await list.isVisible() && await list.getByText("src/lib/search/legacy.ts").isVisible() && await list.getByText("legacySearch").isVisible() && await list.getByText("L12, L13").isVisible());
await list.getByRole("button", { name: "Collapse src/lib/search/legacy.ts" }).click();
check(tag, "list collapse hides children", !(await list.getByText("legacySearch").isVisible()));
await page.getByRole("group", { name: "View" }).getByRole("button", { name: "Graph" }).click();

// zero references
await openTab("fnd_beta_reviews_api", "detective");
check(tag, "zero references → explicit empty state, no graph", await page.getByText("No code references to map").isVisible() && (await page.locator("svg[aria-label^='Dependency graph']").count()) === 0);
check(tag, "zero references: explains other possible usage", await page.getByText(/runtime-built keys, configuration, other services/).isVisible());

// incomplete data
await openTab("fnd_new_checkout_flow", "detective");
check(tag, "incomplete: 'Showing 3 of 14 reported references' warning", await page.getByText("Showing 3 of 14 reported references").isVisible());
await openTab("fnd_experiment_pricing_ab", "detective");
check(tag, "runtime-built key notice + dashed edges", await page.getByText("2 reference(s) use a runtime-built key").isVisible() && (await page.locator("svg[aria-label^='Dependency graph'] path.stroke-stale").count()) === 2);

// test file classification
await openTab("fnd_promo_free_shipping_q3", "detective");
check(tag, "test file shown as test (by name)", await page.getByText("1 test file").isVisible() && (await node(/^Test file /).count()) === 1);

// ============ Evidence Intelligence ============
tag = "evidence";
await openTab("fnd_legacy_search_v1", "evidence");
const col = id => page.getByTestId(`evidence-${id}`);
check(tag, "three columns present", await col("supporting").isVisible() && await col("contradicting").isVisible() && await col("missing").isVisible());
check(tag, "supporting: disabled in production (weak)", await col("supporting").getByText("Disabled in Production").isVisible() && await col("supporting").getByText("Weak").first().isVisible());
check(tag, "contradicting: 9 references still in code", await col("contradicting").getByText("9 references still in code").isVisible());
check(tag, "missing: incomplete scan + skipped paths", await col("missing").getByText("Incomplete scan").isVisible() && await col("missing").getByText("src/generated/, vendor/").isVisible());
check(tag, "every item cites a source", (await page.locator("[data-testid^='evidence-'] li").count()) > 0 && (await page.locator("[data-testid^='evidence-'] li").evaluateAll(els => els.every(e => /Source:/i.test(e.innerText)))));
check(tag, "no computed score: states confidence is the backend's", await page.getByText(/FlagJanitor does not compute its own score/).isVisible());
const expl = page.getByTestId("evidence-explanation");
check(tag, "explanation is separate and labelled as demo sample text, not AI", await expl.isVisible() && await expl.getByText("Sample explanation · demo data").isVisible() && !(await expl.getByText(/AI-written/).count()) && await expl.getByText(/Not verified evidence/).isVisible());
check(tag, "rule-based next steps (not AI) include skipped paths", await page.getByText("Rule-based checklist").isVisible() && await page.getByText(/Check the skipped paths manually/).isVisible());
check(tag, "no 'safe to delete' claim", !/safe to (delete|remove)(?! )/i.test((await page.locator("main").innerText()).replace(/No step means a flag is safe to remove/g, "").replace(/not the same as safe to remove/g, "")));
await openTab("fnd_experiment_pricing_ab", "evidence");
check(tag, "inconclusive stays inconclusive (badge + no supporting items)", await page.getByText("Inconclusive").first().isVisible() && (await col("supporting").locator("li").count()) === 0);
check(tag, "inconclusive: missing evidence listed", (await col("missing").locator("li").count()) >= 3);
await openTab("fnd_beta_reviews_api", "evidence");
check(tag, "zero refs: usage outside the repository listed as missing", await col("missing").getByText(/Usage outside this repository/).isVisible());

// ============ Risk Preview ============
tag = "risk";
await openTab("fnd_legacy_search_v1", "risk");
const table = page.getByTestId("risk-table");
const level = async f => (await table.locator(`tr[data-factor="${f}"] td`).nth(2).innerText()).replace(/Risk:\s*/, "").trim();
check(tag, "overall High with reasons", await page.getByText("Overall").locator("..").getByText("High").isVisible());
check(tag, "server factor High, coverage High, dynamic Low", (await level("server")) === "High" && (await level("coverage")) === "High" && (await level("dynamic")) === "Low");
check(tag, "manual-review list includes server and coverage", await page.getByText("Areas requiring manual review").isVisible() && await page.getByText(/^Server-side references:/).isVisible());
check(tag, "low ≠ safe disclaimer", await page.getByText(/Low risk is not the same as safe to remove/).isVisible());
await openTab("fnd_recommendations_widget", "risk");
check(tag, "missing coverage → Unknown (not low)", (await level("coverage")) === "Unknown" && await page.getByText("Overall").locator("..").getByText("Unknown").isVisible());
await openTab("fnd_beta_reviews_api", "risk");
check(tag, "zero references → Unknown overall", await page.getByText("Overall").locator("..").getByText("Unknown").isVisible() && (await level("files")) === "Unknown");
await openTab("fnd_promo_free_shipping_q3", "risk");
check(tag, "promo: overall Medium, tests Low", await page.getByText("Overall").locator("..").getByText("Medium").isVisible() && (await level("tests")) === "Low");
// compact in cleanup panel
await page.goto(F("fnd_legacy_search_v1"), { waitUntil: "networkidle" }); await page.getByTestId("risk-compact").waitFor({ timeout: 15000 });
const compact = page.getByTestId("risk-compact");
check(tag, "compact preview next to Generate, shows High + flagged factors", await compact.getByText("High").isVisible() && await compact.getByText(/Server-side references/).isVisible() && await page.getByRole("button", { name: "Generate cleanup proposal" }).isVisible());
await compact.getByRole("link", { name: /Review the full risk preview/ }).click();
await page.getByText("What could break? Risk preview").waitFor();
check(tag, "compact link opens risk tab", page.url().includes("tab=risk"));

// ============ Lifecycle (before any proposal) ============
tag = "timeline";
await openTab("fnd_legacy_search_v1", "timeline");
const stages = async () => page.locator("[data-testid='lifecycle'] > li").evaluateAll(els => els.map(e => e.dataset.stage));
const times = async () => page.locator("[data-testid='lifecycle'] > li time").evaluateAll(els => els.map(e => e.getAttribute("datetime")));
let st = await stages(), tm = await times();
check(tag, "before proposal: only Flagsmith + scan entries", JSON.stringify([...st].sort()) === JSON.stringify(["created", "evaluated", "investigated"]), JSON.stringify(st));
check(tag, "every entry has a real timestamp", tm.length === st.length && tm.every(t => t && !Number.isNaN(Date.parse(t))));
check(tag, "entries in chronological order", tm.every((t, i) => i === 0 || Date.parse(tm[i - 1]) <= Date.parse(t)));
check(tag, "gaps stated (enable/disable history, merge status)", await page.getByTestId("lifecycle-gaps").getByText(/Enable\/disable history is not available/).isVisible() && await page.getByTestId("lifecycle-gaps").getByText(/Merge status is not tracked/).isVisible());
check(tag, "current state listed without a date", await page.getByText("Current state (no date available)").isVisible());

// ============ Full flow → Impact report ============
tag = "impact";
await page.goto(F("fnd_legacy_search_v1"), { waitUntil: "networkidle" });
await page.getByRole("button", { name: "Generate cleanup proposal" }).click(); await page.waitForURL(/\/proposals\/[^/]+$/); await page.locator("section[aria-label^='Changes to']").first().waitFor();
const proposalUrl = page.url();
// pending proposal report: no PR, nothing approved
await page.goto(proposalUrl + "/report", { waitUntil: "networkidle" }); await page.getByTestId("impact-report").waitFor({ timeout: 15000 });
const R = t => page.getByTestId("impact-report").getByText(t).and(page.locator(":not(pre)")).first();
const reached = async () => page.locator("li[data-stage]").evaluateAll(els => Object.fromEntries(els.map(e => [e.dataset.stage, e.dataset.reached === "true"])));
let r = await reached();
check(tag, "pending report: proposed only", r.proposed && !r.approved && !r.pr_created && !r.merged, JSON.stringify(r));
check(tag, "pending report: PR not created", await R("Not created").isVisible());
await page.goto(proposalUrl, { waitUntil: "networkidle" }); await page.locator("section[aria-label^='Changes to']").first().waitFor();
await page.getByRole("checkbox", { name: "Include src/components/search/SearchBox.tsx" }).uncheck();
await page.getByRole("button", { name: "Approve proposal" }).click(); await page.getByRole("dialog").getByRole("button", { name: "Approve 3 files" }).click();
await page.getByText(/^Approved/).first().waitFor({ timeout: 10000 });
check(tag, "approved banner links to impact report", await page.getByRole("link", { name: "Impact report" }).locator("visible=true").count() > 0);
await page.getByRole("link", { name: /^Create pull request$/ }).locator("visible=true").first().click(); await page.waitForURL(/pull-request$/); await page.getByText("Pull request details").waitFor();
await page.getByRole("button", { name: "Create pull request" }).click(); await page.getByRole("dialog").getByRole("button", { name: "Create pull request" }).click();
await page.getByText("Pull request created", { exact: true }).waitFor({ timeout: 10000 });
await page.getByRole("link", { name: "View impact report" }).click(); await page.waitForURL(/\/report$/); await page.getByTestId("impact-report").waitFor();
r = await reached();
check(tag, "PR report: proposed, approved, PR created reached", r.proposed && r.approved && r.pr_created, JSON.stringify(r));
check(tag, "merged NOT reached (no merge data), stated plainly", !r.merged && await R(/Not merged \(PR status: open\)/).isVisible());
check(tag, "files included = 3, excluded = 1 (SearchBox)", await page.getByRole("heading", { name: "Files included (3)" }).isVisible() && await page.getByRole("heading", { name: "Files excluded (1)" }).isVisible());
const excludedCard = page.getByRole("heading", { name: "Files excluded (1)" }).locator("xpath=ancestor::*[contains(@class,'rounded')][1]");
check(tag, "excluded file listed only under excluded", await excludedCard.getByText("src/components/search/SearchBox.tsx").isVisible() && (await page.getByRole("heading", { name: "Files included (3)" }).locator("xpath=ancestor::*[contains(@class,'rounded')][1]").getByText("SearchBox.tsx").count()) === 0);
check(tag, "references: 7 of 9 addressed, SearchBox lines remaining", await R(/7\s*of\s*9\s*known references/).isVisible() && await R("src/components/search/SearchBox.tsx:30").isVisible());
check(tag, "remaining risks mention manual Flagsmith archive", await R(/archive it manually only after/).isVisible());
const md = await page.getByTestId("impact-markdown").evaluate(e => e.textContent);
check(tag, "markdown: demo label, PR open, merged unchecked, excluded file", /\*\*Demo data\.\*\*/.test(md) && /- \[ \] Pull request merged/.test(md) && /SearchBox\.tsx/.test(md) && /- \[x\] Pull request created/.test(md));
check(tag, "markdown: no tokens or secrets", !/(ghp_|github_pat_|Bearer\s|ser\.)/.test(md));
await page.getByRole("button", { name: "Copy Markdown" }).click(); await page.waitForTimeout(200);
// The OS clipboard may convert line endings (CRLF on Windows); compare content.
const clip = (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, "\n");
check(tag, "copy puts the Markdown on the clipboard", clip === md, `${clip.length} vs ${md.length}`);
check(tag, "copy button confirms", await page.getByRole("button", { name: "Copied" }).isVisible());
const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download .md" }).click()]);
check(tag, "download produces a .md file", /^flagjanitor-impact-legacy_search_v1-.+\.md$/.test(dl.suggestedFilename()), dl.suggestedFilename());
await page.screenshot({ path: `${OUT}/i-report.png`, fullPage: false });

// ============ Lifecycle after the flow ============
tag = "timeline";
await openTab("fnd_legacy_search_v1", "timeline");
st = await stages(); tm = await times();
const idx = s => st.indexOf(s);
check(tag, "after flow: proposed, approved, PR started, PR created present", ["proposed", "approved", "pr_started", "pr_created"].every(s => idx(s) >= 0), JSON.stringify(st));
check(tag, "real order: proposed < approved < PR started < PR created", idx("proposed") < idx("approved") && idx("approved") < idx("pr_started") && idx("pr_started") < idx("pr_created"), JSON.stringify(st));
check(tag, "no merged / archived stage invented", !st.some(s => /merge|archiv|delet/.test(s)));
check(tag, "every entry still has a valid timestamp, sorted", tm.length === st.length && tm.every((t, i) => !Number.isNaN(Date.parse(t)) && (i === 0 || Date.parse(tm[i - 1]) <= Date.parse(t))));

// detective links into the proposal diff once a proposal exists
tag = "detective";
await openTab("fnd_legacy_search_v1", "detective");
await node(/^File src\/lib\/search\/legacy\.ts/).click();
const diffLink = page.getByRole("complementary", { name: "Selection details" }).getByRole("link", { name: "View in proposal diff" });
check(tag, "with a proposal: 'View in proposal diff' link present", await diffLink.isVisible());
await diffLink.click(); await page.waitForURL(/\/proposals\/[^/#]+#file-\d+$/, { timeout: 10000 });
check(tag, "diff link navigates to the file anchor", /#file-\d+$/.test(page.url()), page.url());

// ============ Responsive: overflow at six widths ============
tag = "responsive";
const reportUrl = proposalUrl + "/report";
const routes = [["detective", `${F("fnd_legacy_search_v1")}?tab=detective`], ["evidence", `${F("fnd_legacy_search_v1")}?tab=evidence`], ["risk", `${F("fnd_legacy_search_v1")}?tab=risk`], ["timeline", `${F("fnd_legacy_search_v1")}?tab=timeline`], ["report", reportUrl]];
for (const w of [360, 390, 768, 1024, 1280, 1440]) {
  await page.setViewportSize({ width: w, height: 900 });
  for (const [name, url] of routes) {
    await page.goto(url, { waitUntil: "networkidle" }); await page.waitForTimeout(500);
    const ov = await page.evaluate(() => {
      const sc = document.querySelector("main").parentElement;
      const bad = [...document.querySelectorAll("main *")].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > innerWidth + 1 && !e.closest(".overflow-x-auto, .overflow-hidden, .overflow-auto, svg, [data-testid='impact-markdown']"); }).map(e => e.tagName + "." + String(e.className).slice(0, 40));
      return { sw: sc.scrollWidth, cw: sc.clientWidth, bad: bad.slice(0, 3), doc: document.scrollingElement.scrollHeight, inner: innerHeight };
    });
    check(tag, `${w}px ${name}: no horizontal overflow`, ov.sw <= ov.cw && ov.bad.length === 0 && ov.doc === ov.inner, JSON.stringify(ov));
  }
}
// mobile defaults to list view
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(`${F("fnd_legacy_search_v1")}?tab=detective`, { waitUntil: "networkidle" }); await page.getByRole("heading", { name: "Dependency Detective" }).waitFor(); await page.waitForTimeout(400);
check(tag, "mobile: list view is the default, graph not rendered", await page.getByRole("list", { name: "References by file" }).isVisible() && (await page.locator("svg[aria-label^='Dependency graph']").count()) === 0);
await page.getByRole("group", { name: "View" }).getByRole("button", { name: "Graph" }).click(); await page.waitForTimeout(300);
check(tag, "mobile: graph can still be opened explicitly", await page.locator("svg[aria-label^='Dependency graph']").isVisible());
await page.screenshot({ path: `${OUT}/i-mobile-graph.png` });

await browser.close();
console.log(`\n${pass}/${pass + fail} checks passed`);
const errs = issues.filter(i => i.includes("console") || i.includes("pageerror"));
console.log(`console/page errors: ${errs.length}`); errs.forEach(e => console.log("  " + e));
if (fail > 0 || errs.length > 0) process.exitCode = 1;
