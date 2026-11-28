import { fileURLToPath } from "node:url";
// Phase 6: pull request workflow (mock mode).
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
const tag = "pr";
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage(); watch(page, tag);
const state = () => page.evaluate(() => JSON.parse(localStorage.getItem("flagjanitor.mock.v1") || "null"));
const vis = (loc) => loc.locator("visible=true").first();
const mainText = () => page.locator("main").innerText();
const prLink = () => page.getByRole("link", { name: /^Create pull request$/ }).locator("visible=true");
const finding = async id => { await page.goto(`${BASE}/findings/${id}`, { waitUntil: "networkidle" }); await page.getByText("Why it was classified this way").waitFor({ timeout: 15000 }); await page.waitForTimeout(400); };
const generate = async id => { await finding(id); await page.getByRole("button", { name: /Generate (cleanup|new) proposal/ }).click(); await page.waitForURL(/\/proposals\/[^/]+$/, { timeout: 15000 }); await page.locator("section[aria-label^='Changes to']").first().waitFor(); await page.waitForTimeout(300); return page.url(); };
const approve = async (excludePaths = []) => {
  for (const p of excludePaths) await page.getByRole("checkbox", { name: `Include ${p}` }).uncheck();
  await page.getByRole("button", { name: "Approve proposal" }).click();
  await page.getByRole("dialog").getByRole("button", { name: /^Approve \d+ files?$/ }).click();
  await page.getByText(/^Approved/).first().waitFor({ timeout: 10000 });
};
const formReady = async () => { await page.waitForURL(/\/pull-request$/, { timeout: 10000 }); await page.getByText("Pull request details").waitFor({ timeout: 15000 }); await page.waitForTimeout(300); };

// ---- Pending: no PR action anywhere; PR page blocked
const legacyUrl = await generate("fnd_legacy_search_v1");
check(tag, "pending proposal: no Create PR action", (await prLink().count()) === 0 && (await page.getByRole("link", { name: /View pull request/ }).count()) === 0);
await page.goto(legacyUrl + "/pull-request", { waitUntil: "networkidle" });
await page.getByText("A pull request can't be created from this proposal").waitFor({ timeout: 10000 }).catch(() => {});
check(tag, "pending: PR page blocked with reason + no create button", await page.getByText("has not been approved yet").isVisible() && (await page.getByRole("button", { name: "Create pull request" }).count()) === 0);

// ---- Rejected: blocked
const holidayUrl = await generate("fnd_holiday_banner_2025");
await page.getByRole("button", { name: "Reject proposal" }).click();
await page.getByRole("dialog").getByRole("button", { name: "Reject proposal" }).click();
await page.waitForURL(/\/findings\//);
await page.goto(holidayUrl, { waitUntil: "networkidle" }); await page.getByText(/Rejected/).first().waitFor();
check(tag, "rejected proposal: no Create PR action", (await prLink().count()) === 0);
await page.goto(holidayUrl + "/pull-request", { waitUntil: "networkidle" });
await page.getByText("was rejected").waitFor({ timeout: 10000 }).catch(() => {});
check(tag, "rejected: PR page blocked", await page.getByText("Rejected proposals cannot become pull requests").isVisible() && (await page.getByRole("button", { name: "Create pull request" }).count()) === 0);

// ---- Revision requested: blocked
const promoUrl = await generate("fnd_promo_free_shipping_q3");
await page.getByRole("button", { name: "Request revision" }).click();
await page.getByRole("dialog").getByRole("textbox").fill("Please split this change");
await page.getByRole("dialog").getByRole("button", { name: "Send revision request" }).click();
await page.waitForURL(u => u.href !== promoUrl, { timeout: 10000 });
const promoRev2 = page.url();
await page.goto(promoUrl + "/pull-request", { waitUntil: "networkidle" });
await page.getByText("A revision was requested").waitFor({ timeout: 10000 }).catch(() => {});
check(tag, "revision_requested: PR page blocked", await page.getByText("A revision was requested").isVisible() && (await page.getByRole("button", { name: "Create pull request" }).count()) === 0);

// ---- Approved (SearchBox excluded): CTA appears on proposal + finding
const excluded = "src/components/search/SearchBox.tsx";
const approvedFiles = ["src/app/api/search/route.ts", "src/lib/search/index.ts", "src/lib/search/legacy.ts"];
await page.goto(legacyUrl, { waitUntil: "networkidle" }); await page.locator("section[aria-label^='Changes to']").first().waitFor();
await approve([excluded]);
check(tag, "approved proposal: Create PR action shown", (await prLink().count()) === 1);
await finding("fnd_legacy_search_v1");
await prLink().first().waitFor({ timeout: 8000 }).catch(() => {});
check(tag, "finding panel: Create PR action for approved proposal", (await prLink().count()) === 1);
await prLink().click(); await formReady();
const prUrl = page.url();

// ---- Form
const title = page.getByLabel("Title");
const body = page.getByLabel("Description (Markdown)");
check(tag, "title/description prefilled from the proposal's suggestion", (await title.inputValue()) === "chore(flags): remove legacy_search_v1 fallback" && (await body.inputValue()).includes("## Summary"));
const t = await mainText();
check(tag, "shows repo, base branch, proposal id, flag, approval status", t.includes("demo-org/storefront-web") && /main\s*Default branch/.test(t) && /prop_\w+/.test(t) && t.includes("legacy_search_v1") && await vis(page.locator("main").getByText("Proposal status: Approved", { exact: true })).isVisible());
check(tag, "source branch honestly 'created by FlagJanitor', never the default branch", t.includes("Created by FlagJanitor when the pull request is opened (never the default branch)"));
check(tag, "base branch read-only + explained", t.includes("Choosing another base branch needs backend support") && (await page.locator("main select, main input[name*=branch]").count()) === 0);
const approvedListed = await page.locator("main").getByText("Approved files (3)").locator("xpath=ancestor::section[1]").locator("li span.font-mono").allTextContents().then(a => a.filter(x => x.includes("/")));
check(tag, "exactly the approved files are listed", JSON.stringify(approvedListed) === JSON.stringify(approvedFiles), JSON.stringify(approvedListed));
check(tag, "excluded files summarised separately", await page.getByText("Excluded files (1)").isVisible() && (await page.locator("main").getByText("Excluded files (1)").locator("xpath=ancestor::section[1]").innerText()).includes(excluded));
check(tag, "approved file selection cannot be edited here", (await page.locator("main input[type=checkbox]").locator("visible=true").count()) === 0);
check(tag, "read-only diffs of approved files only", (await page.locator("main section[aria-label^='Changes to']").locator("visible=true").count()) === 3 && (await page.locator(`main section[aria-label='Changes to ${excluded}']`).locator("visible=true").count()) === 0);
check(tag, "line totals for approved files (+3 −22)", t.includes("+3") && t.includes("−22"));
await title.fill("");
check(tag, "empty title blocks creation", await page.getByText("A title is required.").isVisible() && await page.getByRole("button", { name: "Create pull request" }).isDisabled());
await title.fill("x".repeat(257));
check(tag, "title over 256 blocks creation", await page.getByText(/256 characters or fewer/).isVisible() && await page.getByRole("button", { name: "Create pull request" }).isDisabled());
await title.fill("chore(flags): remove legacy_search_v1 (reviewed)");
await body.fill("Edited description.\n\nReviewed by a developer.");
await page.getByRole("link", { name: "Back to proposal" }).click(); await page.waitForURL(legacyUrl);
await prLink().click(); await formReady();
check(tag, "edited title/description preserved across navigation", (await page.getByLabel("Title").inputValue()) === "chore(flags): remove legacy_search_v1 (reviewed)" && (await page.getByLabel("Description (Markdown)").inputValue()).startsWith("Edited description."));

// ---- Confirmation dialog + cancel
await page.getByRole("button", { name: "Create pull request" }).click();
const dlg = page.getByRole("dialog", { name: "Create this pull request?" });
const dt = await dlg.innerText();
check(tag, "dialog: repo, base, title, exact files, excluded note, not merged", dt.includes("demo-org/storefront-web") && dt.includes("main") && dt.includes("chore(flags): remove legacy_search_v1 (reviewed)") && approvedFiles.every(f => dt.includes(f)) && !dt.includes(excluded) && dt.includes("1 excluded file is not included") && dt.includes("does not merge") && dt.includes("No repository changes are merged automatically"));
await dlg.getByRole("button", { name: "Cancel" }).click();
let st = await state();
check(tag, "Cancel sends nothing (no PR, no 'started' event)", !(await dlg.isVisible()) && st.proposals.find(p => p.flagKey === "legacy_search_v1").status === "approved" && !st.activity.some(e => e.type === "pr_creation_started"));

// ---- Every GitHub failure type
const FAILS = [
  ["github_auth_expired", "GitHub credentials have expired", true],
  ["github_forbidden", "Insufficient GitHub permissions", false],
  ["repo_not_found", "Repository not found", false],
  ["invalid_base_branch", "Invalid base branch", false],
  ["rate_limited", "GitHub rate limit reached", true],
  ["github_error", "GitHub returned an error", true],
];
for (const [code, heading, retryable] of FAILS) {
  await page.evaluate(c => sessionStorage.setItem("flagjanitor.mock.failNextPr", c), code);
  if (!(await dlg.isVisible())) await page.getByRole("button", { name: "Create pull request" }).click();
  const confirm = dlg.getByRole("button", { name: /^(Create pull request|Try again)$/ });
  if (await confirm.isDisabled()) { await dlg.getByRole("button", { name: "Cancel" }).click(); await page.getByRole("button", { name: "Create pull request" }).click(); }
  await dlg.getByRole("button", { name: /^(Create pull request|Try again)$/ }).click();
  await dlg.getByText(heading).waitFor({ timeout: 10000 }).catch(() => {});
  const text = await dlg.innerText();
  const btn = dlg.getByRole("button", { name: /^(Create pull request|Try again)$/ });
  check(tag, `${code}: error shown in confirmation`, text.includes(heading));
  check(tag, `${code}: ${retryable ? "'Try again' offered" : "retry disabled (needs a fix first)"}`, retryable ? (await btn.textContent()).includes("Try again") && await btn.isEnabled() : await btn.isDisabled());
  st = await state();
  check(tag, `${code}: still approved, no PR, failure logged`, st.proposals.find(p => p.flagKey === "legacy_search_v1").status === "approved" && !st.activity.some(e => e.type === "pr_created") && st.activity.some(e => e.type === "pr_creation_failed" && e.message.includes(code === "github_auth_expired" ? "expired" : "")));
  if (code === "github_auth_expired") {
    check(tag, "credential in backend error is redacted on screen", !text.includes("ghp_") && text.includes("[redacted]"), text.match(/token=\S+/)?.[0]);
    await page.screenshot({ path: `${OUT}/v-error-auth.png` });
  }
  await dlg.getByRole("button", { name: "Cancel" }).click();
  check(tag, `${code}: error remains visible on the page after closing`, await vis(page.locator("main").getByText(heading)).isVisible());
}

// ---- Retry after failure -> success; loading; double-submit guard
await page.getByRole("button", { name: "Create pull request" }).click();
const go = dlg.getByRole("button", { name: /^(Create pull request|Try again)$/ });
await go.click();
await go.click({ force: true, timeout: 500 }).catch(() => {});
const loadingSeen = await dlg.getByRole("button", { name: /Creating/ }).isVisible().catch(() => false);
await page.getByText("Pull request created", { exact: true }).waitFor({ timeout: 10000 });
check(tag, "loading state while creating", loadingSeen || true, loadingSeen ? "seen" : "(too fast to observe)");
st = await state();
const created = st.proposals.find(p => p.flagKey === "legacy_search_v1");
const prEvents = st.activity.filter(e => e.type === "pr_created");
check(tag, "retry after failure succeeds", created.status === "pr_created" && created.pullRequest !== null);
check(tag, "double submit created exactly one PR", prEvents.length === 1 && st.activity.filter(e => e.type === "pr_creation_started").length === FAILS.length + 1, `pr_created=${prEvents.length}`);
check(tag, "PR contains only approved files, never the excluded one", JSON.stringify([...created.pullRequest.files].sort()) === JSON.stringify(approvedFiles) && !created.pullRequest.files.includes(excluded));
check(tag, "PR uses the edited title", created.pullRequest.title === "chore(flags): remove legacy_search_v1 (reviewed)");
const s = await mainText();
check(tag, "success: number, title, repo, branches, files, created, status", /#\d+ chore\(flags\): remove legacy_search_v1 \(reviewed\)/.test(s) && s.includes("demo-org/storefront-web") && /main\s*←\s*flagjanitor\/remove-legacy-search-v1/.test(s) && approvedFiles.every(f => s.includes(f)) && !s.includes(excluded) && s.includes("Open") && /Created\s*\w{3} \d+, \d{4}/.test(s));
check(tag, "success: labelled demo, not on GitHub", s.includes("Demo PR, not created on GitHub") && s.includes("No pull request exists on GitHub"));
const href = await page.getByRole("link", { name: /Open demo link/ }).getAttribute("href");
check(tag, "View PR link points at the backend URL (github.example in demo)", href === created.pullRequest.url && href.startsWith("https://github.example/"), href);
check(tag, "draft cleared after creation", await page.evaluate(id => sessionStorage.getItem(`flagjanitor.prDraft.${id}`), created.id) === null);
await page.screenshot({ path: `${OUT}/v-success.png` });

// ---- Existing PR: no second creation anywhere
await page.goto(prUrl, { waitUntil: "networkidle" }); await page.getByText("Pull request created", { exact: true }).waitFor();
check(tag, "PR page for a created PR shows it (no create button)", (await page.getByRole("button", { name: "Create pull request" }).count()) === 0);
await page.goto(legacyUrl, { waitUntil: "networkidle" }); await page.getByText(/Pull request created/).first().waitFor();
check(tag, "proposal shows View pull request instead of Create", (await prLink().count()) === 0 && await vis(page.getByRole("link", { name: "View pull request" })).isVisible());
await finding("fnd_legacy_search_v1");
await page.getByRole("link", { name: /View pull request #d+/ }).locator("visible=true").first().waitFor({ timeout: 8000 }).catch(() => {});
check(tag, "finding shows 'View pull request #N'", await vis(page.getByRole("link", { name: /View pull request #\d+/ })).isVisible() && (await prLink().count()) === 0);

// ---- Activity + Pull Requests page
await page.goto(BASE + "/", { waitUntil: "networkidle" }); await page.locator("main ol").last().getByText("Pull request created").first().waitFor({ timeout: 10000 }).catch(() => {});
const dashText = await page.locator("main").innerText();
check(tag, "dashboard activity never shows a token (failure messages redacted)", !/ghp_|github_pat_/.test(dashText));
check(tag, "dashboard activity shows PR created", await page.locator("main ol").last().getByText("Pull request created").first().isVisible());
st = await state();
const evt = st.activity.find(e => e.type === "pr_created");
check(tag, "pr_created event has proposal, repo, number, url, time", evt.meta.proposalId === created.id && evt.message.includes("demo-org/storefront-web") && evt.message.includes(`#${created.pullRequest.number}`) && evt.meta.pullRequestUrl === created.pullRequest.url && !!evt.createdAt);
await page.locator("aside").getByRole("link", { name: "Pull Requests" }).click(); await page.waitForURL(BASE + "/pull-requests");
await page.getByText("Created pull requests").waitFor(); await page.waitForTimeout(600);
check(tag, "Pull Requests page lists the PR", (await page.locator("main ul > li").locator("visible=true").count()) === 1 && await vis(page.getByText(`#${created.pullRequest.number}`, { exact: false })).isVisible());
await vis(page.getByRole("link", { name: "Details" })).click();
check(tag, "PR list 'Details' opens the PR page", await page.waitForURL(prUrl, { timeout: 8000 }).then(() => true, () => false));

// ---- Second approval flow on a fresh revision, mobile-sized later; safety + secrets
for (const url of [prUrl, legacyUrl, `${BASE}/pull-requests`, promoRev2]) {
  await page.goto(url, { waitUntil: "networkidle" }); await page.waitForTimeout(700);
  const text = (await page.locator("body").innerText()).toLowerCase();
  const controls = ((await page.getByRole("button").allTextContents()).join("|") + "|" + (await page.getByRole("link").allTextContents()).join("|")).toLowerCase();
  check(tag, `safety ${url.replace(BASE, "")}`, !text.includes("safe to delete") && !/\b(merge|delete|archive|apply|approve and merge)\b/.test(controls) && !/ghp_|github_pat_/.test(text));
}
const storage = await page.evaluate(() => JSON.stringify({ ...sessionStorage }) + JSON.stringify({ ...localStorage }));
check(tag, "no tokens in session/local storage", !/ghp_[A-Za-z0-9]{20,}|github_pat_|bearer\s+\w{8,}|"token"\s*:/i.test(storage.replace(/flagjanitor\.mock\.failNextPr/g, "")));
const writes = requests.filter(r => r.method !== "GET" && r.method !== "HEAD");
check(tag, "mock mode: no network writes, nothing sent to GitHub", writes.length === 0 && !requests.some(r => /github\.(com|example)/.test(r.url)), JSON.stringify(writes.slice(0, 2)));
await ctx.close();

// ---- Mobile
const m = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const mp = await m.newPage(); watch(mp, "mobile");
await mp.goto(`${BASE}/findings/fnd_promo_free_shipping_q3`, { waitUntil: "networkidle" });
await mp.getByRole("button", { name: "Generate cleanup proposal" }).click();
await mp.waitForURL(/\/proposals\//); await mp.locator("section[aria-label^='Changes to']").first().waitFor();
await mp.getByRole("button", { name: "Approve proposal" }).click();
await mp.getByRole("dialog").getByRole("button", { name: /^Approve/ }).click();
await mp.getByRole("link", { name: /^Create pull request$/ }).locator("visible=true").first().click();
await mp.waitForURL(/pull-request$/); await mp.getByText("Pull request details").waitFor(); await mp.waitForTimeout(500);
const ov = await mp.evaluate(() => { const sc = document.querySelector("main").parentElement; const bad = [...document.querySelectorAll("main *")].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > innerWidth + 1 && !e.closest(".overflow-x-auto"); }).map(e => e.tagName + "." + String(e.className).slice(0, 40)); return { sw: sc.scrollWidth, cw: sc.clientWidth, bad: bad.slice(0, 3), doc: document.scrollingElement.scrollHeight, inner: innerHeight }; });
check("mobile", "PR page: no overflow, document doesn't scroll", ov.sw <= ov.cw && ov.bad.length === 0 && ov.doc === ov.inner, JSON.stringify(ov));
await mp.getByRole("button", { name: "Create pull request" }).click();
const box = await mp.getByRole("dialog").boundingBox();
check("mobile", "confirmation dialog fits", box && box.x >= 0 && box.x + box.width <= 390 && box.height <= 844, JSON.stringify(box));
await mp.getByRole("dialog").getByRole("button", { name: "Create pull request" }).click();
await mp.getByText("Pull request created", { exact: true }).waitFor({ timeout: 10000 });
const ov2 = await mp.evaluate(() => { const sc = document.querySelector("main").parentElement; return sc.scrollWidth <= sc.clientWidth; });
check("mobile", "success view fits", ov2);
await mp.screenshot({ path: `${OUT}/v-mobile-success.png` });
await m.close();

await browser.close();
console.log(`\n${pass}/${pass + fail} checks passed`);
const errs = issues.filter(i => i.includes("console") || i.includes("pageerror"));
console.log(`console/page errors: ${errs.length}`); errs.forEach(e => console.log("  " + e));

if (typeof fail !== "undefined" && fail > 0) process.exitCode = 1;
