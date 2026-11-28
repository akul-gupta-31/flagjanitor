import { fileURLToPath } from "node:url";
// Redesign verification: shell, navigation, selectors, drawer, dashboard, safety, responsive.
import { chromium } from "playwright-core";
const OUT = process.argv[2] ?? fileURLToPath(new URL("./.screenshots", import.meta.url)), BASE = process.env.BASE_URL ?? "http://localhost:3000";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const issues = []; let pass = 0, fail = 0;
const check = (tag, label, cond, extra = "") => { if (cond) pass++; else fail++; console.log(`${cond ? "PASS" : "FAIL"} [${tag}] ${label} ${extra}`); if (!cond) issues.push(`[${tag}] ${label} ${extra}`); };
const watch = (page, tag) => {
  page.on("console", m => { if (["error", "warning"].includes(m.type()) && !/status of 404/.test(m.text())) issues.push(`[${tag}] console.${m.type()}: ${m.text().slice(0, 300)}`); });
  page.on("pageerror", e => issues.push(`[${tag}] pageerror: ${e.message}`));
};
const SUMMARY = "section[aria-label='Scan summary']";
const ROUTES = [["/", "Dashboard"], ["/findings", "Findings"], ["/flags", "Feature Flags"], ["/pull-requests", "Pull Requests"], ["/activity", "Activity"], ["/settings", "Settings"]];
const metric = async (page, label) => {
  const card = page.locator(`${SUMMARY} a`, { hasText: label });
  return { value: (await card.locator("span.tabular-nums").textContent())?.trim(), detail: (await card.locator("span").last().textContent())?.trim() };
};
const ready = async page => { await page.locator(SUMMARY).waitFor({ timeout: 15000 }); await page.getByRole("heading", { name: "Flags needing attention" }).waitFor(); await page.waitForTimeout(800); };
const runBtn = page => page.getByRole("main").getByRole("button", { name: /Run scan|Scanning|Starting/ });

// ---------------- Desktop ----------------
{
  const tag = "desktop";
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage(); watch(page, tag);
  await page.goto(BASE + "/", { waitUntil: "networkidle" }); await ready(page);

  // Shell
  const navLabels = await page.locator("aside a[href]").allTextContents();
  check(tag, "sidebar has the 6 required items", ["Dashboard", "Findings", "Feature Flags", "Pull Requests", "Activity", "Settings"].every(l => navLabels.some(t => t.trim() === l)), JSON.stringify(navLabels.map(t => t.trim())));
  check(tag, "logo + name in sidebar header", await page.locator("aside").getByRole("link", { name: "FlagJanitor home" }).isVisible());
  for (const name of ["Organization: demo-org", "Repository: storefront-web", "Flagsmith: Storefront (demo) · Production"]) {
    check(tag, `top bar selector '${name}'`, await page.getByRole("button", { name }).isVisible());
  }
  check(tag, "demo banner + 'Demo data' chip", await page.getByText("Demo mode").isVisible() && await page.locator("header").getByText("Demo data", { exact: true }).isVisible());

  // Selector menu behaviour
  const repoBtn = page.getByRole("button", { name: /^Repository:/ });
  await repoBtn.click();
  check(tag, "selector opens (aria-expanded)", (await repoBtn.getAttribute("aria-expanded")) === "true" && await page.getByText("Only one repository is connected").isVisible());
  check(tag, "selector states demo data", await page.getByText("This is demo connection data.").isVisible());
  await page.mouse.click(900, 600);
  check(tag, "selector closes on outside click", (await repoBtn.getAttribute("aria-expanded")) === "false");
  await page.getByRole("button", { name: /^Flagsmith:/ }).click();
  await page.keyboard.press("Escape");
  check(tag, "selector closes on Escape", !(await page.getByText("Only one Flagsmith project is connected").isVisible()));
  await page.getByRole("button", { name: /^Organization:/ }).click();
  await page.getByRole("link", { name: "Connection settings" }).click();
  check(tag, "selector 'Connection settings' -> /settings", await page.waitForURL(BASE + "/settings", { timeout: 8000 }).then(() => true, () => false));
  check(tag, "settings shows connection cards + API mode", await page.getByText("GitHub repository", { exact: true }).isVisible() && await page.getByText("Demo data (mock)").isVisible());

  // Navigation + active state on every route
  for (const [path, label] of ROUTES) {
    await page.locator("aside").getByRole("link", { name: label, exact: true }).click();
    const ok = await page.waitForURL(BASE + path, { timeout: 8000 }).then(() => true, () => false);
    const active = await page.locator('aside [aria-current="page"]').allTextContents();
    const h1 = await page.locator("main h1:visible").allTextContents();
    check(tag, `nav -> ${label}`, ok && active.length === 1 && active[0].trim() === label && h1.length === 1 && h1[0].endsWith(label), `active=${JSON.stringify(active)} h1=${JSON.stringify(h1)}`);
  }

  // Dashboard data
  await page.locator("aside").getByRole("link", { name: "Dashboard", exact: true }).click(); await page.waitForURL(BASE + "/"); await ready(page);
  const m = { total: await metric(page, "Flags scanned"), active: await metric(page, "Likely active"), stale: await metric(page, "Potentially stale"), inc: await metric(page, "Inconclusive") };
  check(tag, "metric values 10/4/4/2", [m.total.value, m.active.value, m.stale.value, m.inc.value].join("/") === "10/4/4/2");
  check(tag, "metric details derived from data", m.total.detail === "67 code references found" && m.active.detail === "40% of scanned flags" && m.stale.detail.startsWith("1 high cleanup risk") && m.inc.detail.includes("1 with no references"), JSON.stringify(m));
  const bar = page.locator("[role=img][aria-label*='Likely active']");
  check(tag, "status breakdown bar with 3 labelled segments", await bar.isVisible() && (await bar.locator("div").count()) === 3, await bar.getAttribute("aria-label"));
  check(tag, "segments have colour + tooltip", (await bar.locator("div").first().evaluate(e => getComputedStyle(e).backgroundColor)) === "rgb(16, 185, 129)" && (await bar.locator("div").first().getAttribute("title")).includes("4 of 10"));
  check(tag, "recent scans shows seed scan 'took 9s'", await page.getByText("took 9s").first().isVisible());
  const rowsKeys = await page.locator("table:visible tbody tr td:first-child").allTextContents();
  check(tag, "flags table: 6 rows, prioritised order", JSON.stringify(rowsKeys) === JSON.stringify(["legacy_search_v1", "onboarding_tooltips_v2", "holiday_banner_2025", "promo_free_shipping_q3", "experiment_pricing_ab", "beta_reviews_api"]), JSON.stringify(rowsKeys));
  check(tag, "table headers", JSON.stringify((await page.locator("table:visible thead th").allTextContents()).slice(0, 5)) === '["Flag key","Classification","Confidence","References","Cleanup risk"]');
  check(tag, "recent activity shows <=6 events", (await page.locator("main ol").last().locator("> li").count()) <= 6);
  await page.screenshot({ path: `${OUT}/v-desktop.png` });

  // Scan flow
  const scansBefore = await page.locator("text=/took \\d+s/").count();
  const btn = runBtn(page);
  await btn.click(); await btn.click({ force: true, timeout: 800 }).catch(() => {}); await btn.click({ force: true, timeout: 800 }).catch(() => {});
  await page.getByRole("progressbar").waitFor({ timeout: 5000 });
  const st = await page.evaluate(() => JSON.parse(localStorage.getItem("flagjanitor.mock.v1")));
  check(tag, "duplicate clicks -> exactly one new scan", st.scans.length === 2, `scans=${st.scans.length}`);
  check(tag, "button disabled while scanning", await btn.isDisabled());
  const p1 = Number(await page.getByRole("progressbar").getAttribute("aria-valuenow")); await page.waitForTimeout(2200);
  const p2 = Number(await page.getByRole("progressbar").getAttribute("aria-valuenow"));
  check(tag, "progress advances", p2 > p1, `${p1}->${p2}`);
  check(tag, "metrics dimmed + note while scanning", await page.getByText(/Showing the previous scan.s results/).isVisible());
  await page.getByRole("progressbar").waitFor({ state: "detached", timeout: 15000 }); await page.waitForTimeout(1500);
  check(tag, "status line refreshed", /just now|second/.test(await page.getByText("Last scan completed").textContent()));
  const history = await page.locator("text=/took \\d+s/").allTextContents();
  check(tag, "scan history gained the new scan", history.length > scansBefore, JSON.stringify(history));
  check(tag, "new scan duration consistent (took 8s)", history.includes("took 8s"), JSON.stringify(history));
  const top = await page.locator("main ol").last().locator("> li p.font-medium").allTextContents();
  check(tag, "activity refreshed after scan", top.slice(0, 3).includes("Scan completed") && top.slice(0, 3).includes("Findings generated"), JSON.stringify(top.slice(0, 3)));
  check(tag, "button re-enabled", await btn.isEnabled());

  // Links
  await page.getByRole("link", { name: "View details for legacy_search_v1" }).locator("visible=true").click();
  check(tag, "Inspect -> finding page for that flag", await page.waitForURL(/\/findings\/fnd_legacy_search_v1$/, { timeout: 8000 }).then(() => true, () => false) && (await page.locator("main h1:visible").textContent()) === "legacy_search_v1");
  check(tag, "finding page shows status + risk + rationale", await page.locator("main").getByText("Potentially stale").first().isVisible() && await page.locator("main").getByText("High risk").first().isVisible() && await page.getByText("Why it was classified this way").isVisible());
  check(tag, "sidebar keeps Findings active on detail page", (await page.locator('aside [aria-current="page"]').textContent()).trim() === "Findings");
  await page.goto(BASE + "/findings/does_not_exist", { waitUntil: "networkidle" }); await page.getByText("Finding not found").waitFor({ timeout: 8000 }).catch(() => {});
  check(tag, "unknown finding -> 'Finding not found'", await page.getByText("Finding not found").isVisible());
  for (const [name, url] of [["View all findings", "/findings"], ["View all activity", "/activity"]]) {
    await page.locator("aside").getByRole("link", { name: "Dashboard", exact: true }).click(); await page.waitForURL(BASE + "/"); await ready(page);
    await page.getByRole("link", { name, exact: true }).click();
    check(tag, `'${name}' link`, await page.waitForURL(BASE + url, { timeout: 8000 }).then(() => true, () => false));
  }
  await page.locator("aside").getByRole("link", { name: "Dashboard", exact: true }).click(); await page.waitForURL(BASE + "/"); await ready(page);
  await page.locator(`${SUMMARY} a`, { hasText: "Potentially stale" }).click();
  check(tag, "stale metric card -> /findings?status=potentially_stale", await page.waitForURL(BASE + "/findings?status=potentially_stale", { timeout: 8000 }).then(() => true, () => false));

  // Safety: across every page
  for (const [path] of [...ROUTES, ["/findings/fnd_holiday_banner_2025"]]) {
    await page.goto(BASE + path, { waitUntil: "networkidle" }); await page.waitForTimeout(700);
    const text = (await page.locator("body").innerText()).toLowerCase();
    const buttons = (await page.getByRole("button").allTextContents()).join(" | ").toLowerCase();
    check(tag, `safety on ${path}`, !text.includes("safe to delete") && !/\b(delete|archive|toggle|disable flag|enable flag)\b/.test(buttons) && (await page.getByRole("switch").count()) === 0 && (await page.locator("input[type=checkbox]").count()) === 0, buttons.slice(0, 120));
  }
  await page.goto(BASE + "/nope"); check(tag, "404 inside shell", await page.getByText("Page not found").isVisible() && await page.locator("aside").isVisible());
  await ctx.close();
}

// ---------------- Responsive + mobile drawer ----------------
for (const [tag, w, h, mobile] of [["laptop", 1280, 720, false], ["lg", 1024, 768, false], ["tablet", 820, 1180, true], ["mobile", 390, 844, true], ["small", 320, 640, true]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: mobile, hasTouch: mobile });
  const page = await ctx.newPage(); watch(page, tag);
  await page.goto(BASE + "/", { waitUntil: "networkidle" }); await ready(page);
  const ov = await page.evaluate(() => {
    const sc = document.querySelector("main").parentElement;
    const bad = [...document.querySelectorAll("main *")].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > innerWidth + 1 && !e.closest("table"); }).map(e => e.tagName + "." + String(e.className).slice(0, 50));
    return { sw: sc.scrollWidth, cw: sc.clientWidth, bad: bad.slice(0, 3), doc: document.documentElement.scrollWidth, win: innerWidth };
  });
  check(tag, "no horizontal overflow", ov.sw <= ov.cw && ov.bad.length === 0 && ov.doc <= ov.win, JSON.stringify(ov));
  check(tag, "Run scan visible", await runBtn(page).isVisible());
  const desktop = w >= 1024;
  check(tag, desktop ? "sidebar + top bar selectors visible" : "sidebar hidden, menu button shown",
    desktop ? await page.locator("aside").isVisible() && await page.getByRole("button", { name: /^Repository:/ }).isVisible()
            : !(await page.locator("aside").isVisible()) && await page.getByRole("button", { name: "Open navigation" }).isVisible());
  await page.screenshot({ path: `${OUT}/v-${tag}.png` });
  if (!desktop) {
    const open = page.getByRole("button", { name: "Open navigation" });
    await open.click();
    const dlg = page.getByRole("dialog", { name: "Navigation" });
    check(tag, "drawer opens with all 6 items + context", await dlg.isVisible() && (await dlg.getByRole("link").allTextContents()).filter(t => ["Dashboard", "Findings", "Feature Flags", "Pull Requests", "Activity", "Settings"].includes(t.trim())).length === 6 && await dlg.getByText("storefront-web").isVisible());
    check(tag, "focus moves into drawer", await page.evaluate(() => document.activeElement?.getAttribute("aria-label")) === "Close navigation");
    await page.screenshot({ path: `${OUT}/v-${tag}-drawer.png` });
    await dlg.getByRole("link", { name: "Activity" }).click();
    check(tag, "drawer link navigates and closes", await page.waitForURL(BASE + "/activity", { timeout: 8000 }).then(() => true, () => false) && !(await dlg.isVisible()));
    await open.click(); await page.keyboard.press("Escape");
    check(tag, "drawer closes on Escape, focus returns", !(await dlg.isVisible()) && await page.evaluate(() => document.activeElement?.getAttribute("aria-label")) === "Open navigation");
    await open.click(); await page.mouse.click(w - 10, h / 2);
    check(tag, "drawer closes on backdrop click", !(await dlg.isVisible()));
  }
  await ctx.close();
}

await browser.close();
console.log(`\n${pass}/${pass + fail} checks passed`);
const errs = issues.filter(i => i.includes("console") || i.includes("pageerror"));
console.log(`console/page errors: ${errs.length}`); errs.forEach(e => console.log("  " + e));

if (typeof fail !== "undefined" && fail > 0) process.exitCode = 1;
