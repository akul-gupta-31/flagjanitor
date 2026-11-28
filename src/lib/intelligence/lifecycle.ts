/**
 * Feature flag lifecycle, assembled only from timestamps that actually exist:
 * Flagsmith created/last-evaluated, the scan that classified the flag, and
 * activity events tied to this finding. Undated facts are listed separately
 * and missing history is stated explicitly.
 */
import type { ActivityEvent, ActivityType, FindingDetail, ScanRun } from "@/types";
import { FLAG_STATUS } from "@/lib/utils/labels";

export type LifecycleStage =
  | "created" | "evaluated" | "investigated" | "inspected" | "withheld" | "proposed" | "revision" | "approved" | "rejected"
  | "revalidated" | "invalidated" | "pr_started" | "pr_created" | "pr_failed" | "pr_existing";

export interface LifecycleEntry {
  stage: LifecycleStage;
  label: string;
  detail: string;
  at: string;
  source: "Flagsmith" | "scan" | "activity log";
  proposalId?: string;
  pullRequestUrl?: string;
}

const FROM_EVENT: Partial<Record<ActivityType, { stage: LifecycleStage; label: string }>> = {
  proposal_created: { stage: "proposed", label: "Cleanup proposed" },
  revision_requested: { stage: "revision", label: "Revision requested" },
  proposal_approved: { stage: "approved", label: "Proposal approved" },
  proposal_rejected: { stage: "rejected", label: "Proposal rejected" },
  pr_creation_started: { stage: "pr_started", label: "Pull request creation started" },
  pr_created: { stage: "pr_created", label: "Pull request created" },
  pr_creation_failed: { stage: "pr_failed", label: "Pull request creation failed" },
  pr_existing_detected: { stage: "pr_existing", label: "Existing pull request detected" },
  // Recorded by Person A's backend (real timestamps from its scan log):
  flag_inspected: { stage: "inspected", label: "References and evidence inspected" },
  proposal_blocked: { stage: "withheld", label: "Cleanup withheld by the backend" },
  proposal_revalidated: { stage: "revalidated", label: "Evidence rechecked before the pull request" },
  proposal_invalidated: { stage: "invalidated", label: "Evidence changed since the proposal" },
};

const valid = (iso: string | null | undefined): iso is string => !!iso && !Number.isNaN(new Date(iso).getTime());

export function buildLifecycle(
  f: FindingDetail,
  opts: { events: ActivityEvent[]; eventsComplete: boolean; scan: ScanRun | null },
) {
  const entries: LifecycleEntry[] = [];
  if (valid(f.flagsmith.createdAt)) entries.push({ stage: "created", label: "Flag created in Flagsmith", detail: f.flagsmith.description ?? "No description was returned.", at: f.flagsmith.createdAt, source: "Flagsmith" });
  if (valid(f.flagsmith.lastEvaluatedAt)) entries.push({ stage: "evaluated", label: "Most recent evaluation observed", detail: "Only the latest evaluation time is available, not the full history.", at: f.flagsmith.lastEvaluatedAt, source: "Flagsmith" });
  if (opts.scan && valid(opts.scan.completedAt)) entries.push({ stage: "investigated", label: `Classified as ${FLAG_STATUS[f.status].label.toLowerCase()}`, detail: `By scan ${opts.scan.scanId}${opts.scan.commitSha ? ` at commit ${opts.scan.commitSha}` : ""}.`, at: opts.scan.completedAt, source: "scan" });
  // The activity API returns newest first; walk it oldest first so events sharing a timestamp keep their real order after the stable sort.
  for (const e of [...opts.events].reverse()) {
    const m = FROM_EVENT[e.type];
    if (!m || !valid(e.createdAt)) continue;
    if (e.meta?.findingId !== f.id && e.meta?.flagKey !== f.flagKey) continue;
    entries.push({ stage: m.stage, label: m.label, detail: e.message, at: e.createdAt, source: "activity log", proposalId: e.meta?.proposalId, pullRequestUrl: e.meta?.pullRequestUrl });
  }
  entries.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());

  const undated: string[] = [];
  if (f.flagsmith.enabled !== null) undated.push(`Currently ${f.flagsmith.enabled ? "enabled" : "disabled"} in Flagsmith (when this last changed is not available).`);
  else if (f.environments?.length && f.environments.every((e) => e.enabled !== null))
    undated.push(`Currently ${f.environments.map((e) => `${e.enabled ? "enabled" : "disabled"} in ${e.name}`).join(", ")} (when this last changed is not available).`);
  const gaps: string[] = ["Enable/disable history is not available from the API, so state changes are not shown."];
  if (!valid(f.flagsmith.createdAt)) gaps.push("Flag creation time is not available.");
  if (!valid(f.flagsmith.lastEvaluatedAt)) gaps.push("No evaluation data is available.");
  if (!opts.scan || !valid(opts.scan.completedAt)) gaps.push("No completed scan time is available, so when this flag was classified is not shown.");
  if (!opts.eventsComplete) gaps.push("Only recent activity was loaded; older events may be missing.");
  gaps.push("Merge status is not tracked; a created pull request is not shown as merged.");
  return { entries, undated, gaps };
}
