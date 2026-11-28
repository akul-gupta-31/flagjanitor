// Live mode against the proposal stub: exact HTTP requests, diff edge cases, error states.
import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
const OUT = process.argv[2] ?? fileURLToPath(new URL("./.screenshots", import.meta.url)), BASE = process.env.BASE_URL ?? "http://localhost:3000", STUB = "http://localhost:8787/api";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
let pass = 0, fail = 0; const errors = [];
const check = (label, cond, extra = "") => { if (cond) pass++; else fail++; console.log(`${cond ? "PASS" : "FAIL"} [live] ${label} ${extra}`); };
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("pageerror", e => errors.push(e.message));
page.on("console", m => { if (m.type() === "error" && !/Failed to load resource|ERR_CONNECTION_REFUSED|Failed to fetch/.test(m.text())) errors.push(m.text().slice(0, 200)); });
const stubLog = async () => (await (await fetch(`${STUB}/__log`)).json()).filter(r => r.method === "POST");

// Backend down: proposal page error with retry
await page.goto(BASE + "/proposals/p1", { waitUntil: "networkidle" });
await page.getByText("Could not load this proposal").waitFor({ timeout: 10000 }).catch(() => {});
check("proposal page: network error + Retry", await page.getByText("Could not load this proposal").isVisible() && await page.locator("main").getByRole("button", { name: "Retry" }).isVisible());

const stub = spawn(process.execPath, [fileURLToPath(new URL("./stub-proposals.mjs", import.meta.url))], { stdio: "ignore" });
for (let i = 0; i < 40; i++) { try { await fetch(`${STUB}/connections`); break; } catch { await new Promise(r => setTimeout(r, 250)); } }
await page.locator("main").getByRole("button", { name: "Retry" }).click();
await page.getByText("Proposal not found").waitFor({ timeout: 8000 }).catch(() => {});
check("Retry recovers -> backend 404 -> 'Proposal not found'", await page.getByText("Proposal not found").isVisible());

// Generate through the real HTTP client
await page.goto(BASE + "/findings/f1", { waitUntil: "networkidle" });
await page.getByRole("button", { name: "Generate cleanup proposal" }).click();
await page.waitForURL(/\/proposals\/p1$/, { timeout: 10000 }); await page.locator("section[aria-label^='Changes to']").first().waitFor();
let posts = await stubLog();
check("generate = POST /findings/f1/proposals", posts.length === 1 && posts[0].path === "/findings/f1/proposals", JSON.stringify(posts));
check("no demo labels in live mode", !(await page.getByText("Demo proposal").isVisible()) && !(await page.getByText(/Demo data:/).isVisible()));
const sec = (p) => page.locator(`section[aria-label='Changes to ${p}']`);
check("unified diff rendered (a.ts)", (await sec("a.ts").locator("tr.bg-diff-del\\/70").count()) === 1);
check("before/after rendered (b.ts)", await sec("b.ts").getByText("Computed from the before/after").isVisible() && (await sec("b.ts").locator("tr.bg-diff-del\\/70").count()) === 1);
check("missing diff stated, nothing fabricated (c.ts)", await sec("c.ts").getByText("did not supply a diff or file contents").isVisible() && (await sec("c.ts").locator("table").count()) === 0);
check("unparseable diff shown raw with warning (d.ts)", await sec("d.ts").getByText(/could not be parsed/).isVisible() && await sec("d.ts").getByText("this is not a diff").isVisible());
check("warnings mention missing + unparseable diffs", await page.getByText("1 file has no diff supplied by the backend.").isVisible() && await page.getByText(/1 diff could not be parsed/).isVisible());

// Revision sends note + excluded files
await page.getByRole("checkbox", { name: "Include c.ts" }).uncheck();
await page.getByRole("checkbox", { name: "Include d.ts" }).uncheck();
await page.getByRole("button", { name: "Request revision" }).click();
await page.getByRole("dialog").getByRole("textbox").fill("Please supply diffs for c.ts and d.ts");
check("live revision note: no mock-specific text", await page.getByRole("dialog").getByText("Only the backend can regenerate code").isVisible());
await page.getByRole("dialog").getByRole("button", { name: "Send revision request" }).click();
await page.waitForURL(/\/proposals\/p2$/, { timeout: 10000 }); await page.locator("section[aria-label^='Changes to']").first().waitFor();
posts = await stubLog();
const rev = posts.find(r => r.path === "/proposals/p1/revision");
check("revision = POST /proposals/p1/revision with note + excludedFiles", rev && rev.body.note === "Please supply diffs for c.ts and d.ts" && JSON.stringify([...rev.body.excludedFiles].sort()) === '["c.ts","d.ts"]', JSON.stringify(rev?.body));
check("revision 2 shows 2 files, no fake rewrite claim", (await page.locator("section[aria-label^='Changes to']").locator("visible=true").count()) === 2 && await page.getByText("Revision 2").isVisible() && !(await page.getByText(/Demo revision/).isVisible()));

// Approve sends includedFiles only
await page.getByRole("checkbox", { name: "Include b.ts" }).uncheck();
await page.getByRole("button", { name: "Approve proposal" }).click();
await page.getByRole("dialog").getByRole("button", { name: "Approve 1 file" }).click();
await page.getByText("No pull request has been created").waitFor({ timeout: 8000 });
posts = await stubLog();
const dec = posts.find(r => r.path === "/proposals/p2/decision");
check("approve = POST /proposals/p2/decision {approve, includedFiles:[a.ts]}", dec && dec.body.decision === "approve" && JSON.stringify(dec.body.includedFiles) === '["a.ts"]', JSON.stringify(dec?.body));
check("no PR endpoint called", !posts.some(r => r.path.endsWith("/pull-request")));
check("only expected POSTs were sent", posts.map(r => r.path).join(",") === "/findings/f1/proposals,/proposals/p1/revision,/proposals/p2/decision", posts.map(r => r.path).join(","));
await page.screenshot({ path: `${OUT}/live-approved.png` });
check("no unexpected page/console errors", errors.length === 0, JSON.stringify(errors.slice(0, 3)));
stub.kill();
await browser.close();
console.log(`${pass}/${pass + fail} live checks passed`);

if (typeof fail !== "undefined" && fail > 0) process.exitCode = 1;
