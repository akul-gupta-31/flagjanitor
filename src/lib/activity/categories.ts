import type { ActivityType } from "@/types";

export type ActivityStatus = "success" | "failure" | "info";
export type ActivityCategory = "all" | "scans" | "proposals" | "pull_requests" | "connections" | "failures";

/** Outcome shown on each entry. Derived from the event type only. */
export const ACTIVITY_STATUS: Record<ActivityType, ActivityStatus> = {
  repo_connected: "success",
  flagsmith_connected: "success",
  scan_started: "info",
  scan_completed: "success",
  scan_failed: "failure",
  findings_generated: "info",
  proposal_created: "info",
  proposal_approved: "success",
  proposal_rejected: "info",
  revision_requested: "info",
  pr_creation_started: "info",
  pr_created: "success",
  pr_creation_failed: "failure",
  pr_existing_detected: "info",
  flags_listed: "info",
  repository_scanned: "info",
  flag_inspected: "info",
  proposal_blocked: "info",
  proposal_revalidated: "success",
  proposal_invalidated: "failure",
};

const GROUPS: Record<Exclude<ActivityCategory, "all" | "failures">, ActivityType[]> = {
  scans: ["scan_started", "scan_completed", "scan_failed", "findings_generated", "flags_listed", "repository_scanned", "flag_inspected"],
  proposals: ["proposal_created", "proposal_approved", "proposal_rejected", "revision_requested", "proposal_blocked", "proposal_revalidated", "proposal_invalidated"],
  pull_requests: ["pr_creation_started", "pr_created", "pr_creation_failed", "pr_existing_detected"],
  connections: ["repo_connected", "flagsmith_connected"],
};

export const CATEGORY_LABEL: Record<ActivityCategory, string> = {
  all: "All",
  scans: "Scans",
  proposals: "Proposals",
  pull_requests: "Pull requests",
  connections: "Connections",
  failures: "Failures",
};

export const CATEGORIES: ActivityCategory[] = ["all", "scans", "proposals", "pull_requests", "connections", "failures"];

export function parseCategory(value: string | null): ActivityCategory {
  return (CATEGORIES as string[]).includes(value ?? "") ? (value as ActivityCategory) : "all";
}

export function matchesCategory(type: ActivityType, category: ActivityCategory): boolean {
  if (category === "all") return true;
  if (category === "failures") return ACTIVITY_STATUS[type] === "failure";
  return GROUPS[category].includes(type);
}
