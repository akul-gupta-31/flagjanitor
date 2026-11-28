import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
const OUT = process.argv[2] ?? fileURLToPath(new URL("./.screenshots", import.meta.url)), BASE = process.env.BASE_URL ?? "http://localhost:3000";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const issues = []; let pass = 0, fail = 0;
const check = (tag, label, cond, extra = "") => { if (cond) pass++; else fail++; console.log(`${cond ? "PASS" : "FAIL"} [${tag}] ${label} ${extra}`); if (!cond) issues.push(`[${tag}] ${label} ${extra}`); };
const watch = (page, tag) => {
  page.on("console", m => { if (["error", "warning"].includes(m.type())) issues.push(`[${tag}] console.${m.type()}: ${m.text().slice(0, 300)}`); });
  page.on("pageerror", e => issues.push(`[${tag}] pageerror: ${e.message}`));
};
const mockState = page => page.evaluate(() => JSON.parse(localStorage.getItem("flagjanitor.mock.v1") || "null"));
const SUMMARY = "section[aria-label='Scan summary']";
const tileValue = async (page, label) => (await page.locator(`${SUMMARY} a`, { hasText: label }).locator("span.tabular-nums").textContent())?.trim();
const runBtn = page => page.getByRole("main").getByRole("button", { name: /Run scan|Scanning|Starting/ });
const lastScanText = page => page.getByText("Last scan completed").textContent();
const go = async (page, name, url) => { await page.locator("aside nav").getByRole("link", { name }).click(); await page.waitForURL(BASE + url); };

// ---------- Desktop: summary, scan flow, refresh ----------
{
  const tag = "desktop";
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage(); watch(page, tag);
  await page.goto(BASE + "/", { waitUntil: "networkidle" });
  await page.locator(SUMMARY).waitFor({ timeout: 15000 });
  const vals = [await tileValue(page, "Flags scanned"), await tileValue(page, "Likely active"), await tileValue(page, "Potentially stale"), await tileValue(page, "Inconclusive")];
  check(tag, "tile values 10/4/4/2", JSON.stringify(vals) === '["10","4","4","2"]', JSON.stringify(vals));
  check(tag, "last scan time shown", await page.getByText("Last scan completed").isVisible(), await lastScanText(page));
  check(tag, "header names repo + project + env", /demo-org\/storefront-web.*Storefront \(demo\).*Production/.test(await page.locator("main p").first().textContent()));
  await page.getByText("Findings generated").first().waitFor({ timeout: 8000 });
  const evCount = await page.locator("main ol").last().locator("> li").count();
  check(tag, "recent activity shows 1-6 events", evCount > 0 && evCount <= 6, `${evCount}`);
  check(tag, "connection context present (top bar)", await page.getByRole("button", { name: /^Repository: storefront-web/ }).isVisible() && await page.getByRole("button", { name: /^Flagsmith: Storefront/ }).isVisible());
  await page.screenshot({ path: `${OUT}/desktop-idle.png` });

  const before = (await mockState(page))?.scans.length ?? 1;
  const btn = runBtn(page);
  check(tag, "Run scan enabled when idle", await btn.isEnabled());
  // Rapid triple click: must create exactly one scan.
  await btn.click();
  await btn.click({ force: true, timeout: 1000 }).catch(() => {});
  await btn.click({ force: true, timeout: 1000 }).catch(() => {});
  await page.getByRole("progressbar").waitFor({ timeout: 5000 });
  check(tag, "button disabled while scanning", await btn.isDisabled(), await btn.textContent());
  const afterStart = (await mockState(page)).scans.length;
  check(tag, "duplicate clicks create exactly one scan", afterStart === before + 1, `${before} -> ${afterStart}`);
  const v1 = Number(await page.getByRole("progressbar").getAttribute("aria-valuenow"));
  await page.waitForTimeout(2500);
  const v2 = Number(await page.getByRole("progressbar").getAttribute("aria-valuenow"));
  check(tag, "progress advances", v2 > v1, `${v1}% -> ${v2}%`);
  check(tag, "current step shown", await page.getByText(/Fetching|Searching|Collecting|Classifying/).first().isVisible());
  check(tag, "elapsed time shown", await page.getByText(/Elapsed \d+s/).isVisible());
  check(tag, "previous results kept while scanning", await page.getByText(/Showing the previous scan.s results/).isVisible() && await tileValue(page, "Flags scanned") === "10");
  check(tag, "'Scan started' in recent activity", await page.locator("main ol").getByText("Scan started").first().isVisible());
  await page.screenshot({ path: `${OUT}/desktop-scanning.png` });

  await page.getByRole("progressbar").waitFor({ state: "detached", timeout: 15000 }).catch(() => {});
  const lastText = await lastScanText(page);
  check(tag, "status refreshed to 'just now' after completion", /just now|second/.test(lastText), lastText);
  check(tag, "button re-enabled after completion", await btn.isEnabled() && (await btn.textContent()).includes("Run scan"));
  await page.waitForTimeout(1200);
  const top = await page.locator("main ol").last().locator("> li p.font-medium").allTextContents();
  check(tag, "activity refreshed with completion events", top.slice(0, 3).includes("Scan completed") && top.slice(0, 3).includes("Findings generated"), JSON.stringify(top.slice(0, 4)));
  check(tag, "scan stored as completed", (await mockState(page)).scans.at(-1).status === "completed");
  check(tag, "summary reloaded for new scan", await tileValue(page, "Flags scanned") === "10" && !(await page.getByText(/Showing the previous scan.s results/).isVisible()));
  await page.screenshot({ path: `${OUT}/desktop-after-scan.png` });

  // Navigate away mid-scan and come back.
  await btn.click(); await page.getByRole("progressbar").waitFor();
  await go(page, "Findings", "/findings");
  await page.waitForTimeout(1500);
  await go(page, "Dashboard", "/");
  const stillRunning = await page.getByRole("progressbar").isVisible();
  check(tag, "scan still tracked after navigating away and back", stillRunning || /just now|second/.test(await lastScanText(page)), `progress visible=${stillRunning}`);
  await page.getByRole("progressbar").waitFor({ state: "detached", timeout: 15000 }).catch(() => {});
  check(tag, "scan completes after returning", /just now|second/.test(await lastScanText(page)));
  const visibleH1 = await page.locator("main h1:visible").allTextContents();
  check(tag, "only dashboard heading visible", JSON.stringify(visibleH1) === '["Dashboard"]', JSON.stringify(visibleH1));

  // Links.
  for (const [name, url] of [["Potentially stale", "/findings?status=potentially_stale"], ["View all findings", "/findings"], ["View all activity", "/activity"]]) {
    await go(page, "Dashboard", "/");
    await page.locator(SUMMARY).waitFor();
    if (name === "Potentially stale") await page.locator(`${SUMMARY} a`, { hasText: name }).click();
    else await page.locator("main").getByRole("link", { name, exact: true }).click();
    check(tag, `quick link: ${name}`, await page.waitForURL(BASE + url, { timeout: 8000 }).then(() => true, () => false), page.url().replace(BASE, ""));
  }
  await go(page, "Dashboard", "/");
  await page.locator(`${SUMMARY} a`, { hasText: "Inconclusive" }).click();
  check(tag, "tile link: Inconclusive", await page.waitForURL(BASE + "/findings?status=inconclusive", { timeout: 8000 }).then(() => true, () => false));
  await go(page, "Dashboard", "/");
  await page.locator("main").getByRole("link", { name: "View all activity", exact: true }).click();
  check(tag, "recent activity 'View all' -> /activity", await page.waitForURL(BASE + "/activity", { timeout: 8000 }).then(() => true, () => false));
  // Phase 2 regressions.
  check(tag, "demo banner still visible", await page.getByText("Demo mode").isVisible());
  check(tag, "top bar repo selector", await page.getByRole("button", { name: /^Repository: storefront-web/ }).isVisible());
  await page.goto(BASE + "/nope");
  check(tag, "404 still works", await page.getByText("Page not found").isVisible());
  await ctx.close();
}

// ---------- Empty state (no scans, no activity) ----------
{
  const tag = "empty";
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage(); watch(page, tag);
  await page.goto(BASE + "/", { waitUntil: "networkidle" });
  await page.locator(SUMMARY).waitFor();
  await runBtn(page).click(); await page.getByRole("progressbar").waitFor(); await page.evaluate(() => { const s = JSON.parse(localStorage.getItem("flagjanitor.mock.v1")); s.scans = []; s.activity = []; localStorage.setItem("flagjanitor.mock.v1", JSON.stringify(s)); });
  await page.reload({ waitUntil: "networkidle" });
  await page.getByText("No scan results yet").waitFor({ timeout: 8000 }).catch(() => {});
  check(tag, "no-scan empty state", await page.getByText("No scan results yet").isVisible());
  check(tag, "'No scans have run yet' line", await page.getByText("No scans have run yet.").isVisible());
  await page.getByText("No activity yet").waitFor({ timeout: 5000 }).catch(() => {});
  check(tag, "activity empty state", await page.getByText("No activity yet").isVisible());
  await page.screenshot({ path: `${OUT}/empty.png` });
  await page.getByRole("button", { name: "Run first scan" }).click();
  await page.getByRole("progressbar").waitFor({ timeout: 5000 });
  check(tag, "first-scan waiting message", await page.getByText("Results will appear when the scan completes").isVisible());
  await page.screenshot({ path: `${OUT}/empty-first-scan.png` });
  await page.getByRole("progressbar").waitFor({ state: "detached", timeout: 15000 });
  await page.locator(SUMMARY).waitFor({ timeout: 8000 }).catch(() => {});
  check(tag, "summary appears after first scan", await tileValue(page, "Flags scanned") === "10");
  await ctx.close();
}

// ---------- Responsive ----------
for (const [tag, w, h] of [["tablet", 820, 1180], ["mobile", 390, 844], ["small", 320, 640]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage(); watch(page, tag);
  await page.goto(BASE + "/", { waitUntil: "networkidle" });
  await page.locator(SUMMARY).waitFor();
  await page.getByText("Findings generated").first().waitFor({ timeout: 8000 }).catch(() => {});
  const m = await page.evaluate(() => {
    const sc = document.querySelector("main").parentElement;
    const over = [...document.querySelectorAll("main *")].filter(e => e.getBoundingClientRect().right > innerWidth + 1).map(e => e.tagName + "." + String(e.className).slice(0, 40));
    return { sw: sc.scrollWidth, cw: sc.clientWidth, over: over.slice(0, 3) };
  });
  check(tag, "no horizontal overflow", m.sw <= m.cw && m.over.length === 0, JSON.stringify(m));
  check(tag, "Run scan button visible", await runBtn(page).isVisible());
  const cols = await page.locator(`${SUMMARY} > div`).evaluate(e => getComputedStyle(e).gridTemplateColumns.split(" ").length);
  check(tag, "tiles in 2 columns", cols === 2, `${cols}`);
  await page.screenshot({ path: `${OUT}/${tag}-top.png` });
  await page.evaluate(() => { document.querySelector("main").parentElement.scrollTop = 99999; });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/${tag}-bottom.png` });
  if (tag === "mobile") {
    await page.evaluate(() => { document.querySelector("main").parentElement.scrollTop = 0; });
    await runBtn(page).click(); await page.getByRole("progressbar").waitFor();
    await page.screenshot({ path: `${OUT}/mobile-scanning.png` });
    await page.getByRole("progressbar").waitFor({ state: "detached", timeout: 15000 });
    check(tag, "scan completes on mobile", /just now|second/.test(await lastScanText(page)));
  }
  await ctx.close();
}

await browser.close();
console.log(`\n${pass}/${pass + fail} checks passed`);
const other = issues.filter(i => i.includes("console") || i.includes("pageerror"));
console.log(`console/page errors: ${other.length}`); other.forEach(i => console.log("  " + i));

if (typeof fail !== "undefined" && fail > 0) process.exitCode = 1;
