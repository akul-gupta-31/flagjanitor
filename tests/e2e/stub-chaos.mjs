// TEST-ONLY configurable stub for resilience tests. Not a backend implementation.
// Normal responses follow the provisional contract; the test overrides any
// route with POST /__set {method, path, status?, body?, raw?, delay?, drop?}
// and clears overrides with POST /__reset. GET /__log lists received requests.
import http from "node:http";
const PORT = 8787, ORIGIN = "http://localhost:3000";
const iso = () => new Date().toISOString();
let log = [], overrides = new Map(), seq = 0;

const scan = { scanId: "s1", status: "completed", startedAt: iso(), completedAt: iso(), progress: 100, currentStep: null, commitSha: "abc1234" };
const finding = {
  id: "f1", flagKey: "chaos_flag", status: "potentially_stale", confidence: "medium", referenceCount: 2, cleanupRisk: "low",
  rationale: "Stub rationale.", evidenceSummary: "Stub evidence.", signals: [],
  references: [{ path: "src/a.ts", line: 3, snippet: "if (flags.isEnabled('chaos_flag'))" }, { path: "src/b.ts", line: 9, snippet: "flags.isEnabled('chaos_flag')" }],
  flagsmith: { enabled: false, lastEvaluatedAt: null, createdAt: null }, limitations: ["Stub limitation."], latestProposalId: null,
};
const defaults = {
  "GET /connections": () => ({ github: { status: "connected", repoFullName: "stub/chaos", defaultBranch: "main", repoUrl: null, connectedAt: iso() }, flagsmith: { status: "connected", projectName: "Chaos", environmentName: "Prod", connectedAt: iso() } }),
  "GET /scans/latest": () => scan,
  "GET /scans/s1": () => scan,
  "GET /scans/s1/findings": () => ({ scan, summary: { totalFlags: 1, likelyActive: 0, potentiallyStale: 1, inconclusive: 0 }, findings: [{ id: "f1", flagKey: "chaos_flag", status: "potentially_stale", confidence: "medium", referenceCount: 2, cleanupRisk: "low" }] }),
  "GET /findings/f1": () => finding,
  "POST /findings/f1/proposals": () => {
    const id = `p${++seq}`; finding.latestProposalId = id;
    return { id, findingId: "f1", flagKey: "chaos_flag", status: "pending_review", revision: 1, summary: "s", files: [{ path: "src/a.ts", changeType: "modified", explanation: "x", diff: "@@ -3,1 +3,0 @@\n-if (flags.isEnabled('chaos_flag')) x()\n" }], includedFiles: null, suggestedPrTitle: "t", suggestedPrBody: "b", createdAt: iso(), decidedAt: null, decisionReason: null, pullRequest: null };
  },
  "GET /activity": () => ({ events: [], nextCursor: null }),
};

http.createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", ORIGIN);
  res.setHeader("Access-Control-Allow-Credentials", "true");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const path = new URL(req.url, `http://localhost:${PORT}`).pathname.replace(/^\/api/, "");
    const key = `${req.method} ${path}`;
    const send = (status, body) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(typeof body === "string" ? body : JSON.stringify(body)); };
    if (path === "/__log") return send(200, log);
    if (path === "/__reset") { overrides = new Map(); log = []; return send(200, {}); }
    if (path === "/__set") { const o = JSON.parse(raw); overrides.set(`${o.method ?? "GET"} ${o.path}`, o); return send(200, {}); }
    log.push({ method: req.method, path, at: Date.now() });
    const o = overrides.get(key);
    const respond = () => {
      if (o?.drop) return req.socket.destroy();
      if (o && "raw" in o) { res.writeHead(o.status ?? 200, { "Content-Type": "application/json" }); return res.end(o.raw); }
      if (o && ("status" in o || "body" in o)) return send(o.status ?? 200, o.body ?? "");
      const d = defaults[key];
      return d ? send(200, d()) : send(404, { error: { code: "not_found", message: `No route ${path}` } });
    };
    if (o?.delay) setTimeout(respond, o.delay); else respond();
  });
}).listen(PORT, () => console.log(`chaos stub on ${PORT}`));
