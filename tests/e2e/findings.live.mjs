// Live-mode error/empty states for findings list + detail. Starts with the stub backend DOWN.
import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
const OUT = process.argv[2] ?? fileURLToPath(new URL("./.screenshots", import.meta.url)), BASE = process.env.BASE_URL ?? "http://localhost:3000", STUB = "http://localhost:8787/api";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
let pass = 0, fail = 0; const errors = [];
const check = (label, cond, extra = "") => { if (cond) pass++; else fail++; console.log(`${cond ? "PASS" : "FAIL"} [live] ${label} ${extra}`); };
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.on("pageerror", e => errors.push(e.message));
page.on("console", m => { if (m.type() === "error" && !/Failed to load resource|ERR_CONNECTION_REFUSED|Failed to fetch/.test(m.text())) errors.push(m.text().slice(0, 200)); });

// Backend down
await page.goto(BASE + "/findings", { waitUntil: "networkidle" });
await page.getByText("Could not load findings").waitFor({ timeout: 10000 }).catch(() => {});
check("list: error state", await page.getByText("Could not load findings").isVisible());
check("list: readable network message + Retry", await page.getByText("Could not reach the FlagJanitor backend").first().isVisible() && await page.locator("main").getByRole("button", { name: "Retry" }).isVisible());
check("list: page header still shown", (await page.locator("main h1:visible").textContent()).includes("Findings"));
await page.screenshot({ path: `${OUT}/live-list-error.png` });
await page.goto(BASE + "/findings/fnd_x", { waitUntil: "networkidle" });
await page.getByText("Could not load this finding").waitFor({ timeout: 10000 }).catch(() => {});
check("detail: error state with Retry + back link", await page.getByText("Could not load this finding").isVisible() && await page.locator("main").getByRole("button", { name: "Retry" }).isVisible() && await page.getByRole("link", { name: "Back to findings" }).isVisible());

// Recover: stub up, Retry
const stub = spawn(process.execPath, [fileURLToPath(new URL("./stub-backend.mjs", import.meta.url))], { stdio: "ignore" });
for (let i = 0; i < 40; i++) { try { await fetch(`${STUB}/connections`); break; } catch { await new Promise(r => setTimeout(r, 250)); } }
await page.locator("main").getByRole("button", { name: "Retry" }).click();
await page.getByText("Finding not found").waitFor({ timeout: 8000 }).catch(() => {});
check("detail: Retry recovers -> backend 404 shown as 'Finding not found' (no retry)", await page.getByText("Finding not found").isVisible() && !(await page.locator("main").getByRole("button", { name: "Retry" }).isVisible()));
await page.goto(BASE + "/findings", { waitUntil: "networkidle" });
await page.getByText("Could not load findings").waitFor({ timeout: 5000 }).catch(() => {});
if (await page.getByText("Could not load findings").isVisible()) await page.locator("main").getByRole("button", { name: "Retry" }).click();
await page.getByText("No scan has run yet").waitFor({ timeout: 8000 }).catch(() => {});
check("list: Retry recovers -> no-scan empty state", await page.getByText("No scan has run yet").isVisible());

// Scan running, then completed with zero flags
await fetch(`${STUB}/scans`, { method: "POST" });
await page.reload({ waitUntil: "networkidle" });
await page.getByText("A scan is in progress").waitFor({ timeout: 8000 }).catch(() => {});
check("list: running scan state", await page.getByText("A scan is in progress").isVisible());
await page.waitForTimeout(6500);
await page.getByRole("button", { name: "Check again" }).click();
await page.getByText("The latest scan found no feature flags").waitFor({ timeout: 8000 }).catch(() => {});
check("list: completed scan with 0 flags -> empty state", await page.getByText("The latest scan found no feature flags").isVisible());
check("list: summary cards from backend summary", (await page.locator("section, main").getByText("Flags scanned").first().isVisible()));
await page.screenshot({ path: `${OUT}/live-list-empty.png` });
check("no unexpected page/console errors", errors.length === 0, JSON.stringify(errors.slice(0, 3)));
stub.kill();
await browser.close();
console.log(`${pass}/${pass + fail} live checks passed`);

if (typeof fail !== "undefined" && fail > 0) process.exitCode = 1;
