// Live mode against a configurable TEST STUB (stub-chaos.mjs): slow responses,
// auth failures, missing repository / Flagsmith project, rate limits, empty and
// malformed responses, incomplete findings, network failures, timeouts and
// duplicate submissions. This is NOT a test against real GitHub or Flagsmith.
import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
const BASE = process.env.BASE_URL ?? "http://localhost:3000", STUB = "http://localhost:8787/api";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
let pass = 0, fail = 0; const errors = [];
const check = (label, cond, extra = "") => { if (cond) pass++; else fail++; console.log(`${cond ? "PASS" : "FAIL"} [resilience] ${label} ${extra}`); };
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|ERR_CONNECTION_REFUSED|ERR_EMPTY_RESPONSE|Failed to fetch|ERR_CONNECTION_RESET/.test(m.text())) errors.push(m.text().slice(0, 200)); });

const stub = spawn(process.execPath, [fileURLToPath(new URL("./stub-chaos.mjs", import.meta.url))], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 800));
const post = (p, b = {}) => fetch(`${STUB}${p}`, { method: "POST", body: JSON.stringify(b) });
const set = (o) => post("/__set", o);
const reset = () => post("/__reset");
const main = () => page.locator("main");
const shows = (text, timeout = 10000) => main().getByText(text).first().waitFor({ timeout }).then(() => true, () => false);
const go = (path) => page.goto(BASE + path, { waitUntil: "domcontentloaded" });
const FAKE_TOKEN = "ghp_" + "A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8";

try {
  // ---- Authentication failure (401 with backend body containing a token)
  await reset();
  await set({ path: "/connections", status: 401, body: { error: { code: "unauthorized", message: `Session expired, sign in again (token ${FAKE_TOKEN}).` } } });
  await go("/settings");
  check("401: backend message shown with Retry", await shows("Session expired, sign in again") && await main().getByRole("button", { name: "Retry" }).first().isVisible());
  check("401: token in backend error is redacted from the page", !(await page.content()).includes(FAKE_TOKEN));
  await reset();
  await main().getByRole("button", { name: "Retry" }).first().click();
  check("401: Retry after recovery shows connections", await shows("stub/chaos"));

  // ---- Missing repository / missing Flagsmith project (reported by the backend)
  await set({ path: "/connections", status: 200, body: { github: { status: "error", repoFullName: "stub/missing", defaultBranch: null, repoUrl: null, connectedAt: null, error: `Repository stub/missing not found or access denied (${FAKE_TOKEN})` }, flagsmith: { status: "error", projectName: null, environmentName: null, connectedAt: null, error: "Flagsmith project not found" } } });
  await go("/settings");
  check("missing repository: GitHub error shown", await shows("Repository stub/missing not found or access denied"));
  check("missing Flagsmith project: Flagsmith error shown", await shows("Flagsmith project not found"));
  check("connection error text is redacted", !(await page.content()).includes(FAKE_TOKEN));
  await go("/");
  check("dashboard: Run scan disabled while connections are in error", await page.getByRole("button", { name: /Run scan/ }).first().isDisabled().catch(() => false));
  await reset();

  // ---- Slow response: loading state, then data (no infinite loading)
  await set({ path: "/scans/s1/findings", delay: 4000 });
  await go("/findings");
  await page.waitForTimeout(1500);
  const earlyVisible = await main().getByText("chaos_flag").first().isVisible().catch(() => false);
  check("slow (4 s): loading shown, data not yet rendered", !earlyVisible && (await page.locator("main .animate-pulse").count()) > 0);
  check("slow (4 s): data appears when the response arrives", await shows("chaos_flag", 10000));
  await reset();

  // ---- Rate limit without a body
  await set({ path: "/scans/s1/findings", status: 429, body: "" });
  await go("/findings");
  check("429: specific rate-limit guidance + Retry", await shows("Too many requests (HTTP 429). Wait a minute, then retry.") && await main().getByRole("button", { name: "Retry" }).first().isVisible());
  await reset();
  await main().getByRole("button", { name: "Retry" }).first().click();
  check("429: Retry recovers", await shows("chaos_flag"));

  // ---- Empty and malformed 200 responses
  await set({ path: "/scans/s1/findings", status: 200, body: "" });
  await go("/findings");
  check("empty 200: 'empty response' error, not an empty list", await shows("The backend returned an empty response.") && !(await main().getByText("No flags").first().isVisible().catch(() => false)));
  await set({ path: "/scans/s1/findings", status: 200, raw: "<html>Bad gateway</html>" });
  await go("/findings");
  check("malformed 200: 'not valid JSON' error", await shows("not valid JSON"));
  await set({ path: "/scans/s1/findings", status: 200, body: { scan: { scanId: "s1" }, summary: {} } });
  await go("/findings");
  check("findings without array: clear 'incomplete' error", await shows("The backend response is incomplete: the findings list has no findings array"));
  await set({ path: "/scans/s1/findings", status: 502, body: "" });
  await go("/findings");
  check("502: internal-error guidance", await shows("The backend had an internal error (HTTP 502)"));
  await reset();

  // ---- Incomplete finding: renders, gaps stated, nothing read as negative evidence
  await set({ path: "/findings/f1", status: 200, body: { id: "f1", flagKey: "chaos_flag", status: "potentially_stale", confidence: "medium", cleanupRisk: "low", referenceCount: 2 } });
  await go("/findings/f1");
  check("incomplete finding: page renders with stated gaps", await shows("did not return code reference details") && await shows("Flagsmith state was not included"));
  check("incomplete finding: missing explanation stated plainly", await shows("No explanation was provided by the backend."));
  await go("/findings/f1?tab=detective");
  check("incomplete finding: Detective says details were not returned (not 'no references')", await shows("reported 2 reference(s) but returned no details"));
  await go("/findings/f1?tab=risk");
  await shows("What could break? Risk preview");
  check("incomplete finding: overall risk Unknown", await main().getByText("Overall").locator("..").getByText("Unknown").isVisible().catch(() => false));
  await go("/findings/f1?tab=evidence");
  check("incomplete finding: unknown Flagsmith state listed as missing, not as disabled", await shows("Evidence Intelligence") && !(await page.getByTestId("evidence-supporting").getByText(/Disabled/).count()));

  // ---- Invalid finding (unknown classification)
  await set({ path: "/findings/f1", status: 200, body: { id: "f1", flagKey: "chaos_flag", status: "safe_to_delete", confidence: "high", cleanupRisk: "low", referenceCount: 0 } });
  await go("/findings/f1");
  check("invalid classification ('safe_to_delete') rejected with a clear error", await shows("has no valid classification"));

  // ---- Network failure (connection dropped)
  await set({ path: "/findings/f1", drop: true });
  await go("/findings/f1");
  check("network failure: readable message + Retry", await shows("Could not reach the FlagJanitor backend") && await main().getByRole("button", { name: "Retry" }).first().isVisible());
  await reset();

  // ---- Latest scan fails: timeline still renders (no endless skeleton)
  await set({ path: "/scans/latest", status: 500, body: "" });
  await go("/findings/f1?tab=timeline");
  check("latest scan 500: timeline renders without the scan entry", await shows("Lifecycle timeline") && await shows("No completed scan time is available"));
  await reset();

  // ---- Duplicate submission: slow generate, repeated clicks → one POST
  await set({ method: "POST", path: "/findings/f1/proposals", delay: 2500 });
  await go("/findings/f1");
  const gen = main().getByRole("button", { name: "Generate cleanup proposal" });
  await gen.waitFor({ timeout: 10000 });
  await gen.click();
  await main().getByRole("button", { name: /Drafting proposal/ }).click({ force: true, timeout: 2000 }).catch(() => {});
  await main().getByRole("button", { name: /Drafting proposal/ }).click({ force: true, timeout: 2000 }).catch(() => {});
  await page.waitForURL(/\/proposals\/p\d+$/, { timeout: 15000 }).catch(() => {});
  const posts = (await (await fetch(`${STUB}/__log`)).json()).filter((r) => r.method === "POST" && r.path === "/findings/f1/proposals").length;
  check("duplicate clicks during a slow generate send exactly one POST", posts === 1, `POSTs=${posts}`);
  check("navigates to the single new proposal", /\/proposals\/p1$/.test(page.url()), page.url());
  await reset();

  // ---- Timeout (backend never answers within the 30 s default limit; the findings list uses it.
  // Finding details allow 60 s because a backend may wait for a model-written brief.)
  await set({ path: "/scans/s1/findings", delay: 40000 });
  await go("/findings");
  check("timeout: 'timed out' message after the request limit (no infinite loading)", await shows("The request timed out", 40000));
  await reset();
} finally {
  stub.kill();
  await browser.close();
}
console.log(`\n${pass}/${pass + fail} checks passed`);
console.log(`console/page errors: ${errors.length}`); errors.forEach((e) => console.log("  " + e));
if (fail > 0 || errors.length) process.exitCode = 1;
