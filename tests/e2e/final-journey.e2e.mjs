import { fileURLToPath } from "node:url";
// Final integration: Activity page, full demo journey, extra scenarios,
// persistence, accessibility, security, responsive sweep of every route.
import { chromium } from "playwright-core";
const OUT = process.argv[2] ?? fileURLToPath(new URL("./.screenshots", import.meta.url)), BASE = process.env.BASE_URL ?? "http://localhost:3000";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const issues = []; let pass = 0, fail = 0; const T0 = Date.now();
const check = (tag, label, cond, extra = "") => { if (cond) pass++; else fail++; console.log(`${cond ? "PASS" : "FAIL"} [${tag}] (${Math.round((Date.now() - T0) / 1000)}s) ${label} ${extra}`); if (!cond) issues.push(`[${tag}] ${label} ${extra}`); };
const requests = [];
const watch = (page, tag) => {
  page.on("console", m => { if (["error", "warning"].includes(m.type()) && !/status of 404/.test(m.text())) issues.push(`[${tag}] console.${m.type()}: ${m.text().slice(0, 300)}`); });
  page.on("pageerror", e => issues.push(`[${tag}] pageerror: ${e.message}`));
  page.on("request", r => requests.push({ method: r.method(), url: r.url() }));
};
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage(); watch(page, "journey");
const state = (p = page) => p.evaluate(() => JSON.parse(localStorage.getItem("flagjanitor.mock.v1") || "null"));
const vis = loc => loc.locator("visible=true").first();
const activityTypes = async (p = page) => p.locator("main li[data-type]").locator("visible=true").evaluateAll(els => els.map(e => e.getAttribute("data-type")));
const activityReady = async (p = page) => { await p.waitForURL(/\/activity/); await p.locator("p[aria-live=polite]", { hasText: /Showing \d+ of \d+ loaded events/ }).locator("visible=true").first().waitFor({ timeout: 15000 }); await p.waitForTimeout(300); };

// ===================== Activity page (seed state) =====================
await page.goto(BASE + "/activity", { waitUntil: "networkidle" }); await activityReady();
let types = await activityTypes();
check("activity", "seed events shown (5)", types.length === 5, JSON.stringify(types));
const stamps = await page.locator("main li[data-type] time").locator("visible=true").evaluateAll(t => t.map(x => new Date(x.getAttribute("datetime")).getTime()));
check("activity", "newest first by real timestamps", stamps.every((v, i) => !i || stamps[i - 1] >= v));
const firstRow = vis(page.locator("main li[data-type]"));
const fr = await firstRow.innerText();
check("activity", "entry: label + status + description + actor + timestamp", fr.includes("Findings generated") && fr.includes("Info") && fr.includes("10 flags analysed") && fr.includes("by FlagJanitor") && /\w{3} \d+, \d{4}/.test(fr), fr.replace(/\n/g, " | ").slice(0, 160));
check("activity", "repository + demo label shown", await vis(page.getByText("demo-org/storefront-web")).isVisible() && await page.getByText("Demo events").isVisible());
await page.getByRole("button", { name: "Connections", exact: true }).click(); await page.waitForURL(/type=connections/);
types = await activityTypes();
check("activity", "filter Connections (URL + results)", JSON.stringify(types) === '["flagsmith_connected","repo_connected"]' && (await page.getByRole("button", { name: "Connections", exact: true }).getAttribute("aria-pressed")) === "true", JSON.stringify(types));
await page.getByRole("button", { name: "Failures", exact: true }).click(); await page.waitForURL(/type=failures/);
check("activity", "filter Failures -> empty state + 'Show all'", await page.getByText("No failed events").isVisible());
await page.getByRole("button", { name: "Show all events" }).click(); await page.waitForURL(BASE + "/activity");
check("activity", "Show all resets filter", (await activityTypes()).length === 5);
await page.goto(BASE + "/activity?type=scans", { waitUntil: "networkidle" }); await activityReady();
types = await activityTypes();
check("activity", "deep link ?type=scans", types.every(t => ["scan_started", "scan_completed", "scan_failed", "findings_generated"].includes(t)) && types.length === 3, JSON.stringify(types));
await page.goto(BASE + "/activity?type=bogus", { waitUntil: "networkidle" }); await activityReady();
check("activity", "unknown filter value falls back to All", (await activityTypes()).length === 5);

// ===================== Full demo journey (20 steps) =====================
const J = "journey";
// 1-2 dashboard + metrics
await page.goto(BASE + "/", { waitUntil: "networkidle" }); await page.locator("section[aria-label='Scan summary']").waitFor({ timeout: 15000 });
const metric = async l => (await page.locator("section[aria-label='Scan summary'] a", { hasText: l }).locator("span.tabular-nums").textContent()).trim();
check(J, "1-2 dashboard metrics 10/4/4/2", [await metric("Flags scanned"), await metric("Likely active"), await metric("Potentially stale"), await metric("Inconclusive")].join("/") === "10/4/4/2");
// 3 open potentially stale findings
await page.locator("section[aria-label='Scan summary'] a", { hasText: "Potentially stale" }).click();
await page.waitForURL(BASE + "/findings?status=potentially_stale"); await page.locator("p[aria-live=polite]:visible", { hasText: /Showing 4 of 10/ }).waitFor({ timeout: 15000 });
check(J, "3 stale findings listed (4)", true);
// 4 select a stale flag
await vis(page.getByRole("link", { name: "View details for legacy_search_v1" })).click();
await page.waitForURL(/\/findings\/fnd_legacy_search_v1/); await page.getByText("Why it was classified this way").waitFor();
// 5 evidence + limitations
const ev = await page.locator("main").innerText();
check(J, "5 evidence, code refs, limitations, analysis vs scanner labels", ev.includes("Evidence signals") && ev.includes("src/app/api/search/route.ts") && ev.includes("Scanner limitations") && ev.includes("Sample explanation (demo data, not AI output)") && !ev.includes("may be AI-written") && ev.includes("Scanner evidence"));
// 6 generate
await page.getByRole("button", { name: "Generate cleanup proposal" }).click();
await page.waitForURL(/\/proposals\/[^/]+$/, { timeout: 15000 }); await page.locator("section[aria-label^='Changes to']").first().waitFor();
const rev1 = page.url();
// 7 summary
check(J, "7 proposal summary labelled as demo sample text (not AI) + warnings", await page.getByText("Demo summary (sample text)").isVisible() && !(await page.getByText("AI-generated").count()) && await page.getByText("Proposal summary").isVisible() && await page.getByRole("heading", { name: "Warnings" }).isVisible());
// 8 inspect diff file by file
const fileSections = page.locator("main section[aria-label^='Changes to']").locator("visible=true");
check(J, "8 four file diffs with added/removed rows", (await fileSections.count()) === 4 && (await page.locator("main tr.bg-diff-del\\/70").locator("visible=true").count()) > 0);
// 9 exclude one file
const ex = "src/components/search/SearchBox.tsx";
await page.getByRole("checkbox", { name: `Include ${ex}` }).uncheck();
check(J, "9 one file excluded (3 of 4)", (await page.getByTestId("included-count").textContent()).trim() === "3 of 4");
// 10 request revision
await page.getByRole("button", { name: "Request revision" }).click();
await page.getByRole("dialog").getByRole("textbox").fill("Leave SearchBox.tsx untouched in this cleanup");
await page.getByRole("dialog").getByRole("button", { name: "Send revision request" }).click();
await page.waitForURL(u => u.href !== rev1 && /\/proposals\/[^/]+$/.test(u.href), { timeout: 10000 }); await page.locator("section[aria-label^='Changes to']").first().waitFor();
const rev2 = page.url();
// 11 excluded file absent from revision
const rev2Files = await page.locator("main section[aria-label^='Changes to']").locator("visible=true").evaluateAll(s => s.map(x => x.getAttribute("aria-label")));
check(J, "10-11 revision 2 without the excluded file", (await page.locator("main").innerText()).includes("Revision 2") && rev2Files.length === 3 && !rev2Files.some(f => f.includes("SearchBox")), JSON.stringify(rev2Files));
// 12 approve
await page.getByRole("button", { name: "Approve proposal" }).click();
await page.getByRole("dialog").getByRole("button", { name: "Approve 3 files" }).click();
await page.getByText(/^Approved/).first().waitFor({ timeout: 10000 });
check(J, "12 approved, no PR yet", await page.getByText("No pull request has been created").isVisible());
// 13 PR screen
await vis(page.getByRole("link", { name: /^Create pull request$/ })).click();
await page.waitForURL(/pull-request$/); await page.getByText("Pull request details").waitFor();
// 14 approved files
const approvedList = await page.locator("main").getByText("Approved files (3)").locator("xpath=ancestor::section[1]").locator("li span.font-mono").allTextContents();
check(J, "14 exactly 3 approved files, SearchBox absent", approvedList.filter(x => x.includes("/")).length === 3 && !approvedList.some(x => x.includes("SearchBox")));
// 15 edit title/description
await page.getByLabel("Title").fill("chore(flags): remove legacy_search_v1 (demo)");
await page.getByLabel("Description (Markdown)").fill("Removes the legacy v1 search path.\n\nReviewed in FlagJanitor.");
// 16 confirm in demo mode
await page.getByRole("button", { name: "Create pull request" }).click();
const dlgText = await page.getByRole("dialog").innerText();
check(J, "16 confirmation lists repo/base/title/files + demo note", dlgText.includes("demo-org/storefront-web") && dlgText.includes("chore(flags): remove legacy_search_v1 (demo)") && dlgText.includes("Demo mode: no real pull request is created"));
await page.getByRole("dialog").getByRole("button", { name: "Create pull request" }).click();
// 17 success
await page.getByText("Pull request created", { exact: true }).waitFor({ timeout: 10000 });
const succ = await page.locator("main").innerText();
check(J, "17 mock PR success screen, labelled demo", /#\d+ chore\(flags\): remove legacy_search_v1 \(demo\)/.test(succ) && succ.includes("Demo PR, not created on GitHub") && !succ.includes("SearchBox"));
const prNumber = succ.match(/#(\d+)/)[1];
// 18-19 activity order
await page.locator("aside").getByRole("link", { name: "Activity" }).click(); await activityReady();
types = await activityTypes();
const want = ["pr_created", "pr_creation_started", "proposal_approved", "proposal_created", "revision_requested", "proposal_created"];
const seq = []; let from = 0; for (const t of want) { const k = types.indexOf(t, from); seq.push(k); from = k + 1; }
check(J, "18-19 activity shows the journey in order (newest first)", seq.every((k, i) => k >= 0 && (i === 0 || k > seq[i - 1])), JSON.stringify(types.slice(0, 8)));
const prRow = vis(page.locator("main li[data-type='pr_created']"));
check(J, "PR entry: success badge, PR number, links", (await prRow.innerText()).includes("Success") && (await prRow.innerText()).includes(`#${prNumber}`) && await prRow.getByRole("link", { name: "Pull request details" }).isVisible() && await prRow.getByRole("link", { name: /Demo PR link/ }).isVisible());
await prRow.getByRole("link", { name: "legacy_search_v1" }).click();
check(J, "activity flag link opens the finding", await page.waitForURL(/\/findings\/fnd_legacy_search_v1$/, { timeout: 8000 }).then(() => true, () => false));
await page.goBack(); await activityReady();
await vis(page.locator("main li[data-type='pr_created']")).getByRole("link", { name: "Pull request details" }).click();
check(J, "activity PR link opens the PR page", await page.waitForURL(/\/pull-request$/, { timeout: 8000 }).then(() => true, () => false));
// 20 back to dashboard
await page.locator("aside").getByRole("link", { name: "Dashboard" }).click(); await page.waitForURL(BASE + "/");
await page.getByText("Pull request created").locator("visible=true").first().waitFor({ timeout: 10000 }).catch(() => {});
check(J, "20 dashboard reflects the PR in recent activity", await page.getByText("Pull request created").locator("visible=true").first().isVisible());

// ===================== Persistence =====================
await page.goto(rev2, { waitUntil: "networkidle" }); await page.reload({ waitUntil: "networkidle" });
await page.getByText(/Pull request created/).first().waitFor({ timeout: 10000 }).catch(() => {});
check("persist", "reload keeps the proposal + PR state", await page.getByText(/Pull request created/).first().isVisible());
const tab2 = await ctx.newPage(); watch(tab2, "tab2");
await tab2.goto(rev2 + "/pull-request", { waitUntil: "networkidle" });
await tab2.getByText("Pull request created", { exact: true }).waitFor({ timeout: 10000 }).catch(() => {});
check("persist", "proposal/PR link works in a NEW tab (shared demo state)", await tab2.getByText("Pull request created", { exact: true }).isVisible());
await tab2.close();

// ===================== Pagination (now > 25 events) =====================
// TEST FIXTURE: add 30 older events to the mock backend's stored state so the
// log spans more than one page (25). Mock data only; the app is unchanged.
await page.evaluate(() => {
  const k = "flagjanitor.mock.v1"; const s = JSON.parse(localStorage.getItem(k));
  const oldest = new Date(s.activity[s.activity.length - 1].createdAt).getTime();
  for (let i = 1; i <= 30; i++) s.activity.push({ id: "evt_fixture_" + i, type: "scan_completed", message: "Fixture scan " + i, actor: "FlagJanitor", createdAt: new Date(oldest - i * 3600_000).toISOString() });
  localStorage.setItem(k, JSON.stringify(s));
});
await page.goto(BASE + "/activity", { waitUntil: "networkidle" }); await page.reload({ waitUntil: "networkidle" }); await activityReady();
const before = (await activityTypes()).length;
const loadOlder = page.getByRole("button", { name: "Load older events" });
const total = (await state()).activity.length;
if (total > 25) {
  check("activity", "first page = 25 events + 'Load older'", before === 25 && await loadOlder.isVisible(), `before=${before} total=${total}`);
  await loadOlder.click(); await page.waitForTimeout(1200);
  const afterIds = await page.locator("main li[data-type]").locator("visible=true").count();
  check("activity", "older events appended, no duplicates", afterIds === Math.min(total, 50));
} else check("activity", "pagination (needs >25 events)", false, `only ${total}`);

// ===================== Other scenarios =====================
for (const [id, label] of [["fnd_beta_reviews_api", "inconclusive"], ["fnd_dark_mode", "likely active"]]) {
  await page.goto(`${BASE}/findings/${id}`, { waitUntil: "networkidle" }); await page.getByText("Why it was classified this way").waitFor();
  check("scenario", `${label}: no proposal action, explanation shown`, (await page.getByRole("button", { name: /Generate/ }).count()) === 0 && await page.getByText(/Cleanup proposals are not offered/).isVisible());
}
await page.goto(`${BASE}/findings/fnd_onboarding_tooltips_v2`, { waitUntil: "networkidle" });
await page.getByRole("button", { name: "Generate cleanup proposal" }).click();
await page.getByText("No proposal was generated").waitFor({ timeout: 8000 }).catch(() => {});
check("scenario", "failed proposal generation: error + Retry", await page.getByText("No proposal was generated").isVisible() && await page.locator("main").getByRole("button", { name: "Retry" }).isVisible());
await page.locator("main").getByRole("button", { name: "Retry" }).click();
await page.waitForTimeout(1200);
check("scenario", "retry re-asks the backend (still refused honestly, no fake proposal)", await page.getByText("No proposal was generated").isVisible() && page.url().endsWith("fnd_onboarding_tooltips_v2"));
// failed PR + retry on promo
await page.goto(`${BASE}/findings/fnd_promo_free_shipping_q3`, { waitUntil: "networkidle" });
await page.getByRole("button", { name: "Generate cleanup proposal" }).click();
await page.waitForURL(/\/proposals\/[^/]+$/); await page.locator("section[aria-label^='Changes to']").first().waitFor();
check("scenario", "before/after sample file shown", await page.getByText("Computed from the before/after file contents supplied by the backend.").isVisible());
await page.getByRole("button", { name: "Approve proposal" }).click(); await page.getByRole("dialog").getByRole("button", { name: /^Approve/ }).click();
await vis(page.getByRole("link", { name: /^Create pull request$/ })).click(); await page.waitForURL(/pull-request$/); await page.getByText("Pull request details").waitFor();
await page.evaluate(() => sessionStorage.setItem("flagjanitor.mock.failNextPr", "github_auth_expired"));
await page.getByRole("button", { name: "Create pull request" }).click();
await page.getByRole("dialog").getByRole("button", { name: "Create pull request" }).click();
await page.getByRole("dialog").getByText("GitHub credentials have expired").waitFor({ timeout: 8000 });
check("scenario", "failed PR: guidance shown, token redacted", !(await page.getByRole("dialog").innerText()).includes("ghp_"));
await page.getByRole("dialog").getByRole("button", { name: "Try again" }).click();
await page.getByText("Pull request created", { exact: true }).waitFor({ timeout: 10000 });
check("scenario", "PR retry succeeds", true);
await page.goto(BASE + "/activity?type=failures", { waitUntil: "networkidle" }); await activityReady();
types = await activityTypes();
check("activity", "Failures filter shows the PR failure (redacted)", JSON.stringify(types) === '["pr_creation_failed"]' && !(await page.locator("main").innerText()).includes("ghp_") && (await vis(page.locator("main li[data-type]")).innerText()).includes("Failed"));
await page.goto(BASE + "/no/such/route", { waitUntil: "networkidle" });
check("scenario", "unknown route -> 404 inside the shell", await page.getByText("Page not found").isVisible() && await page.locator("aside").isVisible());

// ===================== Accessibility =====================
await page.goto(BASE + "/", { waitUntil: "networkidle" });
await page.keyboard.press("Tab");
const skip = page.getByRole("link", { name: "Skip to content" });
check("a11y", "skip link is first focus and visible on focus", await skip.evaluate(e => e === document.activeElement) && await skip.isVisible());
await page.keyboard.press("Enter"); await page.waitForTimeout(300);
check("a11y", "skip link moves focus to main", await page.evaluate(() => document.activeElement?.id === "main-content"));
const unlabeled = await page.evaluate(() => [...document.querySelectorAll("button, a[href], input, select, textarea")].filter(e => e.offsetParent && !(e.getAttribute("aria-label") || e.textContent.trim() || e.labels?.length || e.getAttribute("title"))).map(e => e.outerHTML.slice(0, 80)));
check("a11y", "every visible control has an accessible name", unlabeled.length === 0, JSON.stringify(unlabeled.slice(0, 3)));

// ===================== Security =====================
const routes = ["/", "/findings", "/findings/fnd_legacy_search_v1", "/flags", rev2.replace(BASE, ""), rev2.replace(BASE, "") + "/pull-request", "/pull-requests", "/activity", "/settings"];
for (const r of routes) {
  await page.goto(BASE + r, { waitUntil: "networkidle" }); await page.waitForTimeout(700);
  const text = (await page.locator("body").innerText()).toLowerCase();
  const controls = ((await page.getByRole("button").allTextContents()).join("|") + "|" + (await page.getByRole("link").allTextContents()).join("|")).toLowerCase();
  check("security", `no unsafe controls/wording on ${r}`, !text.includes("safe to delete") && !/\b(merge|delete flag|archive|toggle|apply changes|run code|execute)\b/.test(controls) && !/ghp_|github_pat_/.test(text) && (await page.getByRole("switch").count()) === 0);
}
const storage = await page.evaluate(() => JSON.stringify({ ...sessionStorage }) + JSON.stringify({ ...localStorage }));
check("security", "no tokens in browser storage", !/ghp_[A-Za-z0-9]{20,}|github_pat_|bearer\s+\w{8,}/i.test(storage));
const writes = requests.filter(r => r.method !== "GET" && r.method !== "HEAD");
check("security", "demo mode sent nothing outside the browser (no writes, no external hosts)", writes.length === 0 && !requests.some(r => !r.url.startsWith(BASE) && !r.url.startsWith("data:")), JSON.stringify(writes.slice(0, 2)));

// ===================== Responsive sweep: every route x 6 widths =====================
for (const w of [1440, 1280, 1024, 768, 390, 320]) {
  await page.setViewportSize({ width: w, height: w <= 390 ? 800 : 900 });
  for (const r of [...routes, "/findings?status=inconclusive", "/no/such/route"]) {
    await page.goto(BASE + r, { waitUntil: "networkidle" }); await page.waitForTimeout(600);
    const m = await page.evaluate(() => {
      const sc = document.querySelector("main")?.parentElement;
      const bad = [...document.querySelectorAll("main *")].filter(e => { const b = e.getBoundingClientRect(); return b.width > 0 && b.right > innerWidth + 1 && !e.closest(".overflow-x-auto"); }).map(e => e.tagName + "." + String(e.className).slice(0, 40));
      const tableScroll = [...document.querySelectorAll("main table")].filter(t => t.offsetParent && !t.closest("figure, section[aria-label^='Changes to']")).map(t => t.parentElement).filter(x => x.scrollWidth > x.clientWidth + 1).length;
      return { pageScroll: sc ? sc.scrollWidth - sc.clientWidth : -1, doc: document.scrollingElement.scrollHeight - innerHeight, docX: document.scrollingElement.scrollWidth - innerWidth, bad: bad.slice(0, 2), tableScroll };
    });
    check(`w${w}`, `${r}`, m.pageScroll <= 0 && m.doc <= 0 && m.docX <= 0 && m.bad.length === 0 && m.tableScroll === 0, JSON.stringify(m));
  }
  // a dialog at this width
  await page.goto(BASE + rev2.replace(BASE, "") + "/pull-request", { waitUntil: "networkidle" }); await page.waitForTimeout(500);
  if (w <= 390) { await page.getByRole("button", { name: "Open navigation" }).click(); const d = await page.getByRole("dialog", { name: "Navigation" }).boundingBox(); check(`w${w}`, "mobile navigation drawer opens and fits", !!d && d.width <= w); await page.keyboard.press("Escape"); }
}
await page.setViewportSize({ width: 1440, height: 900 });
await page.goto(BASE + "/activity", { waitUntil: "networkidle" }); await activityReady(); await page.screenshot({ path: `${OUT}/f-activity.png` });
await page.setViewportSize({ width: 390, height: 844 }); await page.reload({ waitUntil: "networkidle" }); await activityReady(); await page.screenshot({ path: `${OUT}/f-activity-m.png` });

await browser.close();
console.log(`\n${pass}/${pass + fail} checks passed`);
const errs = issues.filter(i => i.includes("console") || i.includes("pageerror"));
console.log(`console/page errors: ${errs.length}`); errs.forEach(e => console.log("  " + e));

if (typeof fail !== "undefined" && fail > 0) process.exitCode = 1;
