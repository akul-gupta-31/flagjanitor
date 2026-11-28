// Run with: npm run test:unit
// The dashboard's server-side client against Person A's REAL HTTP server, started here on a
// random local port with its own random token (fixture mode; no network beyond loopback).
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import { createJiti } from "jiti";
import { fileURLToPath } from "node:url";
const ROOT = fileURLToPath(new URL("../../src", import.meta.url)).split(String.fromCharCode(92)).join("/");
const SERVER = fileURLToPath(new URL("../../person-a-backend/src/server.mjs", import.meta.url));
const jiti = createJiti(import.meta.url, { alias: { "@": ROOT } });
const { createPersonAClient } = await jiti.import(`${ROOT}/server/person-a/client.ts`);
let pass = 0, fail = 0;
const ok = (c, m, x = "") => { if (c) pass++; else fail++; console.log(`${c ? "ok  " : "FAIL"} ${m} ${x}`); };
const code = async (fn) => { try { await fn(); return "ok"; } catch (e) { return `${e.status}:${e.code}`; } };
const freePort = () => new Promise((res) => { const s = createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => res(port)); }); });

const port = await freePort();
const token = randomBytes(24).toString("hex");
const proc = spawn(process.execPath, [SERVER], { env: { ...process.env, PORT: String(port), FLAGJANITOR_API_TOKEN: token }, stdio: ["ignore", "pipe", "pipe"] });
await new Promise((res, rej) => { proc.stdout.on("data", (d) => /listening/.test(String(d)) && res()); proc.on("exit", (c) => rej(new Error(`backend exited ${c}`))); setTimeout(() => rej(new Error("backend did not start")), 10000); });
const baseUrl = `http://127.0.0.1:${port}`;

try {
  const client = createPersonAClient({ baseUrl, token });
  const c = await client.connections();
  ok(c.schema_version === 1 && c.modes.join() === "demo", "connections over HTTP with the bearer token");
  const s = await client.startScan("demo", "demo");
  ok(s.status === "completed" && s.metrics.flags_inspected === 5, "POST /v1/scans returns a completed scan (5 flags)");
  ok((await client.findings(s.scan_id)).length === 5, "findings listed");
  const ins = await client.inspect(s.scan_id, "invoice_v2");
  ok(ins.brief.mode === "deterministic" && ins.finding.blockers[0].code === "segment_rule", "inspect returns finding + grounded brief");
  const p = await client.propose(s.scan_id, "checkout_v2");
  ok(p.requires_human_approval === true && p.changes.length === 1, "proposal requires human approval");
  ok((await client.validate(s.scan_id, p.proposal_id)).valid === true, "revalidation passes on unchanged evidence");
  ok((await client.events(s.scan_id)).some((e) => e.action === "proposal_revalidated"), "events record the revalidation");

  // Failure scenarios, all reported with the backend's own code and message.
  ok((await code(() => createPersonAClient({ baseUrl, token: "wrong" }).connections())) === "401:unauthorized", "invalid credentials → 401 unauthorized");
  ok((await code(() => createPersonAClient({ baseUrl, token: null }).connections())) === "401:unauthorized", "missing credentials → 401 unauthorized");
  ok((await code(() => client.scan("00000000-0000-0000-0000-000000000000"))) === "404:scan_expired", "unknown or expired scan → 404 scan_expired");
  ok((await code(() => client.inspect(s.scan_id, "no_such_flag"))) === "404:unknown_flag", "invalid flag → 404 unknown_flag");
  ok((await code(() => client.validate(s.scan_id, "f".repeat(64)))) === "404:unknown_proposal", "unknown proposal → 404 unknown_proposal");
  ok((await code(() => client.propose(s.scan_id, "invoice_v2"))) === "409:proposal_blocked", "blocked flag → 409 proposal_blocked");
  ok((await code(() => client.projects("live"))) === "503:live_unconfigured", "live mode without Flagsmith credentials → 503 live_unconfigured");
  ok((await code(() => client.startScan("live", "demo"))) === "400:bad_repository", "mismatched mode/repository → 400 bad_repository");
  const browserStyle = await fetch(`${baseUrl}/v1/connections`, { headers: { Authorization: `Bearer ${token}`, Origin: "http://localhost:3000" } });
  ok(browserStyle.status === 403 && (await browserStyle.json()).error.code === "server_only", "browser-origin requests are refused (why the dashboard calls it server-side)");
  const deadPort = await freePort();
  ok((await code(() => createPersonAClient({ baseUrl: `http://127.0.0.1:${deadPort}`, token }).connections())) === "502:backend_unreachable", "backend unavailable → 502 backend_unreachable");
} finally {
  proc.kill();
}
console.log(`\n${pass}/${pass + fail} person-a HTTP checks passed`);
if (fail > 0) process.exitCode = 1;
