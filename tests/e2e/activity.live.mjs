// Live mode: Activity page error / empty / refresh against the original stub backend.
import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
const BASE = process.env.BASE_URL ?? "http://localhost:3000", STUB = "http://localhost:8787/api";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
let pass = 0, fail = 0; const errors = [];
const check = (label, cond, extra = "") => { if (cond) pass++; else fail++; console.log(`${cond ? "PASS" : "FAIL"} [live-activity] ${label} ${extra}`); };
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.on("pageerror", e => errors.push(e.message));
page.on("console", m => { if (m.type() === "error" && !/Failed to load resource|ERR_CONNECTION_REFUSED/.test(m.text())) errors.push(m.text().slice(0, 200)); });
await page.goto(BASE + "/activity", { waitUntil: "networkidle" });
await page.getByText("Could not load activity").waitFor({ timeout: 10000 }).catch(() => {});
check("backend down: error + Retry", await page.getByText("Could not load activity").isVisible() && await page.locator("main").getByRole("button", { name: "Retry" }).isVisible());
check("no demo label in live mode", !(await page.getByText("Demo events").isVisible()));
const stub = spawn(process.execPath, [fileURLToPath(new URL("./stub-backend.mjs", import.meta.url))], { stdio: "ignore" });
for (let i = 0; i < 40; i++) { try { await fetch(`${STUB}/connections`); break; } catch { await new Promise(r => setTimeout(r, 250)); } }
await page.locator("main").getByRole("button", { name: "Retry" }).click();
await page.getByText("No activity yet").waitFor({ timeout: 8000 }).catch(() => {});
check("Retry recovers -> empty state from real (empty) API", await page.getByText("No activity yet").isVisible());
await fetch(`${STUB}/scans`, { method: "POST" });
await page.getByRole("button", { name: "Refresh" }).click();
await page.getByText("Stub scan started.").waitFor({ timeout: 8000 }).catch(() => {});
check("Refresh shows the backend's new event with its own timestamp", await page.getByText("Stub scan started.").isVisible() && (await page.locator("main li[data-type='scan_started'] time").getAttribute("datetime")).endsWith("Z"));
check("repository context from live connections", await page.getByText("stub-org/stub-repo").first().isVisible());
check("no unexpected errors", errors.length === 0, JSON.stringify(errors.slice(0, 3)));
stub.kill(); await browser.close();
console.log(`${pass}/${pass + fail} live checks passed`);

if (typeof fail !== "undefined" && fail > 0) process.exitCode = 1;
