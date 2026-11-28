/**
 * The single interface every page and component uses to talk to the backend.
 *
 * Two implementations exist and must stay separate:
 *   - http-client.ts → Person A's real REST backend
 *   - mock-client.ts → clearly labelled demo data from src/lib/mock-data
 *
 * PROVISIONAL: method shapes follow docs/API_CONTRACT.md (draft). Update both
 * implementations together if the contract changes.
 */
import type {
  ActivityPage,
  ActivityQuery,
  CleanupProposal,
  ConnectionStatus,
  CreatePullRequestRequest,
  FindingDetail,
  FindingsResponse,
  ProposalDecisionRequest,
  PullRequestInfo,
  RevisionRequest,
  ScanRun,
} from "@/types";

export type ApiMode = "mock" | "live";

export interface FlagJanitorApi {
  /** Lets the UI show a "demo data" banner when not talking to the backend. */
  readonly mode: ApiMode;

  getConnections(): Promise<ConnectionStatus>;

  /** Starts a scan. Never modifies the repository or Flagsmith. */
  startScan(): Promise<ScanRun>;
  getScan(scanId: string): Promise<ScanRun>;
  /** Most recent scan, or null if none has run yet. */
  getLatestScan(): Promise<ScanRun | null>;
  getFindings(scanId: string): Promise<FindingsResponse>;
  getFinding(findingId: string): Promise<FindingDetail>;

  /** Asks the backend to draft a proposal. Nothing is applied. */
  generateProposal(findingId: string): Promise<CleanupProposal>;
  getProposal(proposalId: string): Promise<CleanupProposal>;
  decideProposal(
    proposalId: string,
    request: ProposalDecisionRequest,
  ): Promise<CleanupProposal>;
  requestRevision(
    proposalId: string,
    request: RevisionRequest,
  ): Promise<CleanupProposal>;

  /** Opens a PR for an approved proposal. Requires explicit user action. */
  createPullRequest(
    proposalId: string,
    request: CreatePullRequestRequest,
  ): Promise<PullRequestInfo>;

  getActivity(query?: ActivityQuery): Promise<ActivityPage>;
}
