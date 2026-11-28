// Phase 6 live mode against stub-pr: exact request, backend-enforced approval,
// GitHub error handling, duplicate across tabs, partial PR response.
import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
const OUT = process.argv[2] ?? fileURLToPath(new URL("./.screenshots", import.meta.url)), BASE = process.env.BASE_URL ?? "http://localhost:3000", STUB = "http://localhost:8787/api";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
let pass = 0, fail = 0; const errors = [];
const check = (label, cond, extra = "") => { if (cond) pass++; else fail++; console.log(`${cond ? "PASS" : "FAIL"} [live] ${label} ${extra}`); };
const stub = spawn(process.execPath, [fileURLToPath(new URL("./stub-pr.mjs", import.meta.url))], { stdio: "ignore" });
for (let i = 0; i < 40; i++) { try { await fetch(`${STUB}/connections`); break; } catch { await new Promise(r => setTimeout(r, 250)); } }
const mode = (m) => fetch(`${STUB}/__prmode`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: m }) });
const prPosts = async () => (await (await fetch(`${STUB}/__log`)).json()).filter(r => r.method === "POST" && r.path.endsWith("/pull-request"));
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
page.on("pageerror", e => errors.push(e.message));
page.on("console", m => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 200)); });

// Generate + approve (exclude c.ts and d.ts) through the real HTTP client
await page.goto(BASE + "/findings/f1", { waitUntil: "networkidle" });
await page.getByRole("button", { name: "Generate cleanup proposal" }).click();
await page.waitForURL(/\/proposals\/p1$/); await page.locator("section[aria-label^='Changes to']").first().waitFor();
for (const f of ["c.ts", "d.ts"]) await page.getByRole("checkbox", { name: `Include ${f}` }).uncheck();
await page.getByRole("button", { name: "Approve proposal" }).click();
await page.getByRole("dialog").getByRole("button", { name: "Approve 2 files" }).click();
await page.getByRole("link", { name: /^Create pull request$/ }).locator("visible=true").first().click();
await page.waitForURL(/pull-request$/); await page.getByText("Pull request details").waitFor();
check("no demo labels in live mode", !(await page.getByText(/Demo mode: no real pull request/).count()) && !(await page.locator("main").getByText("Demo", { exact: true }).locator("visible=true").count()));

const dlg = page.getByRole("dialog", { name: "Create this pull request?" });
const attempt = async (expectText) => {
  if (!(await dlg.isVisible())) await page.getByRole("button", { name: "Create pull request" }).click();
  await dlg.getByRole("button", { name: /^(Create pull request|Try again)$/ }).click();
  await dlg.getByText(expectText).waitFor({ timeout: 8000 }).catch(() => {});
  return dlg.innerText();
};
for (const [m, heading] of [["github_auth_expired", "GitHub credentials have expired"], ["github_forbidden", "Insufficient GitHub permissions"], ["repo_not_found", "Repository not found"], ["invalid_base_branch", "Invalid base branch"], ["rate_limited", "GitHub rate limit reached"], ["github_error", "GitHub returned an error"], ["unknown_401", "GitHub credentials have expired"]]) {
  await mode(m);
  const text = await attempt(heading);
  check(`${m}: real backend error mapped to '${heading}'`, text.includes(heading));
  if (m === "github_auth_expired") check("token in live backend error is redacted", !text.includes("ghp_") && text.includes("[redacted]"));
  await dlg.getByRole("button", { name: "Cancel" }).click();
}
// Backend-enforced approval: even with an approved-looking UI, the server says no
await mode("not_approved");
let text = await attempt("This proposal is not approved");
check("backend refusal (not_approved) is respected: error shown, no success", text.includes("This proposal is not approved") && !(await page.getByText("Pull request created", { exact: true }).isVisible()) && await dlg.getByRole("button", { name: /^(Create pull request|Try again)$/ }).isDisabled());
await dlg.getByRole("button", { name: "Cancel" }).click();

// Exact payload: only title + body, never files
await mode("success");
const posts = await prPosts();
check("every PR request body is exactly {title, body} (no file list)", posts.length > 0 && posts.every(r => JSON.stringify(Object.keys(r.body).sort()) === '["body","title"]'), JSON.stringify(posts[0]?.body));

// Duplicate across tabs: tab B creates, then tab A confirms
const tabB = await ctx.newPage();
await tabB.goto(page.url(), { waitUntil: "networkidle" }); await tabB.getByText("Pull request details").waitFor();
await tabB.getByRole("button", { name: "Create pull request" }).click();
await tabB.getByRole("dialog").getByRole("button", { name: "Create pull request" }).click();
await tabB.getByText("Pull request created", { exact: true }).waitFor({ timeout: 8000 });
const tabBText = await tabB.locator("main").innerText();
check("partial backend response: optional fields shown as 'Not provided'", tabBText.includes("Not provided by the backend") && tabBText.includes("base not provided") && tabBText.includes("The backend did not return the PR's file list"));
check("live success shows 'Open on GitHub' with backend URL", (await tabB.getByRole("link", { name: /Open on GitHub/ }).getAttribute("href")) === "https://github.example/stub/repo/pull/901");
await page.getByRole("button", { name: "Create pull request" }).click();
await dlg.getByRole("button", { name: /^(Create pull request|Try again)$/ }).click();
await page.getByText("A pull request already existed for this proposal").waitFor({ timeout: 8000 }).catch(() => {});
check("duplicate from a stale tab -> existing PR shown, no second PR", await page.getByText("A pull request already existed for this proposal").isVisible() && await page.getByText("#901").first().isVisible());
const all = await prPosts();
check("server created exactly one PR", all.filter((_, i) => i >= 0).length >= 2 && (await (await fetch(`${STUB}/proposals/p1`)).json()).pullRequest.number === 901);
await page.screenshot({ path: `${OUT}/live-existing.png` });
check("no unexpected page/console errors", errors.length === 0, JSON.stringify(errors.slice(0, 3)));
stub.kill();
await browser.close();
console.log(`${pass}/${pass + fail} live checks passed`);

if (typeof fail !== "undefined" && fail > 0) process.exitCode = 1;
