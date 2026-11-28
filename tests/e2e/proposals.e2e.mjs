import { fileURLToPath } from "node:url";
// Phase 5: proposal generation, diff viewer, include/exclude, approve / reject / revise, safety.
import { chromium } from "playwright-core";
const OUT = process.argv[2] ?? fileURLToPath(new URL("./.screenshots", import.meta.url)), BASE = process.env.BASE_URL ?? "http://localhost:3000";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const issues = []; let pass = 0, fail = 0;
const T0 = Date.now();
const check = (tag, label, cond, extra = "") => { if (cond) pass++; else fail++; console.log(`${cond ? "PASS" : "FAIL"} [${tag}] (${Math.round((Date.now() - T0) / 1000)}s) ${label} ${extra}`); if (!cond) issues.push(`[${tag}] ${label} ${extra}`); };
const watch = (page, tag, requests) => {
  page.on("console", m => { if (["error", "warning"].includes(m.type()) && !/status of 404/.test(m.text())) issues.push(`[${tag}] console.${m.type()}: ${m.text().slice(0, 300)}`); });
  page.on("pageerror", e => issues.push(`[${tag}] pageerror: ${e.message}`));
  page.on("request", r => requests.push({ method: r.method(), url: r.url() }));
};
const state = p => p.evaluate(() => JSON.parse(localStorage.getItem("flagjanitor.mock.v1") || "null"));
const tag = "proposal";
const requests = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage(); watch(page, tag, requests);
const finding = async id => { await page.goto(`${BASE}/findings/${id}`, { waitUntil: "networkidle" }); await page.getByText("Why it was classified this way").waitFor({ timeout: 15000 }); await page.waitForTimeout(500); };
const onProposal = async () => { await page.waitForURL(/\/proposals\/[^/]+$/, { timeout: 15000 }); await page.getByRole("heading", { name: /Cleanup proposal/ }).waitFor(); await page.locator("section[aria-label^='Changes to']").first().waitFor({ timeout: 15000 }); await page.waitForTimeout(400); };
const included = async () => (await page.getByTestId("included-count").textContent()).trim();
const genBtn = () => page.getByRole("button", { name: /Generate (cleanup|new) proposal|Drafting proposal/ });

// ---- Eligibility: only potentially stale findings offer generation
for (const [id, why] of [["fnd_dark_mode", "likely active"], ["fnd_maintenance_mode", "likely active"], ["fnd_beta_reviews_api", "inconclusive"], ["fnd_experiment_pricing_ab", "inconclusive"]]) {
  await finding(id);
  check(tag, `no generate action on ${why} ${id}`, (await genBtn().count()) === 0 && await page.getByText(/Cleanup proposals are not offered/).isVisible());
}

// ---- Backend refuses: stale flag with no proposal (onboarding) -> error state with retry, no navigation
await finding("fnd_onboarding_tooltips_v2");
await genBtn().click();
await page.getByText("No proposal was generated").waitFor({ timeout: 8000 }).catch(() => {});
check(tag, "generation error shown with backend message + Retry", await page.getByText("No proposal was generated").isVisible() && await page.getByText(/could not be generated/).isVisible() && await page.locator("main").getByRole("button", { name: "Retry" }).isVisible());
check(tag, "stayed on finding page after error", page.url().endsWith("/findings/fnd_onboarding_tooltips_v2"));

// ---- Generate (legacy, 4 files)
await finding("fnd_legacy_search_v1");
const g = genBtn();
await g.click();
const sawLoading = await page.getByText("Drafting proposal…").isVisible().catch(() => false) || page.url().includes("/proposals/");
check(tag, "loading state while generating", sawLoading);
await onProposal();
const legacyUrl = page.url();
check(tag, "navigated to proposal review page", /\/proposals\/prop_/.test(legacyUrl), legacyUrl);
let st = await state(page);
check(tag, "proposal_created recorded in activity", st.activity.some(e => e.type === "proposal_created" && e.meta?.flagKey === "legacy_search_v1"));
const main = page.locator("main");
const mt = (...a) => page.locator("main").getByText(...a).locator("visible=true").first();
check(tag, "header: key, Pending review, revision, demo label", (await main.innerText()).includes("legacy_search_v1") && await mt("Pending review").first().isVisible() && await mt("Revision 1").isVisible() && await mt("Demo proposal").isVisible());
check(tag, "facts: risk + confidence + files affected", await mt("High risk").first().isVisible() && await mt(/Medium/).first().isVisible() && (await included()) === "4 of 4");
check(tag, "summary labelled as demo sample text (not AI) + 'why flagged' + warnings + limitations", await mt("Demo summary (sample text)").isVisible() && await mt("Why this flag was flagged").isVisible() && await mt("This proposal deletes 1 file.").isVisible() && await mt("manual fallback during incidents").isVisible());

// ---- Diff viewer
const sections = page.locator("section[aria-label^='Changes to']");
check(tag, "4 file diffs rendered", (await sections.count()) === 4);
const route = page.locator("section[aria-label='Changes to src/app/api/search/route.ts']");
const adds = await route.locator("tr.bg-diff-add\\/70").count();
const dels = await route.locator("tr.bg-diff-del\\/70").count();
check(tag, "route.ts: 1 added / 6 removed rows, stat matches", adds === 1 && dels === 6 && (await route.locator("header").innerText()).includes("+1") && (await route.locator("header").innerText()).includes("−6"), `+${adds} -${dels}`);
const hunkHeaders = await route.locator("tr.bg-accent-muted\\/30 td").allTextContents();
check(tag, "hunk headers not duplicated", hunkHeaders.length === 2 && hunkHeaders[1].startsWith("@@ -10,9 +8,5 @@") && (hunkHeaders[1].match(/export async function GET/g) || []).length === 1, JSON.stringify(hunkHeaders));
const firstDel = route.locator("tr.bg-diff-del\\/70").first().locator("td");
check(tag, "removed row: old line number, no new number, '−' marker", (await firstDel.nth(0).textContent()) === "2" && (await firstDel.nth(1).textContent()) === "" && (await firstDel.nth(2).textContent()) === "−");
check(tag, "syntax-like token colouring present", (await route.locator("span.text-\\[\\#c4b5fd\\]").count()) > 0 && (await route.locator("span.text-\\[\\#fcd9a8\\]").count()) > 0);
check(tag, "screen-reader labels for line kinds", (await route.getByText("Removed line:", { exact: false }).count()) === 6);
const deleted = page.locator("section[aria-label='Changes to src/lib/search/legacy.ts']");
check(tag, "deleted file: badge + only removals", await deleted.getByText("File deleted").isVisible() && (await deleted.locator("tr.bg-diff-add\\/70").count()) === 0 && (await deleted.locator("tr.bg-diff-del\\/70").count()) === 12);
await route.getByRole("button", { name: "Collapse src/app/api/search/route.ts" }).click();
check(tag, "collapse hides a file's diff", !(await route.locator("table").isVisible()));
await route.getByRole("button", { name: "Expand src/app/api/search/route.ts" }).click();
await page.getByRole("link", { name: "src/lib/search/legacy.ts" }).click();
check(tag, "file list links jump to the file", page.url().endsWith("#file-4"));
await page.waitForTimeout(400);
const frame = await page.evaluate(() => ({ banner: document.querySelector('[role="status"]').getBoundingClientRect().top, aside: document.querySelector("aside").getBoundingClientRect().top, frameScroll: document.querySelector("main").closest(".h-dvh").scrollTop, file4: document.getElementById("file-4").getBoundingClientRect().top, contentScroll: document.querySelector("main").parentElement.scrollTop, inner: innerHeight }));
check(tag, "anchor jump scrolls only the content (banner + sidebar stay put)", frame.banner === 0 && frame.aside > 0 && frame.frameScroll === 0 && frame.contentScroll > 0 && frame.file4 >= 0 && frame.file4 < frame.inner, JSON.stringify(frame));

// ---- Include / exclude
const searchBox = "src/components/search/SearchBox.tsx";
await page.getByRole("checkbox", { name: `Include ${searchBox}` }).uncheck();
const sbSection = page.locator(`section[aria-label='Changes to ${searchBox}']`);
check(tag, "exclude updates count + diff header checkbox in sync", (await included()) === "3 of 4" && !(await sbSection.getByRole("checkbox").isChecked()) && await sbSection.getByText("Excluded. This file will not be part of the approved cleanup.").isVisible());
check(tag, "changes total excludes the excluded file (+3 −22)", (await main.locator("dl").first().innerText()).includes("+3") && (await main.locator("dl").first().innerText()).includes("−22"));
await sbSection.getByRole("checkbox").check();
check(tag, "re-include from the diff header", (await included()) === "4 of 4");
await sbSection.getByRole("checkbox").uncheck();
await page.reload({ waitUntil: "networkidle" }); await onProposal();
check(tag, "selection preserved across reload", (await included()) === "3 of 4");
await page.getByRole("link", { name: "Back to finding" }).click(); await page.getByText("Why it was classified this way").waitFor();
check(tag, "finding shows pending proposal + Review link, no second generate", await page.getByRole("link", { name: /Review proposal/ }).isVisible() && (await genBtn().count()) === 0);
await page.getByRole("link", { name: /Review proposal/ }).click(); await onProposal();
check(tag, "selection preserved across finding <-> proposal navigation", page.url() === legacyUrl.split("#")[0] && (await included()) === "3 of 4");

// ---- Approve with no files
await page.getByRole("button", { name: "Exclude all" }).click();
check(tag, "0 included: Approve disabled + message", (await included()) === "0 of 4" && await page.getByRole("button", { name: "Approve proposal" }).isDisabled() && await page.getByText("Include at least one file to approve.").isVisible());
await page.getByRole("button", { name: "Include all" }).click();
await page.getByRole("checkbox", { name: `Include ${searchBox}` }).uncheck();

// ---- Approve: confirmation, cancel, confirm
await page.getByRole("button", { name: "Approve proposal" }).click();
const dlg = page.getByRole("dialog", { name: "Approve this cleanup proposal?" });
check(tag, "approve dialog lists included + excluded files", await dlg.isVisible() && (await dlg.innerText()).includes("src/lib/search/legacy.ts") && (await dlg.innerText()).includes(searchBox) && (await dlg.innerText()).includes("No pull request is created"));
await page.keyboard.press("Escape");
st = await state(page);
check(tag, "Escape cancels: nothing recorded", !(await dlg.isVisible()) && st.proposals.find(p => p.flagKey === "legacy_search_v1").status === "pending_review");
await page.getByRole("button", { name: "Approve proposal" }).click();
await dlg.getByRole("button", { name: "Cancel" }).click();
check(tag, "Cancel closes without approving", (await state(page)).proposals.find(p => p.flagKey === "legacy_search_v1").status === "pending_review");
await page.getByRole("button", { name: "Approve proposal" }).click();
await dlg.getByRole("button", { name: "Approve 3 files" }).click();
await page.getByText(/^Approved/).first().waitFor({ timeout: 10000 });
st = await state(page);
const approved = st.proposals.find(p => p.flagKey === "legacy_search_v1");
check(tag, "approved with exactly the 3 included files", approved.status === "approved" && JSON.stringify([...approved.includedFiles].sort()) === JSON.stringify(["src/app/api/search/route.ts", "src/lib/search/index.ts", "src/lib/search/legacy.ts"]), JSON.stringify(approved.includedFiles));
check(tag, "approval did NOT create a PR", approved.pullRequest === null && !st.activity.some(e => e.type === "pr_created") && await page.getByText("No pull request has been created").isVisible());
check(tag, "proposal_approved recorded in activity", st.activity.some(e => e.type === "proposal_approved" && e.meta?.flagKey === "legacy_search_v1"));
check(tag, "decided proposal is read-only", (await page.getByRole("button", { name: "Approve proposal" }).count()) === 0 && (await page.getByRole("checkbox").count()) === 0 && (await page.locator("main").getByText("Excluded", { exact: true }).locator("visible=true").count()) === 1);
check(tag, "facts show approved count", (await included()) === "3 of 4");
await page.screenshot({ path: `${OUT}/v-approved.png` });
await page.goto(BASE + "/", { waitUntil: "networkidle" }); await page.getByText("Proposal approved").first().waitFor({ timeout: 10000 }).catch(() => {});
check(tag, "dashboard recent activity shows the approval", await page.locator("main ol").last().getByText("Proposal approved").first().isVisible());
await finding("fnd_legacy_search_v1");
// The cleanup panel loads the latest proposal asynchronously: wait for it before asserting.
await mt("Proposal status: Approved", { exact: true }).waitFor({ timeout: 10000 }).catch(() => {});
check(tag, "finding shows Approved + View proposal, no generate", await mt("Proposal status: Approved", { exact: true }).isVisible() && await page.getByRole("link", { name: /View proposal/ }).isVisible() && (await genBtn().count()) === 0);

// ---- Reject (holiday)
await finding("fnd_holiday_banner_2025");
await genBtn().click(); await onProposal();
await page.getByRole("button", { name: "Reject proposal" }).click();
const rdlg = page.getByRole("dialog", { name: "Reject this cleanup proposal?" });
await rdlg.getByRole("textbox").fill("Marketing wants the banner back next year");
await rdlg.getByRole("button", { name: "Cancel" }).click();
check(tag, "reject Cancel: nothing recorded", (await state(page)).proposals.find(p => p.flagKey === "holiday_banner_2025").status === "pending_review");
await page.getByRole("button", { name: "Reject proposal" }).click();
await rdlg.getByRole("textbox").fill("Marketing wants the banner back next year");
await rdlg.getByRole("button", { name: "Reject proposal" }).click();
check(tag, "after rejection: returned to the finding", await page.waitForURL(/\/findings\/fnd_holiday_banner_2025$/, { timeout: 10000 }).then(() => true, () => false));
await page.getByText("Why it was classified this way").waitFor();
st = await state(page);
const rejected = st.proposals.find(p => p.flagKey === "holiday_banner_2025");
check(tag, "rejection + reason recorded", rejected.status === "rejected" && rejected.decisionReason === "Marketing wants the banner back next year" && st.activity.some(e => e.type === "proposal_rejected" && e.message.includes("Marketing")));
await page.getByText("Proposal status: Rejected", { exact: true }).locator("visible=true").first().waitFor({ timeout: 8000 }).catch(() => {});
check(tag, "no stale 'Drafting…' state after returning to the finding", !(await page.getByText("Drafting proposal…").locator("visible=true").count()));
check(tag, "finding shows Rejected + 'Generate new proposal'", await mt("Proposal status: Rejected", { exact: true }).isVisible() && await page.getByRole("button", { name: "Generate new proposal" }).isVisible());
await page.getByRole("link", { name: /View proposal/ }).click(); await onProposal();
check(tag, "rejected proposal page: banner with reason, read-only", await page.getByText(/Rejected/).first().isVisible() && await page.getByText("Marketing wants the banner back next year").isVisible() && (await page.getByRole("button", { name: "Reject proposal" }).count()) === 0);

// ---- Request revision (promo, before/after file)
await finding("fnd_promo_free_shipping_q3");
await genBtn().click(); await onProposal();
const promoUrl = page.url();
const ba = page.locator("section[aria-label='Changes to src/lib/pricing/shipping.test.ts']");
check(tag, "before/after file rendered as computed diff", await ba.getByText("Computed from the before/after file contents supplied by the backend.").isVisible() && (await ba.locator("tr.bg-diff-del\\/70").count()) === 7 && (await ba.locator("tr.bg-diff-add\\/70").count()) === 1);
const baKinds = await ba.locator("tbody tr").evaluateAll(rows => rows.map(r => r.className.includes("diff-add") ? "+" : r.className.includes("diff-del") ? "-" : r.className.includes("accent-muted") ? "@" : " ").join(""));
check(tag, "removals shown before additions", baKinds.includes("-+") && !baKinds.includes("+-"), baKinds);
await page.getByRole("checkbox", { name: "Include src/lib/pricing/shipping.test.ts" }).uncheck();
await page.getByRole("button", { name: "Request revision" }).click();
const vdlg = page.getByRole("dialog", { name: "Request a revised proposal" });
const send = vdlg.getByRole("button", { name: "Send revision request" });
check(tag, "revision: send disabled until a note is written", await send.isDisabled());
await vdlg.getByRole("textbox").fill("ok");
check(tag, "revision: note too short keeps it disabled", await send.isDisabled() && await vdlg.getByText(/at least 5 characters/).isVisible());
await vdlg.getByRole("textbox").fill("Keep the test file; only touch shipping.ts");
check(tag, "revision dialog lists the excluded file + demo honesty note", (await vdlg.innerText()).includes("src/lib/pricing/shipping.test.ts") && (await vdlg.innerText()).includes("mock backend cannot rewrite code"));
await send.click();
await page.waitForURL(u => u.href !== promoUrl && /\/proposals\//.test(u.href), { timeout: 10000 }); await onProposal();
st = await state(page);
const promo = st.proposals.filter(p => p.flagKey === "promo_free_shipping_q3");
const [oldP, newP] = [promo[0], promo[promo.length - 1]];
check(tag, "revision: old -> revision_requested with note, new revision 2 pending", oldP.status === "revision_requested" && oldP.decisionReason === "Keep the test file; only touch shipping.ts" && newP.revision === 2 && newP.status === "pending_review");
check(tag, "revision: excluded file dropped from new revision", newP.files.length === 1 && newP.files[0].path === "src/lib/pricing/shipping.ts" && (await page.locator("section[aria-label^='Changes to']").locator("visible=true").count()) === 1);
check(tag, "revision page is honest about the mock (no fake rewrite)", await mt("Revision 2").isVisible() && await mt(/Demo revision: the mock backend does not regenerate code/).isVisible());
check(tag, "revision_requested recorded in activity", st.activity.some(e => e.type === "revision_requested"));
await page.goto(promoUrl, { waitUntil: "networkidle" }); await onProposal();
await page.getByRole("link", { name: /Open the latest revision/ }).waitFor({ timeout: 8000 }).catch(() => {});
check(tag, "old revision: read-only banner + link to latest", await page.getByText(/Revision requested/).first().isVisible() && await page.getByRole("link", { name: /Open the latest revision/ }).isVisible() && (await page.getByRole("button", { name: "Approve proposal" }).count()) === 0);
await page.getByRole("link", { name: /Open the latest revision/ }).click();
check(tag, "link opens the latest revision", await page.waitForURL(new RegExp(newP.id), { timeout: 8000 }).then(() => true, () => false));
await page.getByRole("button", { name: "Exclude all" }).click();
await page.getByRole("button", { name: "Request revision" }).click();
check(tag, "revision needs at least one included file", await page.getByRole("dialog", { name: "Request a revised proposal" }).getByText("At least one file must stay included").isVisible() && await page.getByRole("dialog", { name: "Request a revised proposal" }).getByRole("button", { name: "Send revision request" }).isDisabled());
await page.keyboard.press("Escape");

// ---- Not found, nav highlight
await page.goto(BASE + "/proposals/prop_does_not_exist", { waitUntil: "networkidle" }); await page.getByText("Proposal not found").waitFor({ timeout: 8000 }).catch(() => {});
check(tag, "unknown proposal -> 'Proposal not found' (no retry)", await page.getByText("Proposal not found").isVisible() && (await page.locator("main").getByRole("button", { name: "Retry" }).count()) === 0);
check(tag, "sidebar highlights Findings on proposal pages", (await page.locator('aside [aria-current="page"]').textContent()).trim() === "Findings");

// ---- Safety across proposal + finding pages
for (const url of [legacyUrl.split("#")[0], promoUrl, `${BASE}/proposals/${newP.id}`, `${BASE}/findings/fnd_legacy_search_v1`]) {
  await page.goto(url, { waitUntil: "networkidle" }); await page.waitForTimeout(800);
  const text = (await page.locator("body").innerText()).toLowerCase();
  const buttons = (await page.getByRole("button").allTextContents()).join("|").toLowerCase();
  const links = (await page.getByRole("link").allTextContents()).join("|").toLowerCase();
  check(tag, `safety ${url.replace(BASE, "")}`, !text.includes("safe to delete") && !/\b(delete|archive|merge|apply|run|execute)\b/.test(buttons + "|" + links), buttons.slice(0, 150));
}
st = await state(page);
check(tag, "no pull request exists anywhere in mock state", st.proposals.every(p => p.pullRequest === null) && !st.activity.some(e => e.type === "pr_created"));
const writes = requests.filter(r => r.method !== "GET" && r.method !== "HEAD");
const foreign = requests.filter(r => !r.url.startsWith(BASE) && !r.url.startsWith("data:"));
check(tag, "no non-GET network requests (mock mode: nothing leaves the browser)", writes.length === 0, JSON.stringify(writes.slice(0, 3)));
check(tag, "no requests to external hosts", foreign.length === 0, JSON.stringify(foreign.slice(0, 3)));
await ctx.close();

// ---- Responsive: generate + review on mobile and laptop
for (const [rt, w, h] of [["laptop", 1280, 720], ["lg", 1024, 768], ["mobile", 390, 844], ["small", 320, 640]]) {
  const c = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 1024, hasTouch: w < 1024 });
  const p = await c.newPage(); const req = []; watch(p, rt, req);
  await p.goto(`${BASE}/findings/fnd_legacy_search_v1`, { waitUntil: "networkidle" });
  await p.getByRole("button", { name: "Generate cleanup proposal" }).click();
  await p.waitForURL(/\/proposals\//, { timeout: 15000 }); await p.locator("section[aria-label^='Changes to']").first().waitFor({ timeout: 15000 }); await p.waitForTimeout(600);
  const ov = await p.evaluate(() => {
    const sc = document.querySelector("main").parentElement;
    const bad = [...document.querySelectorAll("main *")].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > innerWidth + 1 && !e.closest(".overflow-x-auto"); }).map(e => e.tagName + "." + String(e.className).slice(0, 40));
    return { sw: sc.scrollWidth, cw: sc.clientWidth, bad: bad.slice(0, 3) };
  });
  check(rt, "proposal page: no page overflow (diffs scroll inside their panel)", ov.sw <= ov.cw && ov.bad.length === 0, JSON.stringify(ov));
  await p.getByRole("button", { name: "Approve proposal" }).click();
  const box = await p.getByRole("dialog").boundingBox();
  check(rt, "approve dialog fits the viewport", box && box.x >= 0 && box.x + box.width <= w && box.height <= h, JSON.stringify(box));
  if (rt === "mobile") await p.screenshot({ path: `${OUT}/v-mobile-dialog.png` });
  await p.keyboard.press("Escape");
  if (rt === "mobile") { const hh = await p.evaluate(() => document.querySelector("main").scrollHeight + 140); await p.setViewportSize({ width: w, height: Math.min(hh, 7000) }); await p.screenshot({ path: `${OUT}/v-mobile.png` }); }
  await c.close();
}

await browser.close();
console.log(`\n${pass}/${pass + fail} checks passed`);
const errs = issues.filter(i => i.includes("console") || i.includes("pageerror"));
console.log(`console/page errors: ${errs.length}`); errs.forEach(e => console.log("  " + e));

if (typeof fail !== "undefined" && fail > 0) process.exitCode = 1;
