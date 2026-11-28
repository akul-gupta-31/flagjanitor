import type { ActivityType, FlagStatus, Level, ProposalStatus } from "@/types";

/** Display metadata for flag classifications. Shared by dashboard and findings. */
export const FLAG_STATUS: Record<
  FlagStatus,
  { label: string; tone: "active" | "stale" | "inconclusive"; hint: string }
> = {
  likely_active: {
    label: "Likely active",
    tone: "active",
    hint: "Evidence shows the flag is still in use",
  },
  potentially_stale: {
    label: "Potentially stale",
    tone: "stale",
    hint: "Review the evidence before any cleanup",
  },
  inconclusive: {
    label: "Inconclusive",
    tone: "inconclusive",
    hint: "Not enough evidence; needs manual investigation",
  },
};

export const LEVEL_LABEL: Record<Level, string> = {
  high: "High",
  medium: "Medium",
  low: "Low",
};

export const ACTIVITY_LABEL: Record<ActivityType, string> = {
  repo_connected: "Repository connected",
  flagsmith_connected: "Flagsmith connected",
  scan_started: "Scan started",
  scan_completed: "Scan completed",
  scan_failed: "Scan failed",
  findings_generated: "Findings generated",
  proposal_created: "Proposal created",
  proposal_approved: "Proposal approved",
  proposal_rejected: "Proposal rejected",
  revision_requested: "Revision requested",
  pr_creation_started: "Pull request creation started",
  pr_created: "Pull request created",
  pr_creation_failed: "Pull request creation failed",
  pr_existing_detected: "Existing pull request detected",
  flags_listed: "Flagsmith flags read",
  repository_scanned: "Repository scanned",
  flag_inspected: "Flag references inspected",
  proposal_blocked: "Proposal withheld",
  proposal_revalidated: "Proposal evidence rechecked",
  proposal_invalidated: "Proposal evidence changed",
};

export const PROPOSAL_STATUS: Record<
  ProposalStatus,
  { label: string; tone: "accent" | "active" | "danger" | "stale" | "neutral" }
> = {
  pending_review: { label: "Pending review", tone: "accent" },
  approved: { label: "Approved", tone: "active" },
  rejected: { label: "Rejected", tone: "danger" },
  revision_requested: { label: "Revision requested", tone: "stale" },
  pr_created: { label: "PR created", tone: "active" },
};

export const proposalHref = (proposalId: string) => `/proposals/${encodeURIComponent(proposalId)}`;
export const findingHref = (findingId: string) => `/findings/${encodeURIComponent(findingId)}`;

/** Builds a findings URL pre-filtered by status (read by the Findings page). */
export function findingsHref(status?: FlagStatus): string {
  return status ? `/findings?status=${status}` : "/findings";
}
