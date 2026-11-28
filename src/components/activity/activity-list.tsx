import {
  CheckCircle2,
  CircleX,
  FileDiff,
  Flag,
  GitBranch,
  GitPullRequest,
  ListChecks,
  MessageSquareText,
  ScanSearch,
  ThumbsUp,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import type { ActivityEvent, ActivityType } from "@/types";
import { ACTIVITY_LABEL } from "@/lib/utils/labels";
import { formatDateTime, formatRelativeTime } from "@/lib/utils/format";
import { cn } from "@/lib/utils/cn";
import { redactSecrets } from "@/lib/utils/redact";

const ICONS: Record<ActivityType, { icon: LucideIcon; className: string }> = {
  repo_connected: { icon: GitBranch, className: "text-muted" },
  flagsmith_connected: { icon: Flag, className: "text-muted" },
  scan_started: { icon: ScanSearch, className: "text-accent" },
  scan_completed: { icon: CheckCircle2, className: "text-active" },
  scan_failed: { icon: TriangleAlert, className: "text-danger" },
  findings_generated: { icon: ListChecks, className: "text-accent" },
  proposal_created: { icon: FileDiff, className: "text-muted" },
  proposal_approved: { icon: ThumbsUp, className: "text-active" },
  proposal_rejected: { icon: CircleX, className: "text-danger" },
  revision_requested: { icon: MessageSquareText, className: "text-stale" },
  pr_creation_started: { icon: GitPullRequest, className: "text-muted" },
  pr_created: { icon: GitPullRequest, className: "text-accent" },
  pr_creation_failed: { icon: TriangleAlert, className: "text-danger" },
  pr_existing_detected: { icon: GitPullRequest, className: "text-stale" },
  flags_listed: { icon: Flag, className: "text-muted" },
  repository_scanned: { icon: ScanSearch, className: "text-muted" },
  flag_inspected: { icon: ListChecks, className: "text-muted" },
  proposal_blocked: { icon: CircleX, className: "text-stale" },
  proposal_revalidated: { icon: CheckCircle2, className: "text-active" },
  proposal_invalidated: { icon: TriangleAlert, className: "text-danger" },
};

/** Chronological list of audit events (newest first, as returned by the API). */
export function ActivityList({
  events,
  now,
  compact = false,
  className,
}: {
  events: ActivityEvent[];
  /** Tighter rows for side panels: message clamped to two lines, actor inline. */
  compact?: boolean;
  /** Current time from useNow(), so relative timestamps can tick. */
  now?: number | null;
  className?: string;
}) {
  return (
    <ol className={cn("divide-y divide-line", className)}>
      {events.map((event) => {
        const { icon: Icon, className: iconClass } = ICONS[event.type];
        return (
          <li key={event.id} className={cn("flex gap-3", compact ? "px-4 py-2.5" : "px-5 py-3")}>
            <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md border border-line bg-surface-raised">
              <Icon className={cn("size-3.5", iconClass)} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <p className="text-sm font-medium text-fg">{ACTIVITY_LABEL[event.type]}</p>
                <time
                  dateTime={event.createdAt}
                  title={formatDateTime(event.createdAt)}
                  className="shrink-0 text-xs text-subtle tabular-nums"
                >
                  {formatRelativeTime(event.createdAt, now ?? undefined)}
                </time>
              </div>
              <p className={cn("mt-0.5 break-words text-muted", compact ? "line-clamp-2 text-xs" : "text-sm")}>
                {redactSecrets(event.message)}
              </p>
              <p className="mt-0.5 text-xs text-subtle">by {event.actor}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
