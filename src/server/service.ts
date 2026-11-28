/**
 * The dashboard's server-side service: implements the endpoints the browser's
 * typed HTTP client calls (docs/API_CONTRACT.md) on top of Person A's backend.
 *
 * Person A provides: scans, findings, grounded briefs, proposals, revalidation, scan events.
 * Person B (this file) provides: the current-scan pointer, human review state,
 * GitHub pull requests and the human activity trail, as the handoff assigns.
 * Server only.
 */
import { createHash } from "node:crypto";
import type {
  ActivityEvent,
  ActivityPage,
  ActivityQuery,
  CleanupProposal,
  ConnectionStatus,
  CreatePullRequestRequest,
  FindingDetail,
  FindingsResponse,
  ProposalDecisionRequest,
  PullRequestInfo,
  ScanRun,
} from "@/types";
import { redactSecrets } from "@/lib/utils/redact";
import { fail, ServiceError } from "./errors";
import { createPullRequest as githubCreatePullRequest, type PrInput, type PrResult } from "./github";
import type { ServerConfig } from "./config";
import type { PersonAClient } from "./person-a/client";
import {
  mapConnections,
  mapEvents,
  mapFindingDetail,
  mapFindingSummary,
  mapProposal,
  mapScan,
  parseFindingId,
  selectTarget,
  summarize,
  type Selection,
} from "./person-a/map";
import type { PaFinding, PaScan } from "./person-a/types";
import type { ProposalRecord, Store } from "./store";

/** No sign-in exists yet, so the reviewer is recorded honestly as an unauthenticated local session. */
export const REVIEWER = "Dashboard reviewer (local session, not signed in)";
const TITLE_MAX = 256;
const BODY_MAX = 60_000;

export interface ServiceDeps {
  client: PersonAClient;
  config: ServerConfig;
  store: Store;
  now?: () => Date;
  createPr?: (input: PrInput) => Promise<PrResult>;
}

export function createService(deps: ServiceDeps) {
  const { client, config, store } = deps;
  const now = () => (deps.now ? deps.now() : new Date()).toISOString();
  const createPr = deps.createPr ?? githubCreatePullRequest;
  let seq = 0;

  function record(type: ActivityEvent["type"], message: string, meta: ActivityEvent["meta"], actor = REVIEWER) {
    store.events.push({ id: `dash:${Date.now()}:${++seq}`, type, message: redactSecrets(message), actor, createdAt: now(), meta });
  }

  async function selection(): Promise<Selection> {
    const c = await client.connections();
    const sel = selectTarget(c, config.backendMode, config.backendRepository);
    if ("error" in sel) fail(409, "backend_target", sel.error);
    return sel as Selection;
  }

  async function scanHead(scanId: string): Promise<PaScan> {
    const cached = store.scans.get(scanId);
    if (cached) return cached;
    const head = await client.scan(scanId);
    store.scans.set(scanId, head);
    return head;
  }

  async function findingsOf(scanId: string): Promise<PaFinding[]> {
    const cached = store.findings.get(scanId);
    if (cached) return cached;
    const list = await client.findings(scanId);
    store.findings.set(scanId, list);
    return list;
  }

  async function refreshEvents(scanId: string) {
    try {
      store.backendEvents.set(scanId, mapEvents(scanId, await client.events(scanId)));
    } catch {
      // Expired or unreachable: keep the cached copy. The activity page shows what is known.
    }
  }

  function latestProposalId(repositoryId: string, flagKey: string): string | null {
    return store.latestProposal.get(`${repositoryId}:${flagKey}`) ?? null;
  }

  function proposalRecord(id: string): ProposalRecord {
    const rec = store.proposals.get(id);
    if (!rec) fail(404, "not_found", "Proposal not found. It may have been created before the dashboard server restarted.");
    return rec!;
  }

  function view(rec: ProposalRecord): CleanupProposal {
    const head = store.scans.get(rec.scanId)!;
    const finding = store.findings.get(rec.scanId)?.find((f) => f.flag_key === rec.flagKey) ?? null;
    return mapProposal(rec.proposal, head, rec.review, finding);
  }

  return {
    async connections(): Promise<ConnectionStatus> {
      const c = await client.connections();
      const sel = selectTarget(c, config.backendMode, config.backendRepository);
      if ("error" in sel) fail(409, "backend_target", sel.error);
      const s = sel as Selection;
      let flagsmith: { projects: { id: number; name: string }[]; environments: { id: number; name: string }[] } | { error: string };
      try {
        const [projects, environments] = await Promise.all([client.projects(s.mode), client.environments(s.mode)]);
        flagsmith = { projects, environments };
      } catch (e) {
        flagsmith = { error: e instanceof ServiceError ? `${e.message} (${e.code})` : "Flagsmith status could not be read." };
      }
      return mapConnections(c, s, flagsmith, Boolean(config.githubWriteToken));
    },

    async startScan(): Promise<ScanRun> {
      const sel = await selection();
      const head = await client.startScan(sel.mode, sel.repository.id);
      store.scans.set(head.scan_id, head);
      store.latestScanId = head.scan_id;
      // Fetch findings and events now, so results stay viewable after the backend's 1-hour expiry.
      await Promise.all([findingsOf(head.scan_id).catch(() => undefined), refreshEvents(head.scan_id)]);
      return mapScan(head);
    },

    async latestScan(): Promise<ScanRun> {
      if (!store.latestScanId) fail(404, "not_found", "No scan has been run from this dashboard yet.");
      return mapScan(await scanHead(store.latestScanId!));
    },

    async scan(scanId: string): Promise<ScanRun> {
      return mapScan(await scanHead(scanId));
    },

    async findings(scanId: string): Promise<FindingsResponse> {
      const [head, list] = await Promise.all([scanHead(scanId), findingsOf(scanId)]);
      const findings = list.map((f) => mapFindingSummary(scanId, f));
      return { scan: mapScan(head), summary: summarize(findings), findings };
    },

    async finding(findingId: string): Promise<FindingDetail> {
      const ref = parseFindingId(findingId);
      if (!ref) fail(404, "not_found", "Finding not found.");
      const { scanId, flagKey } = ref!;
      const head = await scanHead(scanId);
      // One backend inspection per finding: it logs an event and may call the model.
      let pending = store.inspections.get(findingId);
      if (!pending) {
        pending = client.inspect(scanId, flagKey);
        store.inspections.set(findingId, pending);
        pending.catch(() => store.inspections.delete(findingId)); // allow a retry after a failure
      }
      const { finding, brief } = await pending;
      return mapFindingDetail(head, finding, brief, latestProposalId(head.repository.id, flagKey));
    },

    async generateProposal(findingId: string): Promise<CleanupProposal> {
      const ref = parseFindingId(findingId);
      if (!ref) fail(404, "not_found", "Finding not found.");
      const { scanId, flagKey } = ref!;
      const head = await scanHead(scanId);
      await findingsOf(scanId);
      // The backend refuses (409 proposal_blocked, with blockers) when its policy withholds a patch.
      const p = await client.propose(scanId, flagKey);
      const existing = store.proposals.get(p.proposal_id);
      // Same ID = same repository, base revision, evidence and bytes: keep the existing human review,
      // unless it was rejected, in which case asking again starts a fresh review of those bytes.
      const rec: ProposalRecord = existing && existing.review.status !== "rejected"
        ? { ...existing, scanId, proposal: p }
        : {
            scanId,
            flagKey,
            repositoryId: head.repository.id,
            proposal: p,
            review: { status: "pending_review", includedFiles: null, createdAt: now(), decidedAt: null, decisionReason: null, pullRequest: null, validatedAt: null },
          };
      store.proposals.set(p.proposal_id, rec);
      store.latestProposal.set(`${head.repository.id}:${flagKey}`, p.proposal_id);
      await refreshEvents(scanId);
      return view(rec);
    },

    async getProposal(id: string): Promise<CleanupProposal> {
      return view(proposalRecord(id));
    },

    async decide(id: string, body: ProposalDecisionRequest): Promise<CleanupProposal> {
      const rec = proposalRecord(id);
      if (rec.review.status !== "pending_review")
        fail(409, "already_decided", "This proposal has already been decided. Generate a new proposal to review again.");
      const meta = { scanId: rec.scanId, flagKey: rec.flagKey, proposalId: id, findingId: `${rec.scanId}~${rec.flagKey}` };
      const paths = rec.proposal.changes.map((c) => c.path);
      if (body?.decision === "approve") {
        const files = body.includedFiles;
        if (!Array.isArray(files) || files.some((f) => typeof f !== "string")) fail(400, "validation_error", "includedFiles must be a list of file paths.");
        const unique = [...new Set(files)];
        if (unique.length === 0) fail(422, "no_approved_files", "Approve at least one file.");
        const unknown = unique.filter((f) => !paths.includes(f));
        if (unknown.length) fail(400, "validation_error", `Not part of this proposal: ${unknown.join(", ")}.`);
        rec.review = { ...rec.review, status: "approved", includedFiles: paths.filter((p) => unique.includes(p)), decidedAt: now() };
        record("proposal_approved", `Proposal for ${rec.flagKey} approved (${unique.length} of ${paths.length} file${paths.length === 1 ? "" : "s"}).`, meta);
      } else if (body?.decision === "reject") {
        const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 1000) : "";
        rec.review = { ...rec.review, status: "rejected", decidedAt: now(), decisionReason: reason || null };
        record("proposal_rejected", `Proposal for ${rec.flagKey} rejected${reason ? `: ${reason}` : "."}`, meta);
      } else {
        fail(400, "validation_error", 'decision must be "approve" or "reject".');
      }
      return view(rec);
    },

    revision(): never {
      return fail(
        501,
        "revision_unsupported",
        "Person A's backend has no revision endpoint. Reject this proposal and rescan, or make the change by hand.",
      );
    },

    async createPullRequest(id: string, body: CreatePullRequestRequest): Promise<PullRequestInfo> {
      const rec = proposalRecord(id);
      const meta = { scanId: rec.scanId, flagKey: rec.flagKey, proposalId: id, findingId: `${rec.scanId}~${rec.flagKey}` };
      const title = typeof body?.title === "string" ? body.title.trim() : "";
      const prBody = typeof body?.body === "string" ? body.body : "";
      if (!title) fail(400, "validation_error", "A pull request title is required.");
      if (title.length > TITLE_MAX) fail(400, "validation_error", `The title must be ${TITLE_MAX} characters or fewer.`);
      if (prBody.length > BODY_MAX) fail(400, "validation_error", "The description is too long.");
      if (rec.review.pullRequest) {
        record("pr_existing_detected", `Existing pull request #${rec.review.pullRequest.number} found for ${rec.flagKey}; no new pull request created.`, { ...meta, pullRequestUrl: rec.review.pullRequest.url }, "FlagJanitor");
        fail(409, "already_exists", `Pull request #${rec.review.pullRequest.number} already exists for this proposal.`);
      }
      if (rec.review.status !== "approved") fail(409, "not_approved", "A pull request can only be created for an approved proposal.");
      const included = rec.review.includedFiles ?? [];
      if (!included.length) fail(422, "no_approved_files", "The approval contains no files, so there is nothing to put in a pull request.");
      if (rec.prInFlight) return (await rec.prInFlight) as PullRequestInfo; // a retry joins the attempt in flight

      const head = store.scans.get(rec.scanId)!;
      const attempt = (async (): Promise<PullRequestInfo> => {
        try {
          if (head.mode === "demo" || rec.proposal.base_revision.startsWith("fixture-"))
            fail(409, "fixture_revision", "This proposal comes from Person A's offline fixture. Only a live GitHub commit can be a pull-request base, so nothing was sent to GitHub.");
          if (!head.repository.github)
            fail(409, "no_github_repository", "The scanned repository is a local checkout without a GitHub repository, so no pull request can be opened.");
          if (!config.githubWriteToken)
            fail(503, "github_unconfigured", "GitHub write access is not configured on the dashboard server (GITHUB_WRITE_TOKEN), so no pull request was created.");

          record("pr_creation_started", `Creating a pull request in ${head.repository.github} for ${rec.flagKey} (${included.length} approved file${included.length === 1 ? "" : "s"}).`, meta);
          // Point-in-time recheck by the backend: code and Flagsmith evidence unchanged.
          const v = await client.validate(rec.scanId, id);
          rec.review = { ...rec.review, validatedAt: v.checked_at };
          await refreshEvents(rec.scanId);

          const files = rec.proposal.changes
            .filter((c) => included.includes(c.path))
            .map((c) => ({ path: c.path, content: c.content, beforeBlobSha: c.before_blob_sha, afterBlobSha: c.after_blob_sha }));
          const includedHash = createHash("sha256").update(JSON.stringify([...included].sort())).digest("hex").slice(0, 6);
          const branch = `flagjanitor/${rec.flagKey.replace(/[^A-Za-z0-9._-]/g, "-")}-${id.slice(0, 12)}-${includedHash}`;
          const pr = await createPr({
            api: config.githubApi,
            token: config.githubWriteToken!,
            repo: head.repository.github!,
            baseBranch: head.repository.ref,
            baseRevision: rec.proposal.base_revision,
            branch,
            title,
            body: prBody,
            files,
          });
          const info: PullRequestInfo = {
            url: pr.url,
            number: pr.number,
            status: pr.state,
            branch: pr.branch,
            createdAt: pr.createdAt,
            title,
            baseBranch: pr.baseBranch,
            repoFullName: head.repository.github!,
            files: files.map((f) => f.path),
          };
          rec.review = { ...rec.review, status: "pr_created", pullRequest: info };
          record(
            pr.existing ? "pr_existing_detected" : "pr_created",
            pr.existing
              ? `Existing pull request #${pr.number} found for ${rec.flagKey}; no new pull request created.`
              : `Pull request #${pr.number} opened in ${head.repository.github}: “${title}” (${files.length} file${files.length === 1 ? "" : "s"}).`,
            { ...meta, pullRequestUrl: pr.url },
          );
          return info;
        } catch (e) {
          const msg = e instanceof ServiceError ? e.message : "Unexpected error.";
          record("pr_creation_failed", `Pull request for ${rec.flagKey} not created: ${msg}`, meta, "FlagJanitor");
          throw e;
        } finally {
          rec.prInFlight = undefined;
        }
      })();
      rec.prInFlight = attempt;
      return attempt;
    },

    async activity(query: ActivityQuery = {}): Promise<ActivityPage> {
      if (store.latestScanId) await refreshEvents(store.latestScanId);
      const all = [...[...store.backendEvents.values()].flat(), ...store.events]
        .map((e, i) => ({ e, i }))
        .sort((a, b) => Date.parse(b.e.createdAt) - Date.parse(a.e.createdAt) || b.i - a.i)
        .map(({ e }) => e);
      const limit = Math.min(Math.max(query.limit ?? 50, 1), 200);
      const start = query.before ? all.findIndex((e) => e.id === query.before) + 1 : 0;
      if (query.before && start === 0) fail(400, "validation_error", "Unknown activity cursor.");
      const events = all.slice(start, start + limit);
      return { events, nextCursor: start + limit < all.length ? events[events.length - 1].id : null };
    },
  };
}

export type DashboardService = ReturnType<typeof createService>;
