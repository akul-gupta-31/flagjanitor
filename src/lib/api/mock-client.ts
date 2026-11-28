/**
 * MOCK backend client — DEMO DATA ONLY.
 *
 * Simulates Person A's backend in the browser so the UI can be built and
 * demonstrated before the real API exists. It implements the same
 * FlagJanitorApi interface as http-client.ts but shares no code with it.
 *
 * - State lives in memory and is mirrored to localStorage (demo data only,
 *   never secrets) so it survives reloads, new tabs and browser restarts, and
 *   open tabs stay in sync via the "storage" event. "Reset demo data" clears it.
 * - Scans complete after a short simulated delay.
 * - Nothing here touches any real repository or Flagsmith project.
 */
import type {
  ActivityEvent,
  ActivityPage,
  ActivityQuery,
  ActivityType,
  CleanupProposal,
  ConnectionStatus,
  FindingDetail,
  FindingSummary,
  FindingsResponse,
  PullRequestInfo,
  ScanRun,
  ScanSummary,
} from "@/types";
import {
  MOCK_ACTOR,
  MOCK_REPO,
  MOCK_REPO_URL,
  SYSTEM_ACTOR,
  mockConnections,
  mockFindingDetails,
  mockProposalTemplates,
  mockSeedActivity,
} from "@/lib/mock-data";
import type { FlagJanitorApi } from "./contract";
import { ApiError } from "./errors";
import { toFileDiff } from "@/lib/diff/diff";
import { redactSecrets } from "@/lib/utils/redact";

const STORAGE_KEY = "flagjanitor.mock.v1";
const SCAN_DURATION_MS = 8_000;
const SCAN_STEPS = [
  "Fetching flags from Flagsmith",
  "Fetching repository contents",
  "Searching for flag references",
  "Collecting evidence",
  "Classifying findings",
];
const HOUR = 60 * 60 * 1000;

interface MockState {
  version: 1;
  connections: ConnectionStatus;
  scans: ScanRun[]; // oldest first
  findings: FindingDetail[];
  proposals: CleanupProposal[]; // oldest first
  activity: ActivityEvent[]; // newest first
  seq: number;
  nextPrNumber: number;
}

// ---------------------------------------------------------------------------
// State management
// ---------------------------------------------------------------------------

function createInitialState(): MockState {
  const now = Date.now();
  const previousScanId = "scan_demo_001";
  const completedAt = new Date(now - 26 * HOUR).toISOString();
  return {
    version: 1,
    connections: mockConnections(new Date(now - 27 * HOUR).toISOString()),
    scans: [
      {
        scanId: previousScanId,
        status: "completed",
        startedAt: new Date(now - 26 * HOUR - 9_000).toISOString(),
        completedAt,
        progress: 100,
        currentStep: null,
        commitSha: "4f9c2e1",
      },
    ],
    findings: mockFindingDetails(now),
    proposals: [],
    activity: mockSeedActivity(now, previousScanId),
    seq: 1,
    nextPrNumber: 142,
  };
}

let state: MockState | null = null;

// Another tab changed the demo state: drop the in-memory copy so the next
// read picks up the latest version from storage.
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === STORAGE_KEY || e.key === null) state = null;
  });
}

function getState(): MockState {
  if (state) return state;
  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as MockState;
        if (parsed.version === 1) {
          state = parsed;
          return state;
        }
      }
    } catch {
      // Corrupt or unavailable storage: fall through to a fresh state.
    }
  }
  state = createInitialState();
  return state;
}

function save(): void {
  if (!state || typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage full or disabled: the demo still works in memory.
  }
}

const PR_TITLE_MAX = 256;
const PR_BODY_MAX = 65_536;

/**
 * DEMO/TEST HOOK: make the next mock PR creation fail with a GitHub-style
 * error, to exercise error states without a real GitHub. Set
 * sessionStorage["flagjanitor.mock.failNextPr"] to one of the codes below; it
 * is consumed by the next attempt. Not reachable from the UI; live mode never
 * reads it.
 */
const PR_FAILURE_KEY = "flagjanitor.mock.failNextPr";
// Fake, token-shaped placeholder that demonstrates redaction. Assembled at runtime so
// no token-like literal appears in source or bundles (secret scanners would flag it).
const FAKE_TOKEN = ["ghp", "EXAMPLE".repeat(3) + "1234"].join("_");
const INJECTABLE_PR_FAILURES: Record<string, { status: number; message: string }> = {
  github_auth_expired: { status: 401, message: `GitHub rejected the stored credentials (expired). token=${FAKE_TOKEN} was refused.` },
  github_forbidden: { status: 403, message: "The GitHub app is not allowed to push to demo-org/storefront-web." },
  repo_not_found: { status: 404, message: "Repository demo-org/storefront-web was not found." },
  invalid_base_branch: { status: 422, message: "Base branch 'main' does not exist." },
  rate_limited: { status: 429, message: "GitHub API rate limit exceeded. Try again in about 3 minutes." },
  github_error: { status: 502, message: "GitHub returned 502 Bad Gateway." },
};

function takeInjectedPrFailure(): ApiError | null {
  if (typeof window === "undefined") return null;
  const code = window.sessionStorage.getItem(PR_FAILURE_KEY);
  if (!code) return null;
  window.sessionStorage.removeItem(PR_FAILURE_KEY);
  const f = INJECTABLE_PR_FAILURES[code];
  return f ? new ApiError(code, f.message, f.status) : null;
}

/** Clears all demo state (used by the "Reset demo data" control). */
export function resetMockState(): void {
  state = null;
  if (typeof window !== "undefined") {
    window.localStorage.removeItem(STORAGE_KEY);
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const clone = <T>(value: T): T => structuredClone(value);

function latency(): Promise<void> {
  const ms = 200 + Math.random() * 400;
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function nextId(prefix: string): string {
  const s = getState();
  s.seq += 1;
  return `${prefix}_${Date.now().toString(36)}${s.seq}`;
}

function log(
  type: ActivityType,
  message: string,
  actor: string,
  meta?: ActivityEvent["meta"],
  /** Event time; defaults to now. */
  at?: string,
): void {
  getState().activity.unshift({
    id: nextId("evt"),
    type,
    message,
    actor,
    createdAt: at ?? new Date().toISOString(),
    meta,
  });
}

function toSummary(f: FindingDetail): FindingSummary {
  return {
    id: f.id,
    flagKey: f.flagKey,
    status: f.status,
    confidence: f.confidence,
    referenceCount: f.referenceCount,
    cleanupRisk: f.cleanupRisk,
  };
}

function summarise(findings: FindingDetail[]): ScanSummary {
  return {
    totalFlags: findings.length,
    likelyActive: findings.filter((f) => f.status === "likely_active").length,
    potentiallyStale: findings.filter((f) => f.status === "potentially_stale")
      .length,
    inconclusive: findings.filter((f) => f.status === "inconclusive").length,
  };
}

/** Advances a running scan based on elapsed time. Mutates state. */
function advanceScan(scan: ScanRun): void {
  if (scan.status !== "running" && scan.status !== "queued") return;
  const elapsed = Date.now() - new Date(scan.startedAt).getTime();

  if (elapsed >= SCAN_DURATION_MS) {
    scan.status = "completed";
    scan.progress = 100;
    scan.currentStep = null;
    scan.completedAt = new Date(
      new Date(scan.startedAt).getTime() + SCAN_DURATION_MS,
    ).toISOString();
    const s = summarise(getState().findings);
    // Stamp events at the scan's completion time, not when a poll noticed it.
    log("scan_completed", `Scan of ${MOCK_REPO}@main completed.`, SYSTEM_ACTOR, {
      scanId: scan.scanId,
    }, scan.completedAt);
    log(
      "findings_generated",
      `${s.totalFlags} flags analysed: ${s.likelyActive} likely active, ${s.potentiallyStale} potentially stale, ${s.inconclusive} inconclusive.`,
      SYSTEM_ACTOR,
      { scanId: scan.scanId },
      scan.completedAt,
    );
    save();
    return;
  }

  const fraction = elapsed / SCAN_DURATION_MS;
  scan.status = "running";
  scan.progress = Math.min(99, Math.round(fraction * 100));
  scan.currentStep =
    SCAN_STEPS[Math.min(SCAN_STEPS.length - 1, Math.floor(fraction * SCAN_STEPS.length))];
}

function findScan(scanId: string): ScanRun {
  const scan = getState().scans.find((s) => s.scanId === scanId);
  if (!scan) throw new ApiError("not_found", `Scan ${scanId} was not found.`, 404);
  advanceScan(scan);
  return scan;
}

function findFinding(findingId: string): FindingDetail {
  const finding = getState().findings.find((f) => f.id === findingId);
  if (!finding) {
    throw new ApiError("not_found", `Finding ${findingId} was not found.`, 404);
  }
  return finding;
}

function findProposal(proposalId: string): CleanupProposal {
  const proposal = getState().proposals.find((p) => p.id === proposalId);
  if (!proposal) {
    throw new ApiError("not_found", `Proposal ${proposalId} was not found.`, 404);
  }
  return proposal;
}

function latestProposalFor(findingId: string): CleanupProposal | undefined {
  const all = getState().proposals.filter((p) => p.findingId === findingId);
  return all[all.length - 1];
}

// ---------------------------------------------------------------------------
// Client
// ---------------------------------------------------------------------------

export function createMockClient(): FlagJanitorApi {
  return {
    mode: "mock",

    async getConnections() {
      await latency();
      return clone(getState().connections);
    },

    async startScan() {
      await latency();
      const s = getState();
      const running = s.scans.find(
        (scan) => scan.status === "running" || scan.status === "queued",
      );
      if (running) {
        advanceScan(running);
        if (running.status !== "completed") return clone(running);
      }
      const scan: ScanRun = {
        scanId: nextId("scan"),
        status: "running",
        startedAt: new Date().toISOString(),
        completedAt: null,
        progress: 0,
        currentStep: SCAN_STEPS[0],
        commitSha: "a81d3b7",
      };
      s.scans.push(scan);
      log("scan_started", `Scan of ${MOCK_REPO}@main started.`, MOCK_ACTOR, {
        scanId: scan.scanId,
      });
      save();
      return clone(scan);
    },

    async getScan(scanId) {
      await latency();
      return clone(findScan(scanId));
    },

    async getLatestScan() {
      await latency();
      const scans = getState().scans;
      const latest = scans[scans.length - 1];
      if (!latest) return null;
      advanceScan(latest);
      return clone(latest);
    },

    async getFindings(scanId): Promise<FindingsResponse> {
      await latency();
      const scan = findScan(scanId);
      if (scan.status !== "completed") {
        throw new ApiError(
          "scan_not_complete",
          "Findings are not available until the scan completes.",
          409,
        );
      }
      const findings = getState().findings;
      return clone({
        scan,
        summary: summarise(findings),
        findings: findings.map(toSummary),
      });
    },

    async getFinding(findingId) {
      await latency();
      const finding = findFinding(findingId);
      return clone({
        ...finding,
        latestProposalId: latestProposalFor(findingId)?.id ?? null,
      });
    },

    async generateProposal(findingId) {
      await latency();
      const finding = findFinding(findingId);

      if (finding.status === "likely_active") {
        throw new ApiError(
          "not_recommended",
          "FlagJanitor does not propose cleanup for flags classified as likely active.",
          409,
        );
      }
      if (finding.status === "inconclusive") {
        throw new ApiError(
          "needs_investigation",
          "This finding is inconclusive. Review the evidence manually before requesting a cleanup proposal.",
          409,
        );
      }

      const existing = latestProposalFor(findingId);
      if (existing && (existing.status === "pending_review" || existing.status === "approved")) {
        return clone(existing);
      }

      const template = mockProposalTemplates[findingId];
      if (!template) {
        throw new ApiError(
          "proposal_unavailable",
          "A cleanup proposal could not be generated for this flag (demo data has no proposal for it).",
          422,
        );
      }

      const proposal: CleanupProposal = {
        id: nextId("prop"),
        findingId,
        flagKey: finding.flagKey,
        status: "pending_review",
        revision: 1,
        summary: template.summary,
        files: clone(template.files),
        includedFiles: null,
        suggestedPrTitle: template.suggestedPrTitle,
        suggestedPrBody: template.suggestedPrBody,
        createdAt: new Date().toISOString(),
        decidedAt: null,
        decisionReason: null,
        pullRequest: null,
      };
      getState().proposals.push(proposal);
      log(
        "proposal_created",
        `Cleanup proposal created for ${finding.flagKey} (${proposal.files.length} files).`,
        SYSTEM_ACTOR,
        { findingId, flagKey: finding.flagKey, proposalId: proposal.id },
      );
      save();
      return clone(proposal);
    },

    async getProposal(proposalId) {
      await latency();
      return clone(findProposal(proposalId));
    },

    async decideProposal(proposalId, request) {
      await latency();
      const proposal = findProposal(proposalId);
      if (proposal.status !== "pending_review") {
        throw new ApiError(
          "invalid_state",
          `This proposal is already ${proposal.status.replace("_", " ")}.`,
          409,
        );
      }
      const meta = {
        findingId: proposal.findingId,
        flagKey: proposal.flagKey,
        proposalId: proposal.id,
      };

      if (request.decision === "approve") {
        const valid = new Set(proposal.files.map((f) => f.path));
        const included = request.includedFiles.filter((p) => valid.has(p));
        if (included.length === 0) {
          throw new ApiError(
            "validation_error",
            "Select at least one file change to approve.",
            400,
          );
        }
        proposal.status = "approved";
        proposal.includedFiles = included;
        proposal.decidedAt = new Date().toISOString();
        log(
          "proposal_approved",
          `Proposal for ${proposal.flagKey} approved (${included.length} of ${proposal.files.length} files).`,
          MOCK_ACTOR,
          meta,
        );
      } else {
        proposal.status = "rejected";
        proposal.decidedAt = new Date().toISOString();
        proposal.decisionReason = request.reason?.trim() || null;
        log(
          "proposal_rejected",
          `Proposal for ${proposal.flagKey} rejected${proposal.decisionReason ? `: “${proposal.decisionReason}”` : "."}`,
          MOCK_ACTOR,
          meta,
        );
      }
      save();
      return clone(proposal);
    },

    async requestRevision(proposalId, request) {
      await latency();
      const proposal = findProposal(proposalId);
      if (proposal.status !== "pending_review" && proposal.status !== "rejected") {
        throw new ApiError(
          "invalid_state",
          "Revisions can only be requested for proposals that are pending review or rejected.",
          409,
        );
      }
      const note = request.note.trim();
      if (!note) {
        throw new ApiError("validation_error", "Describe what should change.", 400);
      }
      const excluded = new Set(request.excludedFiles ?? []);
      const files = proposal.files.filter((f) => !excluded.has(f.path));
      if (files.length === 0) {
        throw new ApiError(
          "validation_error",
          "A revision must keep at least one file change.",
          400,
        );
      }

      proposal.status = "revision_requested";
      proposal.decidedAt = new Date().toISOString();
      proposal.decisionReason = note;

      const revised: CleanupProposal = {
        ...clone(proposal),
        id: nextId("prop"),
        status: "pending_review",
        revision: proposal.revision + 1,
        // The mock cannot actually regenerate code; it only drops excluded
        // files and records the note. The real backend will re-run the agent.
        summary: `Revision ${proposal.revision + 1} (demo): requested change “${note}”. ${proposal.summary}`,
        files: clone(files),
        includedFiles: null,
        createdAt: new Date().toISOString(),
        decidedAt: null,
        decisionReason: null,
        pullRequest: null,
      };
      getState().proposals.push(revised);

      const meta = {
        findingId: proposal.findingId,
        flagKey: proposal.flagKey,
        proposalId: revised.id,
      };
      log(
        "revision_requested",
        `Revision requested for ${proposal.flagKey}: “${note}”`,
        MOCK_ACTOR,
        meta,
      );
      log(
        "proposal_created",
        `Revised proposal (revision ${revised.revision}) created for ${proposal.flagKey}.`,
        SYSTEM_ACTOR,
        meta,
      );
      save();
      return clone(revised);
    },

    async createPullRequest(proposalId, request): Promise<PullRequestInfo> {
      await latency();
      const proposal = findProposal(proposalId);
      const meta = { findingId: proposal.findingId, flagKey: proposal.flagKey, proposalId: proposal.id };

      // Server-side validation: the approval stored here is the only source of
      // truth. The request carries no file list, so the client cannot add files.
      if (proposal.status === "pr_created" && proposal.pullRequest) {
        log("pr_existing_detected", `Existing pull request #${proposal.pullRequest.number} found for ${proposal.flagKey}; no new pull request created.`, SYSTEM_ACTOR, { ...meta, pullRequestUrl: proposal.pullRequest.url });
        save();
        throw new ApiError("already_exists", `Pull request #${proposal.pullRequest.number} already exists for this proposal.`, 409);
      }
      if (proposal.status !== "approved") {
        throw new ApiError("not_approved", "A pull request can only be created for an approved proposal.", 409);
      }
      const approved = (proposal.includedFiles ?? []).filter((p) => proposal.files.some((f) => f.path === p));
      if (approved.length === 0) {
        throw new ApiError("no_approved_files", "The approval contains no files, so there is nothing to put in a pull request.", 422);
      }
      const title = request.title.trim();
      if (!title) throw new ApiError("validation_error", "A pull request title is required.", 400);
      if (title.length > PR_TITLE_MAX) throw new ApiError("validation_error", `The title must be ${PR_TITLE_MAX} characters or fewer.`, 400);
      if (request.body.length > PR_BODY_MAX) throw new ApiError("validation_error", "The description is too long.", 400);

      const repo = getState().connections.github.repoFullName ?? MOCK_REPO;
      log("pr_creation_started", `Creating a pull request in ${repo} for ${proposal.flagKey} (${approved.length} approved file${approved.length === 1 ? "" : "s"}).`, MOCK_ACTOR, meta);

      const failure = takeInjectedPrFailure();
      if (failure) {
        log("pr_creation_failed", redactSecrets(`Pull request for ${proposal.flagKey} failed: ${failure.message}`), SYSTEM_ACTOR, meta);
        save();
        throw failure;
      }

      // Totals for the approved files only.
      let additions = 0;
      let deletions = 0;
      for (const file of proposal.files) {
        if (!approved.includes(file.path)) continue;
        const d = toFileDiff(file);
        if (d.kind === "ok") {
          additions += d.additions;
          deletions += d.deletions;
        }
      }

      const s = getState();
      const number = s.nextPrNumber++;
      const pr: PullRequestInfo = {
        url: `${MOCK_REPO_URL}/pull/${number}`,
        number,
        status: "open",
        branch: `flagjanitor/remove-${proposal.flagKey.replace(/_/g, "-")}`,
        createdAt: new Date().toISOString(),
        title,
        baseBranch: s.connections.github.defaultBranch ?? "main",
        repoFullName: repo,
        files: [...approved],
        additions,
        deletions,
      };
      proposal.status = "pr_created";
      proposal.pullRequest = pr;
      log("pr_created", `Pull request #${number} opened in ${repo}: “${title}” (${approved.length} file${approved.length === 1 ? "" : "s"}).`, MOCK_ACTOR, { ...meta, pullRequestUrl: pr.url });
      save();
      return clone(pr);
    },

    async getActivity(query: ActivityQuery = {}): Promise<ActivityPage> {
      await latency();
      // Let any running scan finish so its events appear.
      const scans = getState().scans;
      const latest = scans[scans.length - 1];
      if (latest) advanceScan(latest);

      const all = getState().activity;
      const limit = Math.max(1, Math.min(query.limit ?? 50, 200));
      const start = query.before
        ? all.findIndex((e) => e.id === query.before) + 1
        : 0;
      const events = all.slice(start, start + limit);
      const hasMore = start + limit < all.length;
      return clone({
        events,
        nextCursor: hasMore ? events[events.length - 1]?.id ?? null : null,
      });
    },
  };
}
