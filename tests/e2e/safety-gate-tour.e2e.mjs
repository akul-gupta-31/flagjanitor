import { fileURLToPath } from "node:url";
// Safety Gate, Dependency Detective walkthrough and Guided tour (demo mode).
import { chromium } from "playwright-core";
const OUT = process.argv[2] ?? fileURLToPath(new URL("./.screenshots", import.meta.url)), BASE = process.env.BASE_URL ?? "http://localhost:3000";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
let pass = 0, fail = 0; const errors = [];
const check = (tag, label, cond, extra = "") => { if (cond) pass++; else fail++; console.log(`${cond ? "PASS" : "FAIL"} [${tag}] ${label} ${extra}`); };
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (["error", "warning"].includes(m.type()) && !/status of 404/.test(m.text())) errors.push(m.text().slice(0, 200)); });
const vis = (loc) => loc.locator("visible=true").first();
const tour = () => page.getByTestId("guided-tour");
const tourBtn = (name) => tour().getByRole("button", { name });
const mockState = () => page.evaluate(() => JSON.parse(localStorage.getItem("flagjanitor.mock.v1") || "null"));
const card = (decision) => vis(page.locator(`[data-testid='safety-gate'] article[data-gate='${decision}']`));

// ================= Safety Gate =================
let tag = "gate";
await page.goto(BASE + "/", { waitUntil: "networkidle", timeout: 120000 });
await page.getByTestId("safety-gate").waitFor({ timeout: 30000 });
await page.locator("[data-testid='safety-gate'] [data-testid='gate-decision']").nth(2).waitFor({ timeout: 30000 });
check(tag, "gate on the dashboard, labelled demo data", await vis(page.getByTestId("safety-gate")).getByText("Demo data", { exact: true }).isVisible());
check(tag, "candidate: legacy_search_v1 can proceed to human review", (await card("candidate").getAttribute("data-flag")) === "legacy_search_v1" && await card("candidate").getByText("Can proceed to human review").isVisible());
check(tag, "withheld: maintenance_mode, reason quoted from its signal", (await card("withheld").getAttribute("data-flag")) === "maintenance_mode" && /request middleware/.test(await card("withheld").getByTestId("gate-reason").innerText()));
check(tag, "inconclusive: experiment_pricing_ab needs investigation", (await card("inconclusive").getAttribute("data-flag")) === "experiment_pricing_ab" && await card("inconclusive").getByText("Needs investigation").isVisible());
check(tag, "missing evidence counted on every card", (await page.locator("[data-testid='safety-gate'] article dl[aria-label='Evidence balance']").locator("visible=true").count()) === 3);
const gateLinks = await vis(page.getByTestId("safety-gate")).getByRole("link").evaluateAll((els) => els.map((e) => e.textContent.trim()));
check(tag, "no approve / generate / PR actions inside the gate (only investigation links)", (await vis(page.getByTestId("safety-gate")).getByRole("button").count()) === 0 && !gateLinks.some((t) => /approve|pull request|generate|delete|archive/i.test(t)), JSON.stringify(gateLinks));
check(tag, "no 'safe to delete' wording", !/safe to (delete|remove)/i.test(await vis(page.getByTestId("safety-gate")).innerText()));
const gateRisk = (await card("candidate").innerText()).match(/Risk:\s*(High|Medium|Low|Unknown)/)?.[1];
await page.screenshot({ path: `${OUT}/gate-dashboard.png` });

// candidate → Dependency Detective; same decision and risk on the finding page
await card("candidate").getByTestId("gate-next").click();
await page.waitForURL(/fnd_legacy_search_v1\?tab=detective/); await page.getByRole("heading", { name: "Dependency Detective" }).waitFor();
check(tag, "candidate next action opens the Dependency Detective", page.url().includes("tab=detective"));
await vis(page.getByRole("link", { name: "Risk preview", exact: true })).click(); await page.getByText("What could break? Risk preview").waitFor();
const tabRisk = (await vis(page.getByText("Overall")).locator("..").innerText()).match(/(High|Medium|Low|Unknown)/)?.[1];
check(tag, "gate risk = Risk preview overall on the finding page", gateRisk === tabRisk, `${gateRisk} vs ${tabRisk}`);
await vis(page.getByRole("link", { name: "Overview", exact: true })).click(); await page.getByTestId("gate-chip").locator("visible=true").first().waitFor();
check(tag, "finding page shows the same Safety Gate decision", (await vis(page.getByTestId("gate-chip")).getAttribute("data-gate")) === "candidate");

// withheld → finding page: no cleanup action
await page.goto(BASE + "/", { waitUntil: "networkidle" }); await card("withheld").getByTestId("gate-next").click();
await page.waitForURL(/fnd_maintenance_mode/); await vis(page.getByTestId("gate-chip")).waitFor();
check(tag, "withheld finding: same decision, no Generate button", (await vis(page.getByTestId("gate-chip")).getAttribute("data-gate")) === "withheld" && (await page.getByRole("button", { name: /Generate/ }).locator("visible=true").count()) === 0);
// inconclusive → evidence tab
await page.goto(BASE + "/", { waitUntil: "networkidle" }); await card("inconclusive").getByTestId("gate-next").click();
await page.waitForURL(/fnd_experiment_pricing_ab\?tab=evidence/); await vis(page.getByTestId("evidence-missing")).waitFor();
check(tag, "inconclusive next action opens the missing evidence", await vis(page.getByTestId("evidence-missing")).isVisible());

// ================= Dependency Detective walkthrough =================
tag = "detective";
await page.goto(BASE + "/findings/fnd_legacy_search_v1?tab=detective", { waitUntil: "networkidle" }); await page.getByRole("heading", { name: "Dependency Detective" }).waitFor(); await page.waitForTimeout(400);
await page.getByRole("button", { name: /^File src\/app\/api\/search\/route\.ts/ }).click();
check(tag, "selecting a file highlights its path (flag→file and file→functions)", (await page.locator("path[data-path='selected']").count()) === 2);
await page.getByRole("button", { name: /^Function or component GET/ }).click();
check(tag, "route.ts → GET: path highlighted flag→file→function", (await page.locator("path[data-path='selected']").count()) === 2);
const why = await page.getByTestId("reference-why").innerText();
check(tag, "why it matters: server-side code and a condition, tied to the risk preview", /Server-side/.test(why) && /condition/i.test(why) && await page.getByRole("link", { name: /feeds the Risk preview/ }).isVisible(), why.replace(/\n/g, " | "));
const box = await page.locator("svg[aria-label^='Dependency graph']").boundingBox();
const controls = await page.getByRole("button", { name: "Zoom in" }).boundingBox();
const nodes = await page.locator("[data-node]").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ x: r.x, y: r.y, w: r.width, h: r.height })));
const overlap = nodes.some((n) => n.x < controls.x + 40 && n.x + n.w > controls.x && n.y < controls.y + 130 && n.y + n.h > controls.y);
check(tag, "zoom controls do not overlap any node at the fitted view", !overlap && box !== null);
await page.screenshot({ path: `${OUT}/detective-path.png` });

// ================= Guided tour =================
tag = "tour";
const before = JSON.stringify(await mockState());
await page.goto(BASE + "/", { waitUntil: "networkidle" });
check(tag, "tour is optional: not shown until started", (await tour().count()) === 0);
await page.getByTestId("tour-start").click(); await tour().waitFor();
check(tag, "start: step 1 of 7, Previous disabled, demo data labelled", (await tour().getAttribute("data-step")) === "1" && await tourBtn(/Previous/).isDisabled() && await tour().getByText("Demo data").isVisible());
await tourBtn(/^Next$/).click(); await page.waitForURL(/tab=detective/); await page.locator("[data-testid='guided-tour'][data-step='2']").waitFor();
await vis(page.getByRole("heading", { name: "Dependency Detective" })).waitFor({ timeout: 15000 });
check(tag, "next: step 2 navigates to the real Dependency Detective", (await tour().getAttribute("data-step")) === "2" && await vis(page.getByRole("heading", { name: "Dependency Detective" })).isVisible());
check(tag, "step 2 is marked 'Try it'", await tour().getByText("Try it").isVisible());
await tourBtn(/Previous/).click(); await page.waitForURL((u) => new URL(u).pathname === "/");
check(tag, "previous: back to step 1 on the dashboard", (await tour().getAttribute("data-step")) === "1");
await page.reload({ waitUntil: "networkidle" }); await tour().waitFor();
check(tag, "survives a reload (session only)", (await tour().getAttribute("data-step")) === "1");
await page.getByRole("button", { name: "Minimise tour" }).click(); await page.getByTestId("tour-minimised").waitFor();
check(tag, "minimise to a slim bar", (await tour().count()) === 0 && await page.getByTestId("tour-minimised").isVisible());
await page.getByTestId("tour-minimised").getByRole("button", { name: /Show/ }).click(); await tour().waitFor();
const visited = [];
for (let n = 1; n < 7; n++) {
  await tourBtn(/^Next$/).click();
  await page.locator(`[data-testid='guided-tour'][data-step='${n + 1}']`).waitFor({ timeout: 15000 });
  const target = await tour().getAttribute("data-target");
  // Wait for the real client-side navigation to land on the tour's target.
  await page.waitForURL((u) => decodeURIComponent(u.pathname + u.search) === decodeURIComponent(target), { timeout: 30000 }).catch(() => {});
  visited.push(decodeURIComponent(new URL(page.url()).pathname + new URL(page.url()).search));
}
check(tag, "all 7 steps reach real screens (detective, evidence, risk, finding, finding, activity)", visited[0] === "/findings/fnd_legacy_search_v1?tab=detective" && visited[1] === "/findings/fnd_legacy_search_v1?tab=evidence" && visited[2] === "/findings/fnd_legacy_search_v1?tab=risk" && visited[3] === "/findings/fnd_legacy_search_v1" && visited[5] === "/activity", JSON.stringify(visited));
check(tag, "last step explains created ≠ merged", /not a merged one/.test(await tour().innerText()));
await tourBtn("Finish").click();
check(tag, "finish closes the tour", (await tour().count()) === 0);
check(tag, "the tour created, approved or changed nothing (demo state unchanged)", JSON.stringify(await mockState()) === before);
await page.goto(BASE + "/", { waitUntil: "networkidle" }); await page.getByTestId("tour-start").click(); await tour().waitFor();
await tourBtn("Skip tour").click();
check(tag, "skip closes the tour", (await tour().count()) === 0);
await page.getByTestId("tour-start").click(); await tour().waitFor();
await page.getByRole("button", { name: "Exit tour" }).click();
check(tag, "exit closes the tour", (await tour().count()) === 0);

// ================= Mobile =================
tag = "mobile";
const m = await browser.newContext({ viewport: { width: 390, height: 844 } });
const mp = await m.newPage();
mp.on("pageerror", (e) => errors.push("mobile " + e.message));
await mp.goto(BASE + "/", { waitUntil: "networkidle" }); await mp.getByTestId("safety-gate").waitFor(); await mp.locator("[data-testid='gate-decision']").nth(2).waitFor();
await mp.getByTestId("tour-start").click(); await mp.getByTestId("guided-tour").waitFor();
const ov = await mp.evaluate(() => { const sc = document.querySelector("main").parentElement; return { sw: sc.scrollWidth, cw: sc.clientWidth, doc: document.scrollingElement.scrollWidth, w: innerWidth }; });
check(tag, "dashboard with gate and tour: no horizontal overflow", ov.sw <= ov.cw && ov.doc <= ov.w, JSON.stringify(ov));
const cards = await mp.locator("[data-testid='safety-gate'] article").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().x));
check(tag, "gate cards stack in one column", cards.length === 3 && new Set(cards.map(Math.round)).size === 1);
await mp.getByTestId("guided-tour").getByRole("button", { name: /^Next$/ }).click(); await mp.waitForURL(/tab=detective/); await mp.getByRole("heading", { name: "Dependency Detective" }).waitFor(); await mp.waitForTimeout(400);
check(tag, "tour step 2 on mobile: list fallback, not a cramped graph", await mp.getByRole("list", { name: "References by file" }).isVisible() && (await mp.locator("svg[aria-label^='Dependency graph']").count()) === 0);
await mp.screenshot({ path: `${OUT}/mobile-tour-detective.png` });
await m.close();

await browser.close();
console.log(`\n${pass}/${pass + fail} checks passed`);
console.log(`console/page errors: ${errors.length}`); errors.forEach((e) => console.log("  " + e));
if (fail > 0 || errors.length) process.exitCode = 1;
