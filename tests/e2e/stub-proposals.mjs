// TEST-ONLY stub of the provisional contract's finding + proposal endpoints
// (6, 7, 8, 9a, 9b), recording every request so the test can assert exactly
// what the real HTTP client sends. Not a backend implementation.
import http from "node:http";
const PORT = 8787, ORIGIN = "http://localhost:3000";
const log = []; // { method, path, body }
const iso = () => new Date().toISOString();
const finding = {
  id: "f1", flagKey: "stub_flag", status: "potentially_stale", confidence: "high", referenceCount: 1, cleanupRisk: "low",
  rationale: "Stub rationale.", evidenceSummary: "Stub evidence.", signals: [], references: [{ path: "a.ts", line: 1, snippet: "x" }],
  flagsmith: { enabled: false, lastEvaluatedAt: null, createdAt: null }, limitations: ["Stub limitation."], latestProposalId: null,
};
const proposals = new Map();
let seq = 0;
const newProposal = (rev = 1, files) => {
  const p = {
    id: `p${++seq}`, findingId: "f1", flagKey: "stub_flag", status: "pending_review", revision: rev, summary: "Stub summary.",
    files: files ?? [
      { path: "a.ts", changeType: "modified", explanation: "A.", diff: "@@ -1,2 +1,1 @@\n-if (flag) x()\n y()\n" },
      { path: "b.ts", changeType: "modified", explanation: "B.", before: "one\ntwo\n", after: "one\n" },
      { path: "c.ts", changeType: "modified", explanation: "C (no diff supplied)." },
      { path: "d.ts", changeType: "modified", explanation: "D (garbage diff).", diff: "this is not a diff" },
    ],
    includedFiles: null, suggestedPrTitle: "t", suggestedPrBody: "b", createdAt: iso(), decidedAt: null, decisionReason: null, pullRequest: null,
  };
  proposals.set(p.id, p); finding.latestProposalId = p.id; return p;
};
const server = http.createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", ORIGIN);
  res.setHeader("Access-Control-Allow-Credentials", "true");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
  let raw = "";
  req.on("data", c => (raw += c));
  req.on("end", () => {
    const p = new URL(req.url, `http://localhost:${PORT}`).pathname.replace(/^\/api/, "");
    const body = raw ? JSON.parse(raw) : null;
    if (p !== "/__log") log.push({ method: req.method, path: p, body });
    const send = (code, b) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(b)); };
    let m;
    if (p === "/__log") return send(200, log);
    if (p === "/connections") return send(200, { github: { status: "connected", repoFullName: "stub/repo", defaultBranch: "main", repoUrl: null, connectedAt: iso() }, flagsmith: { status: "connected", projectName: "Stub", environmentName: "Dev", connectedAt: iso() } });
    if (p === "/findings/f1") return send(200, finding);
    if (p === "/findings/f1/proposals" && req.method === "POST") return send(200, newProposal());
    if ((m = p.match(/^\/proposals\/([^/]+)$/))) { const x = proposals.get(m[1]); return x ? send(200, x) : send(404, { error: { code: "not_found", message: "No such proposal." } }); }
    if ((m = p.match(/^\/proposals\/([^/]+)\/decision$/))) {
      const x = proposals.get(m[1]);
      if (body.decision === "approve") Object.assign(x, { status: "approved", includedFiles: body.includedFiles, decidedAt: iso() });
      else Object.assign(x, { status: "rejected", decisionReason: body.reason ?? null, decidedAt: iso() });
      return send(200, x);
    }
    if ((m = p.match(/^\/proposals\/([^/]+)\/revision$/))) {
      const x = proposals.get(m[1]);
      Object.assign(x, { status: "revision_requested", decisionReason: body.note, decidedAt: iso() });
      return send(200, newProposal(x.revision + 1, x.files.filter(f => !(body.excludedFiles ?? []).includes(f.path))));
    }
    if (p === "/activity") return send(200, { events: [], nextCursor: null });
    if (p === "/scans/latest") return send(404, { error: { code: "not_found", message: "none" } });
    send(404, { error: { code: "not_found", message: `No route ${p}` } });
  });
});
server.listen(PORT, () => console.log("proposal stub up"));
