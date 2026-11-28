// Live mode: signature features against the proposal stub, whose finding has
// none of the provisional fields (no reference symbol/context, no scanCoverage,
// no Flagsmith timestamps). Checks that every feature degrades honestly.
import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
let pass = 0, fail = 0; const errors = [];
const check = (label, cond, extra = "") => { if (cond) pass++; else fail++; console.log(`${cond ? "PASS" : "FAIL"} [live] ${label} ${extra}`); };
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("pageerror", e => errors.push(e.message));
page.on("console", m => { if (m.type() === "error" && !/Failed to load resource|ERR_CONNECTION_REFUSED|Failed to fetch/.test(m.text())) errors.push(m.text().slice(0, 200)); });

const stub = spawn(process.execPath, [fileURLToPath(new URL("./stub-proposals.mjs", import.meta.url))], { stdio: "ignore" });
await new Promise(r => setTimeout(r, 800));
const open = async tab => { await page.goto(`${BASE}/findings/f1?tab=${tab}`, { waitUntil: "networkidle" }); await page.getByText("stub_flag").first().waitFor({ timeout: 15000 }); await page.waitForTimeout(500); };

try {
  await open("detective");
  check("no 'Demo data' badge in live mode", (await page.getByText("Demo data", { exact: true }).count()) === 0);
  check("detective: states references are shown by line (no symbols)", await page.getByText(/did not report enclosing functions, so references are shown by line/).isVisible());
  check("detective: flag + file + one line node, nothing invented", (await page.locator("[data-node]").count()) === 3 && (await page.locator("svg[aria-label^='Dependency graph'] path").count()) === 2);
  check("detective: header '1 file · 1 reference' without functions count", await page.getByText("1 file · 1 reference", { exact: true }).isVisible());

  await open("evidence");
  check("evidence: coverage not reported listed as missing", await page.getByTestId("evidence-missing").getByText("Scan coverage not reported").isVisible());
  check("evidence: last evaluation missing listed", (await page.getByTestId("evidence-missing").locator("li").count()) >= 2);

  await open("risk");
  const lvl = async f => (await page.getByTestId("risk-table").locator(`tr[data-factor="${f}"] td`).nth(2).innerText()).replace(/Risk:\s*/, "").trim();
  check("risk: conditions Unknown without context", (await lvl("conditions")) === "Unknown");
  check("risk: coverage Unknown when not reported", (await lvl("coverage")) === "Unknown");
  check("risk: overall Unknown (never defaults to low)", await page.getByText("Overall").locator("..").getByText("Unknown").isVisible());

  await open("timeline");
  check("timeline: no dated history → says so, no invented entries", await page.getByText("No dated history is available for this flag.").isVisible() && (await page.locator("[data-testid='lifecycle'] li").count()) === 0);
  const gaps = await page.getByTestId("lifecycle-gaps").innerText();
  check("timeline: gaps state missing creation, evaluation and scan times", /creation time is not available/.test(gaps) && /No evaluation data/.test(gaps) && /No completed scan time/.test(gaps), gaps.replace(/\n/g, " | "));

  // Impact report for a stub proposal (pending): no PR, no merge.
  await page.goto(`${BASE}/findings/f1`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Generate cleanup proposal" }).click();
  await page.waitForURL(/\/proposals\/p\d+$/, { timeout: 15000 });
  await page.goto(page.url() + "/report", { waitUntil: "networkidle" });
  await page.getByTestId("impact-report").waitFor({ timeout: 15000 });
  const reached = await page.locator("li[data-stage]").evaluateAll(els => Object.fromEntries(els.map(e => [e.dataset.stage, e.dataset.reached === "true"])));
  check("impact (live, pending): only 'proposed' reached", reached.proposed && !reached.approved && !reached.pr_created && !reached.merged, JSON.stringify(reached));
  check("impact (live): no demo label in report or markdown", (await page.getByText("Demo report").count()) === 0 && !/Demo data/.test(await page.getByTestId("impact-markdown").innerText()));
  check("impact (live): repository from connections", await page.getByTestId("impact-report").getByText("stub/repo").first().isVisible());
} finally {
  stub.kill();
  await browser.close();
}
console.log(`\n${pass}/${pass + fail} checks passed`);
console.log(`console/page errors: ${errors.length}`); errors.forEach(e => console.log("  " + e));
if (fail > 0 || errors.length) process.exitCode = 1;
