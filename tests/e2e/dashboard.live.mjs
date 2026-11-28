import { fileURLToPath } from "node:url";
// Live-mode checks. Phase A: stub backend running. Phase B (arg "down"): backend unreachable.
import { chromium } from "playwright-core";
const [OUT, PHASE] = [process.argv[2] ?? fileURLToPath(new URL("./.screenshots", import.meta.url)), process.argv[3] ?? "up"];
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
let pass = 0, fail = 0; const errors = [];
const check = (label, cond, extra = "") => { if (cond) pass++; else fail++; console.log(`${cond ? "PASS" : "FAIL"} [live-${PHASE}] ${label} ${extra}`); };
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.on("pageerror", e => errors.push(e.message));
page.on("console", m => { if (m.type() === "error") errors.push(m.text().slice(0, 200)); });
await page.goto(BASE + "/", { waitUntil: "networkidle" });

if (PHASE === "up") {
  check("no demo banner in live mode", !(await page.getByText("Demo mode").isVisible()));
  await page.getByText("No scan results yet").waitFor({ timeout: 8000 }).catch(() => {});
  check("404 on /scans/latest -> 'no scans yet' state", await page.getByText("No scan results yet").isVisible());
  check("connections from real HTTP client", await page.locator("main").getByText("stub-org/stub-repo").first().isVisible());
  await page.getByRole("main").getByRole("button", { name: "Run scan" }).click();
  const bar = page.getByRole("progressbar");
  await bar.waitFor({ timeout: 8000 });
  check("progressbar has NO aria-valuenow (no invented %)", (await bar.getAttribute("aria-valuenow")) === null);
  check("explains backend reports no percentage", await page.getByText("The backend has not reported a percentage for this scan.").isVisible());
  check("no 'Simulated scan' label in live mode", !(await page.getByText("Simulated scan").isVisible()));
  check("no percentage text shown", !(await page.getByText(/\d+%/).first().isVisible().catch(() => false)));
  check("backend's current step shown", await page.getByText("Analysing repository").isVisible());
  await page.screenshot({ path: `${OUT}/live-scanning.png` });
  await bar.waitFor({ state: "detached", timeout: 15000 });
  await page.locator("section[aria-label='Scan summary']").waitFor({ timeout: 8000 }).catch(() => {});
  const total = await page.locator("section[aria-label='Scan summary'] a", { hasText: "Flags scanned" }).locator("span.tabular-nums").textContent().catch(() => null);
  check("summary loaded from backend after completion", total?.trim() === "3", `total=${total}`);
  check("activity loaded from backend", await page.getByText("Stub scan started.").isVisible());
  await page.screenshot({ path: `${OUT}/live-done.png` });
} else {
  await page.waitForTimeout(2500);
  check("scan load error shown", await page.getByText("Could not load the latest scan").isVisible());
  check("connection error shown", await page.getByText("Could not load connection status").first().isVisible());
  check("activity error shown", await page.getByText("Could not load activity").isVisible());
  check("network error message is readable", await page.getByText("Could not reach the FlagJanitor backend").first().isVisible());
  check("Run scan disabled without connections", await page.getByRole("main").getByRole("button", { name: "Run scan" }).isDisabled());
  check("retry buttons offered", (await page.getByRole("button", { name: "Retry" }).count()) >= 2);
  check("no misleading skeleton tiles while backend is down", (await page.locator("[aria-busy='true']").count()) === 0 && (await page.locator("section[aria-label='Scan summary']").count()) === 0);
  await page.screenshot({ path: `${OUT}/live-backend-down.png` });
  // Recovery: bring the stub up, click every Retry, expect data without a reload.
  const { spawn } = await import("node:child_process");
  const { fileURLToPath } = await import("node:url");
  const stub = spawn(process.execPath, [fileURLToPath(new URL("./stub-backend.mjs", import.meta.url))], { stdio: "ignore" });
  for (let i = 0; i < 40; i++) { try { await fetch("http://localhost:8787/api/connections"); break; } catch { await new Promise(r => setTimeout(r, 250)); } }
  while (await page.getByRole("button", { name: "Retry" }).count()) { await page.getByRole("button", { name: "Retry" }).first().click(); await page.waitForTimeout(700); }
  await page.getByText("No scan results yet").waitFor({ timeout: 8000 }).catch(() => {});
  check("Retry recovers scan state", await page.getByText("No scan results yet").isVisible());
  check("Retry recovers connections", await page.locator("main").getByText("stub-org/stub-repo").first().isVisible());
  check("Run scan enabled after recovery", await page.getByRole("main").getByRole("button", { name: "Run scan" }).isEnabled());
  await page.screenshot({ path: `${OUT}/live-recovered.png` });
  stub.kill();
}
const unexpected = errors.filter(e => !/Failed to load resource|ERR_CONNECTION_REFUSED|Failed to fetch/.test(e));
check("no unexpected page/console errors", unexpected.length === 0, JSON.stringify(unexpected.slice(0, 3)));
console.log(`${pass}/${pass + fail} live checks passed`);
await browser.close();

if (typeof fail !== "undefined" && fail > 0) process.exitCode = 1;
