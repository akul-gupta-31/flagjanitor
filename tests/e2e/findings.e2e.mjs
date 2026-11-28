import { fileURLToPath } from "node:url";
// Phase 4: findings list + evidence detail.
import { chromium } from "playwright-core";
const OUT = process.argv[2] ?? fileURLToPath(new URL("./.screenshots", import.meta.url)), BASE = process.env.BASE_URL ?? "http://localhost:3000";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const issues = []; let pass = 0, fail = 0;
const check = (tag, label, cond, extra = "") => { if (cond) pass++; else fail++; console.log(`${cond ? "PASS" : "FAIL"} [${tag}] ${label} ${extra}`); if (!cond) issues.push(`[${tag}] ${label} ${extra}`); };
const watch = (page, tag) => {
  page.on("console", m => { if (["error", "warning"].includes(m.type()) && !/status of 404/.test(m.text())) issues.push(`[${tag}] console.${m.type()}: ${m.text().slice(0, 300)}`); });
  page.on("pageerror", e => issues.push(`[${tag}] pageerror: ${e.message}`));
};
const ready = p => p.locator("p[aria-live=polite]:visible", { hasText: /Showing \d+ of \d+ flags/ }).waitFor({ timeout: 15000 });
const keys = p => p.locator("table:visible tbody tr td:first-child").allTextContents();
const refs = p => p.locator("table:visible tbody tr td:nth-child(4)").allTextContents().then(a => a.map(Number));
const shown = async p => Number((await p.locator("p[aria-live=polite]:visible", { hasText: /Showing \d+ of \d+ flags/ }).textContent()).match(/Showing (\d+)/)[1]);
const settle = p => p.waitForTimeout(500);
const tag = "findings";

const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage(); watch(page, tag);

// ---- Dashboard link applies the status filter
await page.goto(BASE + "/", { waitUntil: "networkidle" });
await page.locator("section[aria-label='Scan summary']").waitFor({ timeout: 15000 });
await page.locator("section[aria-label='Scan summary'] a", { hasText: "Potentially stale" }).click();
await page.waitForURL(BASE + "/findings?status=potentially_stale"); await ready(page); await settle(page);
check(tag, "dashboard ?status=potentially_stale applied (4 rows)", await shown(page) === 4 && (await keys(page)).length === 4);
check(tag, "classification select reflects URL", await page.getByLabel("Classification", { exact: true }).inputValue() === "potentially_stale");
check(tag, "matching metric card highlighted", (await page.locator("a[aria-current='true']").textContent()).includes("Potentially stale"));
check(tag, "page title + description", (await page.locator("main h1:visible").textContent()).includes("Feature Flags / Findings") && await page.getByText(/highlights possible cleanup opportunities/).isVisible());

// ---- Clear, then search
await page.getByRole("button", { name: "Clear filters" }).click(); await page.waitForURL(BASE + "/findings"); await settle(page);
check(tag, "Clear filters -> all 10", await shown(page) === 10 && (await page.getByLabel("Classification", { exact: true }).inputValue()) === "");
const search = page.getByLabel("Search", { exact: true });
await search.fill("SEARCH"); await settle(page);
check(tag, "search (case-insensitive) -> legacy_search_v1", JSON.stringify(await keys(page)) === '["legacy_search_v1"]' && page.url().includes("q=SEARCH"));
await search.fill("_v"); await settle(page);
check(tag, "partial search '_v'", JSON.stringify((await keys(page)).sort()) === JSON.stringify(["legacy_search_v1", "onboarding_tooltips_v2"]));
await page.getByRole("button", { name: "Clear search" }).click(); await settle(page);
check(tag, "clear-search button", await shown(page) === 10 && (await search.inputValue()) === "");

// ---- Filters combine
await page.getByLabel("Classification", { exact: true }).selectOption("potentially_stale");
await page.getByLabel("Cleanup risk", { exact: true }).selectOption("low"); await settle(page);
check(tag, "status + risk combine", JSON.stringify(await keys(page)) === '["holiday_banner_2025","promo_free_shipping_q3"]', JSON.stringify(await keys(page)));
await search.fill("holiday"); await settle(page);
check(tag, "search + status + risk combine", JSON.stringify(await keys(page)) === '["holiday_banner_2025"]');
check(tag, "URL carries all three filters", ["q=holiday", "status=potentially_stale", "risk=low"].every(s => page.url().includes(s)), page.url());
await page.getByRole("button", { name: "Clear filters" }).click(); await settle(page);
check(tag, "Clear filters resets search box + selects", (await search.inputValue()) === "" && (await page.getByLabel("Cleanup risk", { exact: true }).inputValue()) === "" && await shown(page) === 10);

// ---- Sorting
await page.getByLabel("Sort by", { exact: true }).selectOption("references-desc"); await settle(page);
let r = await refs(page);
check(tag, "sort select: references most first", r.every((v, i) => !i || r[i - 1] >= v) && r[0] === 22, JSON.stringify(r));
check(tag, "References header shows aria-sort=descending", await page.locator("table:visible th[aria-sort='descending']").textContent().then(t => t.includes("References")));
await page.locator("table:visible th", { hasText: "References" }).getByRole("button").click(); await settle(page);
r = await refs(page);
check(tag, "header click -> references ascending", r.every((v, i) => !i || r[i - 1] <= v) && (await page.getByLabel("Sort by", { exact: true }).inputValue()) === "references-asc", JSON.stringify(r));
await page.locator("table:visible th", { hasText: "References" }).getByRole("button").click(); await settle(page);
check(tag, "third click -> back to review priority", (await page.getByLabel("Sort by", { exact: true }).inputValue()) === "priority" && (await keys(page))[0] === "legacy_search_v1");
await page.locator("table:visible th", { hasText: "Confidence" }).getByRole("button").click(); await settle(page);
const conf = await page.locator("table:visible tbody tr td:nth-child(3)").allTextContents();
const rank = t => (t.includes("High") ? 0 : t.includes("Medium") ? 1 : 2);
check(tag, "header click -> confidence high to low", conf.map(rank).every((v, i, a) => !i || a[i - 1] <= v), JSON.stringify(conf.map(rank)));
await page.getByLabel("Sort by", { exact: true }).selectOption("confidence-asc"); await settle(page);
const conf2 = (await page.locator("table:visible tbody tr td:nth-child(3)").allTextContents()).map(rank);
check(tag, "sort select: confidence low to high", conf2.every((v, i, a) => !i || a[i - 1] >= v));
check(tag, "'Last detected' column populated", (await page.locator("table:visible tbody tr td:nth-child(6)").first().textContent()).length > 0);

// ---- Empty state
await search.fill("zzz_nothing"); await settle(page);
check(tag, "no-match empty state", await page.getByText("No flags match these filters").isVisible());
await page.locator("main").getByRole("button", { name: "Clear filters" }).last().click(); await settle(page);
check(tag, "empty-state Clear filters restores list", await shown(page) === 10);

// ---- Opening findings: row click, key link, View details; back restores filters
await page.goto(BASE + "/findings?status=potentially_stale&risk=high", { waitUntil: "networkidle" }); await ready(page); await settle(page);
await page.locator("table:visible tbody tr").first().locator("td:nth-child(4)").click();
await page.waitForURL(/\/findings\/fnd_legacy_search_v1/, { timeout: 8000 }); await page.getByText("Why it was classified this way").waitFor();
check(tag, "row click opens the right finding", (await page.locator("main h1:visible").textContent()) === "legacy_search_v1");
check(tag, "detail link carries filters (back param)", page.url().includes("back="), page.url());
await page.getByRole("link", { name: "Back to findings" }).click();
check(tag, "Back to findings restores filters", await page.waitForURL(BASE + "/findings?status=potentially_stale&risk=high", { timeout: 8000 }).then(() => true, () => false) && await ready(page).then(() => true) && JSON.stringify(await keys(page)) === '["legacy_search_v1"]');
await page.getByRole("link", { name: "View details for legacy_search_v1" }).click();
await page.waitForURL(/fnd_legacy_search_v1/); await page.getByText("Why it was classified").waitFor();
await page.goBack();
check(tag, "browser Back returns to filtered list", await page.waitForURL(/status=potentially_stale/, { timeout: 8000 }).then(() => true, () => false));
await page.goto(BASE + "/findings", { waitUntil: "networkidle" }); await ready(page);
await page.locator("table").getByRole("link", { name: "beta_reviews_api", exact: true }).click();
check(tag, "flag key link opens detail", await page.waitForURL(/fnd_beta_reviews_api/, { timeout: 8000 }).then(() => true, () => false));

// ---- Evidence correctness for several findings
const detail = async (id) => { await page.goto(`${BASE}/findings/${id}`, { waitUntil: "networkidle" }); await page.getByText("Why it was classified this way").waitFor({ timeout: 10000 }); await settle(page); return (await page.locator("main").innerText()); };
let t = await detail("fnd_legacy_search_v1");
const files = await page.locator("main figure figcaption span[title]").allTextContents();
check(tag, "legacy: 4 files, 9 lines in code panel", files.length === 4 && (await page.locator("main figure tbody tr").count()) === 9, JSON.stringify(files));
check(tag, "legacy: file path + line number shown", files.includes("src/app/api/search/route.ts") && await page.locator("main figure tbody tr").first().locator("td").first().textContent().then(x => x.includes("12")));
check(tag, "legacy: classification shown", t.includes("Potentially stale"));
check(tag, "legacy: confidence shown", t.includes("Medium"));
check(tag, "legacy: cleanup risk shown", /High\s*risk/.test(t), JSON.stringify(t.match(/Cleanup risk[\s\S]{0,40}/)?.[0]));
check(tag, "legacy: reference count shown", /Code references\s*9/.test(t), JSON.stringify(t.match(/Code references[\s\S]{0,20}/)?.[0]));
check(tag, "legacy: disabled-is-not-stale caveat", t.includes("A disabled flag is not automatically stale"));
check(tag, "legacy: 3 signals with weight", (await page.getByText(/^(Strong|Weak) signal$/).count()) === 3);
check(tag, "legacy: 3 limitations incl. incident fallback", t.includes("manual fallback during incidents"));
t = await detail("fnd_beta_reviews_api");
check(tag, "beta: 0 references + dynamic-usage caveat", t.includes("No references were found in this repository.") && t.includes("SDK patterns the scanner does not recognise") && (await page.locator("main figure").count()) === 0);
check(tag, "beta: stays inconclusive, not proposed", t.includes("stays inconclusive") && t.includes("not proposed for cleanup"));
t = await detail("fnd_new_checkout_flow");
check(tag, "checkout: partial refs disclosed (3 of 14)", t.includes("Showing 3 of 14 references"));
t = await detail("fnd_experiment_pricing_ab");
check(tag, "experiment: dynamic key badge + note", (await page.getByText("Dynamic key", { exact: true }).count()) === 2 && t.includes("build the flag key at runtime"));
t = await detail("fnd_maintenance_mode");
check(tag, "maintenance: likely active + disabled caveat", t.includes("Likely active") && t.includes("A disabled flag is not automatically stale") && t.includes("Cleanup is not recommended"));
check(tag, "maintenance: Flagsmith facts", /Enabled in Flagsmith\s*No/.test(t) && t.includes("Global kill switch"));
await page.goto(BASE + "/findings/fnd_does_not_exist", { waitUntil: "networkidle" }); await page.getByText("Finding not found").waitFor({ timeout: 8000 }).catch(() => {});
check(tag, "unknown finding -> not found + back link", await page.getByText("Finding not found").isVisible() && await page.getByRole("link", { name: "Back to findings" }).isVisible());
await page.goto(`${BASE}/findings/fnd_holiday_banner_2025?back=${encodeURIComponent("javascript:alert(1)")}`, { waitUntil: "networkidle" }); await page.getByText("Why it was classified").waitFor();
check(tag, "hostile back param -> safe /findings link", (await page.getByRole("link", { name: "Back to findings" }).getAttribute("href")) === "/findings");

// ---- Safety on list + all details
for (const path of ["/findings", "/findings/fnd_legacy_search_v1", "/findings/fnd_holiday_banner_2025", "/findings/fnd_beta_reviews_api", "/findings/fnd_dark_mode"]) {
  await page.goto(BASE + path, { waitUntil: "networkidle" }); await settle(page); await page.waitForTimeout(600);
  const text = (await page.locator("body").innerText()).toLowerCase();
  const buttons = (await page.getByRole("button").allTextContents()).join("|").toLowerCase();
  check(tag, `safety ${path}`, !text.includes("safe to delete") && !/\b(delete|archive|toggle|disable|enable)\b/.test(buttons) && (await page.getByRole("switch").count()) === 0);
}

// ---- Scan-in-progress and no-scan states
await page.goto(BASE + "/", { waitUntil: "networkidle" }); await page.locator("section[aria-label='Scan summary']").waitFor();
await page.getByRole("main").getByRole("button", { name: "Run scan" }).click(); await page.getByRole("progressbar").waitFor();
await page.locator("aside").getByRole("link", { name: "Findings", exact: true }).click(); await page.waitForURL(BASE + "/findings");
await page.getByText("A scan is in progress").waitFor({ timeout: 8000 }).catch(() => {});
check(tag, "scan running -> in-progress state", await page.getByText("A scan is in progress").isVisible());
await page.screenshot({ path: `${OUT}/scan-running.png` });
await page.waitForTimeout(8500);
await page.getByRole("button", { name: "Check again" }).click();
check(tag, "'Check again' shows the new scan's findings", await ready(page).then(() => true, () => false) && await shown(page) === 10 && !(await page.getByText("scan_demo_001").isVisible()));
await page.evaluate(() => { const s = JSON.parse(localStorage.getItem("flagjanitor.mock.v1")); s.scans = []; localStorage.setItem("flagjanitor.mock.v1", JSON.stringify(s)); });
await page.reload({ waitUntil: "networkidle" });
await page.getByText("No scan has run yet").waitFor({ timeout: 8000 }).catch(() => {});
check(tag, "no scan -> empty state with dashboard link", await page.getByText("No scan has run yet").isVisible() && await page.getByRole("link", { name: "Go to dashboard to run a scan" }).isVisible());
await ctx.close();

// ---- Responsive
for (const [rt, w, h] of [["xl", 1440, 900], ["laptop", 1280, 720], ["lg", 1024, 768], ["tablet", 820, 1180], ["mobile", 390, 844], ["small", 320, 640]]) {
  const c = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 1024, hasTouch: w < 1024 });
  const p = await c.newPage(); watch(p, rt);
  for (const path of ["/", "/findings", "/findings/fnd_legacy_search_v1"]) {
    await p.goto(BASE + path, { waitUntil: "networkidle" });
    await (path === "/findings" ? ready(p) : path === "/" ? p.getByRole("heading", { name: "Flags needing attention" }).waitFor({ timeout: 15000 }).then(() => p.waitForTimeout(1200)) : p.getByText("Why it was classified").waitFor({ timeout: 15000 }));
    await settle(p);
    const ov = await p.evaluate(() => {
      const sc = document.querySelector("main").parentElement;
      const bad = [...document.querySelectorAll("main *")].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > innerWidth + 1 && !e.closest(".overflow-x-auto"); }).map(e => e.tagName + "." + String(e.className).slice(0, 40));
      // Tables must fit their card: no sideways scrolling inside the findings table.
      const tableScroll = [...document.querySelectorAll("main table")].filter(t => t.offsetParent && !t.closest("figure")).map(t => t.parentElement).filter(w => w.scrollWidth > w.clientWidth + 1).map(w => `${w.scrollWidth}>${w.clientWidth}`);
      bad.push(...tableScroll.map(x => "TABLE-SCROLL " + x));
      return { sw: sc.scrollWidth, cw: sc.clientWidth, bad: bad.slice(0, 3) };
    });
    check(rt, `no overflow ${path}`, ov.sw <= ov.cw && ov.bad.length === 0, JSON.stringify(ov));
  }
  await p.goto(BASE + "/findings", { waitUntil: "networkidle" }); await ready(p);
  {
    // Table or stacked rows depending on the card width; click whichever is visible.
    await p.getByRole("link", { name: /^View details for / }).locator("visible=true").first().click();
    check(rt, "row link opens detail", await p.waitForURL(/\/findings\/fnd_/, { timeout: 8000 }).then(() => true, () => false));
  }
  await c.close();
}

await browser.close();
console.log(`\n${pass}/${pass + fail} checks passed`);
const errs = issues.filter(i => i.includes("console") || i.includes("pageerror"));
console.log(`console/page errors: ${errs.length}`); errs.forEach(e => console.log("  " + e));

if (typeof fail !== "undefined" && fail > 0) process.exitCode = 1;
