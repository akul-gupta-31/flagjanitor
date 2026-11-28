import type { IsoDateString } from "./common";

export type ActivityType =
  | "repo_connected"
  | "flagsmith_connected"
  | "scan_started"
  | "scan_completed"
  | "scan_failed"
  | "findings_generated"
  | "proposal_created"
  | "proposal_approved"
  | "proposal_rejected"
  | "revision_requested"
  | "pr_creation_started"
  | "pr_created"
  | "pr_creation_failed"
  | "pr_existing_detected"
  // Recorded by Person A's backend during a scan:
  | "flags_listed"
  | "repository_scanned"
  | "flag_inspected"
  | "proposal_blocked"
  | "proposal_revalidated"
  | "proposal_invalidated";

export interface ActivityEvent {
  id: string;
  type: ActivityType;
  message: string;
  /** Who performed the action, e.g. a GitHub username or "FlagJanitor". */
  actor: string;
  createdAt: IsoDateString;
  /** Optional links back to related entities. */
  meta?: {
    scanId?: string;
    findingId?: string;
    flagKey?: string;
    proposalId?: string;
    pullRequestUrl?: string;
  };
}

export interface ActivityQuery {
  limit?: number;
  /** Return events created before this event ID (cursor pagination). */
  before?: string;
}

export interface ActivityPage {
  events: ActivityEvent[];
  /** Cursor for the next page, or null if there are no more events. */
  nextCursor: string | null;
}
