import { fileURLToPath } from "node:url";
// The documented judge demo (docs/JUDGE_DEMO.md), step by step, in demo mode,
// at desktop and mobile widths. Fails on any console error or external request.
import { chromium } from "playwright-core";
const OUT = process.argv[2] ?? fileURLToPath(new URL("./.screenshots", import.meta.url)), BASE = process.env.BASE_URL ?? "http://localhost:3000";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
let pass = 0, fail = 0; const errors = [], external = [];
const check = (tag, label, cond, extra = "") => { if (cond) pass++; else fail++; console.log(`${cond ? "PASS" : "FAIL"} [${tag}] ${label} ${extra}`); };

async function run(tag, viewport) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`[${tag}] ${e.message}`));
  page.on("console", (m) => { if (["error", "warning"].includes(m.type()) && !/status of 404/.test(m.text())) errors.push(`[${tag}] ${m.text().slice(0, 200)}`); });
  page.on("request", (r) => { const u = new URL(r.url()); if (!["localhost", "127.0.0.1"].includes(u.hostname) && !u.protocol.startsWith("data") && !u.protocol.startsWith("blob")) external.push(`[${tag}] ${r.method()} ${r.url()}`); });
  const shot = (n) => page.screenshot({ path: `${OUT}/judge-${tag}-${n}.png` });
  const vis = (loc) => loc.locator("visible=true").first();
  const mobile = viewport.width < 640;

  // 1. Dashboard
  await page.goto(BASE + "/", { waitUntil: "networkidle" });
  await page.getByText("Flags needing attention").first().waitFor({ timeout: 15000 });
  // The heading is static; wait for the connection data (repository name) before asserting.
  await page.getByText("storefront-web").first().waitFor({ timeout: 15000 }).catch(() => {});
  check(tag, "1 dashboard: demo banner, repository, flags needing attention", await page.getByText("Demo mode").first().isVisible() && (await page.getByText("storefront-web").count()) > 0);
  await shot("01-dashboard");

  // 2. Open legacy_search_v1 via Findings (Potentially stale filter)
  await page.goto(BASE + "/findings?status=potentially_stale", { waitUntil: "networkidle" });
  await vis(page.getByRole("link", { name: /legacy_search_v1/ })).click();
  await page.waitForURL(/fnd_legacy_search_v1/); await page.getByText("Why it was classified this way").first().waitFor();
  check(tag, "2 finding opened from the potentially-stale list", page.url().includes("fnd_legacy_search_v1"));

  // 3. Dependency Detective
  if (mobile) await page.getByRole("link", { name: "Dependency Detective", exact: true }).click();
  else await page.getByRole("link", { name: "Open Dependency Detective" }).click();
  await page.getByRole("heading", { name: "Dependency Detective" }).waitFor(); await page.waitForTimeout(500);
  check(tag, "3 detective: direct-reference map, 4 files · 9 references", await page.getByText("Direct-reference map").isVisible() && await page.getByText(/4 files · 9 references/).isVisible());
  await shot("03-detective");

  // 4. route.ts → GET
  if (mobile) {
    await page.getByRole("list", { name: "References by file" }).getByText("GET").click();
  } else {
    await page.getByRole("button", { name: /^Function or component GET/ }).click();
  }
  await page.waitForTimeout(250);
  const details = page.getByRole("complementary", { name: "Selection details" });
  check(tag, "4 GET selected: lines 12, 13 and the snippet shown", await details.getByText("12, 13").isVisible() && await details.getByText(/legacySearch\(query\)/).isVisible());
  await details.scrollIntoViewIfNeeded(); await shot("04-get");

  // 5. Evidence
  await page.getByRole("link", { name: "Evidence", exact: true }).click(); await page.getByTestId("evidence-supporting").waitFor();
  check(tag, "5 evidence: supporting / contradicting / missing + explanation labelled as demo sample text", await page.getByTestId("evidence-contradicting").getByText("9 references still in code").isVisible() && await page.getByTestId("evidence-missing").getByText("Incomplete scan").isVisible() && await page.getByText("Sample explanation · demo data").first().isVisible());
  await shot("05-evidence");

  // 6. Risk preview
  await page.getByRole("link", { name: "Risk preview", exact: true }).click(); await page.getByText("What could break? Risk preview").waitFor();
  check(tag, "6 risk: overall High with manual-review areas", await page.getByText("Overall").locator("..").getByText("High").isVisible() && await page.getByText("Areas requiring manual review").isVisible());
  await shot("06-risk");

  // 7. Generate a cleanup proposal (from Overview; compact risk next to the button)
  await page.getByRole("link", { name: "Overview", exact: true }).click(); await page.getByTestId("risk-compact").waitFor();
  check(tag, "7a compact risk preview beside Generate", await page.getByTestId("risk-compact").isVisible());
  await page.getByRole("button", { name: "Generate cleanup proposal" }).click();
  await page.waitForURL(/\/proposals\/[^/]+$/, { timeout: 15000 }); await page.locator("section[aria-label^='Changes to']").first().waitFor();
  check(tag, "7 proposal generated (pending review)", await page.getByText(/Pending review/i).first().isVisible());
  check(tag, "7b proposal review shows the same 'What could break?' level as the finding (High)", /High/.test(await page.getByTestId("risk-compact").locator("visible=true").first().innerText()));

  // 8. Review diffs
  const sections = await page.locator("section[aria-label^='Changes to']").count();
  check(tag, "8 four file diffs with added/removed lines", sections === 4 && (await page.locator("[class*='bg-diff-del']").count()) > 0, `files=${sections}`);
  await shot("08-diff");

  // 9. Exclude SearchBox.tsx
  await page.getByRole("checkbox", { name: "Include src/components/search/SearchBox.tsx" }).uncheck();
  check(tag, "9 SearchBox.tsx excluded", !(await page.getByRole("checkbox", { name: "Include src/components/search/SearchBox.tsx" }).isChecked()));

  // 10. Approve remaining 3 files
  await page.getByRole("button", { name: "Approve proposal" }).click();
  const dlg = page.getByRole("dialog");
  check(tag, "10a approval dialog: exactly 3 files, no repo/Flagsmith change", await dlg.getByRole("button", { name: "Approve 3 files" }).isVisible());
  await shot("10-approve-dialog");
  await dlg.getByRole("button", { name: "Approve 3 files" }).click();
  await page.getByText(/^Approved/).first().waitFor({ timeout: 10000 });
  check(tag, "10 approved", true);

  // 11. Create a mock PR
  await vis(page.getByRole("link", { name: /^Create pull request$/ })).click();
  await page.waitForURL(/pull-request$/); await page.getByText("Pull request details").waitFor();
  await page.getByRole("button", { name: "Create pull request" }).click();
  const conf = page.getByRole("dialog");
  check(tag, "11a PR confirmation lists the 3 approved files", (await conf.getByText("src/lib/search/legacy.ts").count()) > 0 && (await conf.innerText()).includes("Files included (3)") && !(await conf.innerText()).includes("SearchBox"));
  await conf.getByRole("button", { name: "Create pull request" }).click();
  await page.getByText("Pull request created", { exact: true }).waitFor({ timeout: 10000 });
  check(tag, "11 mock PR created; link is a demo link on github.example", (await page.locator("a[href*='github.example']").count()) > 0 && (await page.locator("a[href*='github.com']").count()) === 0);
  await shot("11-pr-created");

  // 12. Impact report
  await page.getByRole("link", { name: "View impact report" }).click(); await page.getByTestId("impact-report").waitFor();
  const reached = await page.locator("li[data-stage]").evaluateAll((els) => Object.fromEntries(els.map((e) => [e.dataset.stage, e.dataset.reached === "true"])));
  check(tag, "12 impact report: PR created, not merged, 3 included / 1 excluded", reached.pr_created && !reached.merged && await page.getByRole("heading", { name: "Files included (3)" }).isVisible() && await page.getByRole("heading", { name: "Files excluded (1)" }).isVisible());
  await shot("12-impact");

  // 13. Activity log
  await page.goto(BASE + "/activity", { waitUntil: "networkidle" }); await page.getByText(/Pull request #\d+ opened/).first().waitFor({ timeout: 10000 });
  const act = await page.locator("main").innerText();
  check(tag, "13 activity: proposal created, approved, PR started, PR opened", /Cleanup proposal created for legacy_search_v1/.test(act) && /approved \(3 of 4 files\)/.test(act) && /Creating a pull request/.test(act) && /Pull request #\d+ opened/.test(act));
  await shot("13-activity");

  // Edge flags
  await page.goto(BASE + "/findings/fnd_beta_reviews_api?tab=detective", { waitUntil: "networkidle" });
  check(tag, "edge beta_reviews_api: no references → explained empty map", await page.getByText("No code references to map").isVisible({ timeout: 10000 }).catch(() => false) || await page.getByText("No code references to map").waitFor({ timeout: 10000 }).then(() => true, () => false));
  await page.goto(BASE + "/findings/fnd_beta_reviews_api?tab=risk", { waitUntil: "networkidle" }); await page.getByText("What could break? Risk preview").waitFor();
  check(tag, "edge beta_reviews_api: overall risk Unknown", await page.getByText("Overall").locator("..").getByText("Unknown").isVisible());
  await shot("edge-beta-risk");
  await page.goto(BASE + "/findings/fnd_experiment_pricing_ab", { waitUntil: "networkidle" }); await page.getByText("Why it was classified this way").first().waitFor();
  check(tag, "edge experiment_pricing_ab: inconclusive, no Generate button", await page.getByText("Inconclusive").first().isVisible() && (await page.getByRole("button", { name: /Generate/ }).count()) === 0);
  await shot("edge-experiment");
  await page.goto(BASE + "/findings/fnd_new_checkout_flow?tab=detective", { waitUntil: "networkidle" }); await page.getByRole("heading", { name: "Dependency Detective" }).waitFor();
  check(tag, "edge new_checkout_flow: 'Showing 3 of 14 reported references'", await page.getByText("Showing 3 of 14 reported references").isVisible());
  await shot("edge-checkout");
  await ctx.close();
}

await run("desktop", { width: 1440, height: 900 });
await run("mobile", { width: 390, height: 844 });
await browser.close();
console.log(`\n${pass}/${pass + fail} checks passed`);
console.log(`external requests: ${external.length}`); external.forEach((e) => console.log("  " + e));
console.log(`console/page errors: ${errors.length}`); errors.forEach((e) => console.log("  " + e));
if (fail > 0 || errors.length || external.length) process.exitCode = 1;
