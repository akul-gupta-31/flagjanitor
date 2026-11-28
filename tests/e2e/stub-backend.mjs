// TEST-ONLY stub of the provisional API contract, used to verify the frontend's
// live mode. Not part of the project and not a backend implementation.
// Deliberately reports progress: null so the UI must not invent a percentage.
import http from "node:http";

const PORT = 8787, ORIGIN = "http://localhost:3000";
const scans = [];
const activity = [];
const iso = (t = Date.now()) => new Date(t).toISOString();
const log = (type, message) => activity.unshift({ id: `e${activity.length + 1}`, type, message, actor: "stub", createdAt: iso() });

function scanView(s) {
  const done = Date.now() - s.t0 > 6000;
  return { scanId: s.id, status: done ? "completed" : "running", startedAt: iso(s.t0), completedAt: done ? iso(s.t0 + 6000) : null,
           progress: null, currentStep: done ? null : "Analysing repository", commitSha: "stub123" };
}

const server = http.createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", ORIGIN);
  res.setHeader("Access-Control-Allow-Credentials", "true");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
  const send = (code, body) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(body)); };
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const p = url.pathname.replace(/^\/api/, "");
  let m;
  if (p === "/connections") return send(200, {
    github: { status: "connected", repoFullName: "stub-org/stub-repo", defaultBranch: "main", repoUrl: null, connectedAt: iso() },
    flagsmith: { status: "connected", projectName: "Stub project", environmentName: "Staging", connectedAt: iso() } });
  if (p === "/scans/latest") return scans.length ? send(200, scanView(scans.at(-1))) : send(404, { error: { code: "not_found", message: "No scans yet." } });
  if (p === "/scans" && req.method === "POST") { const s = { id: `scan${scans.length + 1}`, t0: Date.now() }; scans.push(s); log("scan_started", "Stub scan started."); return send(200, scanView(s)); }
  if ((m = p.match(/^\/scans\/([^/]+)$/))) { const s = scans.find(x => x.id === m[1]); return s ? send(200, scanView(s)) : send(404, { error: { code: "not_found", message: "Unknown scan" } }); }
  if ((m = p.match(/^\/scans\/([^/]+)\/findings$/))) {
    const s = scans.find(x => x.id === m[1]);
    if (!s) return send(404, { error: { code: "not_found", message: "Unknown scan" } });
    if (scanView(s).status !== "completed") return send(409, { error: { code: "scan_not_complete", message: "Scan still running." } });
    return send(200, { scan: scanView(s), summary: { totalFlags: 3, likelyActive: 1, potentiallyStale: 1, inconclusive: 1 }, findings: [] });
  }
  if (p === "/activity") return send(200, { events: activity.slice(0, Number(url.searchParams.get("limit") || 50)), nextCursor: null });
  send(404, { error: { code: "not_found", message: `No route ${p}` } });
});
server.listen(PORT, () => console.log(`stub backend on http://localhost:${PORT}/api`));
