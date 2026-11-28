import type { IsoDateString } from "./common";

export type ProposalStatus =
  | "pending_review"
  | "approved"
  | "rejected"
  | "revision_requested"
  | "pr_created";

export type FileChangeType = "modified" | "deleted";

export interface ProposedFileChange {
  path: string;
  changeType: FileChangeType;
  /** Why this change is proposed. */
  explanation: string;
  /** Unified diff for this file (preferred format). */
  diff?: string;
  /** Fallback when the backend sends full contents instead of a diff. */
  before?: string;
  after?: string;
  /** Git blob IDs of the original and proposed bytes (Person A's backend). */
  beforeBlobSha?: string;
  afterBlobSha?: string;
}

/** What an approval is bound to (Person A's backend). */
export interface ProposalProvenance {
  /** Backend proposal ID: a digest of repository, base revision, flag, evidence and blob IDs. */
  backendProposalId: string;
  scanId: string;
  /** Commit (or "fixture-…" revision) the diff applies to. */
  baseRevision: string;
  evidenceDigest: string;
  /** Which branch the cleanup keeps; null if not stated. */
  keepEnabled: boolean | null;
  dataSource: "fixture" | "live";
  /** Last successful backend revalidation before a PR attempt. */
  validatedAt: IsoDateString | null;
  /** How the proposal's brief was produced. */
  explanationMode: "llm_grounded" | "deterministic";
}

export interface PullRequestInfo {
  url: string;
  number: number;
  status: "open" | "draft" | "merged" | "closed";
  /** Source (head) branch the backend pushed the approved changes to. */
  branch: string;
  createdAt: IsoDateString;
  // PROVISIONAL optional fields (API_CONTRACT.md question 17). The UI shows
  // "Not provided" when absent rather than inferring them.
  title?: string;
  /** Target (base) branch the PR was opened against. */
  baseBranch?: string;
  /** "owner/repo" the PR was opened in. */
  repoFullName?: string;
  /** Files the backend actually included (must equal the approved includedFiles). */
  files?: string[];
  additions?: number;
  deletions?: number;
}

export interface CleanupProposal {
  id: string;
  findingId: string;
  flagKey: string;
  status: ProposalStatus;
  /** Starts at 1 and increments each time a revision is requested. */
  revision: number;
  summary: string;
  files: ProposedFileChange[];
  /** Paths the developer chose to include when approving. */
  includedFiles: string[] | null;
  /** Suggested PR text, editable by the developer before creation. */
  suggestedPrTitle: string;
  suggestedPrBody: string;
  createdAt: IsoDateString;
  decidedAt: IsoDateString | null;
  decisionReason: string | null;
  pullRequest: PullRequestInfo | null;
  /** Present when the proposal came from Person A's backend. */
  provenance?: ProposalProvenance;
}

/** POST /proposals/{id}/decision */
export type ProposalDecisionRequest =
  | { decision: "approve"; includedFiles: string[] }
  | { decision: "reject"; reason?: string };

/** POST /proposals/{id}/revision */
export interface RevisionRequest {
  note: string;
  /** Files the developer wants left out of the next revision. */
  excludedFiles?: string[];
}

/**
 * POST /proposals/{id}/pull-request
 *
 * Deliberately carries NO file list: the backend must build the PR only from
 * the proposal's stored approval (`includedFiles`), so the frontend cannot
 * add, remove or swap files.
 */
export interface CreatePullRequestRequest {
  title: string;
  body: string;
}
