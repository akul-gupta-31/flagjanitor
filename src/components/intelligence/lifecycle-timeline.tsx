"use client";

import Link from "next/link";
import { CalendarClock, ExternalLink, History, Info } from "lucide-react";
import { api, apiMode } from "@/lib/api";
import { buildLifecycle } from "@/lib/intelligence/lifecycle";
import { useApiQuery } from "@/lib/hooks/use-api-query";
import { formatDateTime } from "@/lib/utils/format";
import { proposalHref } from "@/lib/utils/labels";
import type { FindingDetail } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { ErrorState, Skeleton } from "@/components/ui/states";
import { safeExternalUrl } from "@/components/pull-requests/pr-details";

const LIMIT = 200;

/** Flag lifecycle from real timestamps only, with gaps stated explicitly. */
export function LifecycleTimeline({ finding }: { finding: FindingDetail }) {
  const activity = useApiQuery("activity:lifecycle", () => api.getActivity({ limit: LIMIT }));
  const latest = useApiQuery("scan:latest", () => api.getLatestScan());

  if (activity.error) return <ErrorState title="Could not load activity for the timeline" error={activity.error} onRetry={activity.reload} />;
  // A failed latest-scan request must not block the timeline: it renders without the scan entry.
  if (!activity.data || (latest.data === undefined && !latest.error)) return <Skeleton className="h-64 w-full" />;

  const scan = latest.data?.status === "completed" ? latest.data : null;
  const { entries, undated, gaps } = buildLifecycle(finding, {
    events: activity.data.events,
    eventsComplete: activity.data.nextCursor === null,
    scan,
  });

  return (
    <Card>
      <CardHeader
        title="Lifecycle timeline"
        description="Only events with a real timestamp from Flagsmith, the scan or the activity log"
        actions={apiMode === "mock" ? <Badge tone="stale">Demo data</Badge> : undefined}
      />
      {entries.length === 0 ? (
        <p className="px-5 py-4 text-sm text-muted">No dated history is available for this flag.</p>
      ) : (
        <ol className="relative px-5 py-4" data-testid="lifecycle">
          {entries.map((e, i) => {
            const pr = safeExternalUrl(e.pullRequestUrl);
            return (
              <li key={`${e.stage}-${e.at}-${i}`} data-stage={e.stage} className="relative pb-5 pl-6 last:pb-0">
                {i < entries.length - 1 && <span className="absolute top-2.5 bottom-0 left-[5px] w-px bg-line-strong" aria-hidden="true" />}
                <span className={`absolute top-1.5 left-0 size-[11px] rounded-full border-2 ${e.stage === "pr_failed" || e.stage === "invalidated" ? "border-danger bg-danger-muted" : e.stage === "withheld" ? "border-stale bg-stale-muted" : e.stage === "pr_created" || e.stage === "approved" || e.stage === "revalidated" ? "border-active bg-active-muted" : "border-accent bg-accent-muted"}`} aria-hidden="true" />
                <div className="flex flex-wrap items-baseline gap-x-3">
                  <p className="text-sm font-medium text-fg">{e.label}</p>
                  <time dateTime={e.at} className="text-xs text-subtle tabular-nums">{formatDateTime(e.at)}</time>
                  <span className="text-[10px] tracking-wider text-subtle uppercase">{e.source}</span>
                </div>
                <p className="mt-0.5 text-xs break-words text-muted">{e.detail}</p>
                {(e.proposalId || pr) && (
                  <div className="mt-1 flex flex-wrap gap-3 text-xs">
                    {e.proposalId && <Link href={e.stage.startsWith("pr_") ? `${proposalHref(e.proposalId)}/pull-request` : proposalHref(e.proposalId)} className="text-accent hover:text-fg">{e.stage.startsWith("pr_") ? "Pull request details" : "View proposal"}</Link>}
                    {pr && <a href={pr} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-accent hover:text-fg">{apiMode === "mock" ? "Demo PR link" : "Open on GitHub"} <ExternalLink className="size-3" aria-hidden="true" /></a>}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {undated.length > 0 && (
        <div className="border-t border-line px-5 py-3">
          <p className="mb-1 flex items-center gap-1.5 text-xs font-medium text-muted"><CalendarClock className="size-3.5" aria-hidden="true" />Current state (no date available)</p>
          <ul className="space-y-0.5 text-xs text-muted">{undated.map((u) => <li key={u}>{u}</li>)}</ul>
        </div>
      )}
      <div className="border-t border-line px-5 py-3" data-testid="lifecycle-gaps">
        <p className="mb-1 flex items-center gap-1.5 text-xs font-medium text-stale"><History className="size-3.5" aria-hidden="true" />History is incomplete</p>
        <ul className="space-y-0.5 text-xs text-muted">{gaps.map((g) => <li key={g} className="flex gap-1.5"><Info className="mt-0.5 size-3 shrink-0" aria-hidden="true" />{g}</li>)}</ul>
      </div>
    </Card>
  );
}
