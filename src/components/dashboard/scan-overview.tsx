import { CheckCircle2, GitCommitHorizontal, TriangleAlert } from "lucide-react";
import type { ActivityEvent, FindingsResponse, FlagStatus, Level, ScanRun } from "@/types";
import { FLAG_STATUS, LEVEL_LABEL } from "@/lib/utils/labels";
import { formatDateTime, formatRelativeTime } from "@/lib/utils/format";
import { cn } from "@/lib/utils/cn";
import { RiskBadge } from "@/components/findings/badges";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState, Skeleton } from "@/components/ui/states";

const STATUS_ORDER: FlagStatus[] = ["likely_active", "potentially_stale", "inconclusive"];
const FILL: Record<FlagStatus, string> = {
  likely_active: "bg-chart-active",
  potentially_stale: "bg-chart-stale",
  inconclusive: "bg-chart-inconclusive",
};
const COUNT_KEY = {
  likely_active: "likelyActive",
  potentially_stale: "potentiallyStale",
  inconclusive: "inconclusive",
} as const;

function seconds(a: string, b: string) {
  return Math.round((new Date(b).getTime() - new Date(a).getTime()) / 1000);
}

/**
 * Status share of the latest completed scan as one segmented bar. Identity is
 * carried by the legend (label + count + %), not colour alone, and each
 * segment has a hover/focus tooltip.
 */
function StatusBreakdown({ data }: { data: FindingsResponse }) {
  const total = data.summary.totalFlags;
  const rows = STATUS_ORDER.map((status) => {
    const count = data.summary[COUNT_KEY[status]];
    return { status, count, pct: total ? Math.round((count / total) * 100) : 0 };
  });
  return (
    <div>
      <div className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full bg-surface-hover" role="img" aria-label={rows.map((r) => `${FLAG_STATUS[r.status].label}: ${r.count}`).join(", ")}>
        {rows
          .filter((r) => r.count > 0)
          .map((r) => (
            <div
              key={r.status}
              title={`${FLAG_STATUS[r.status].label}: ${r.count} of ${total} (${r.pct}%)`}
              className={cn("h-full first:rounded-l-full last:rounded-r-full", FILL[r.status])}
              style={{ width: `${(r.count / total) * 100}%` }}
            />
          ))}
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-3">
        {rows.map((r) => (
          <div key={r.status} className="min-w-0">
            <dt className="flex items-center gap-1.5 text-xs text-muted">
              <span className={cn("size-2 shrink-0 rounded-sm", FILL[r.status])} aria-hidden="true" />
              <span className="truncate">{FLAG_STATUS[r.status].label}</span>
            </dt>
            <dd className="mt-0.5 text-sm text-fg tabular-nums">
              {r.count} <span className="text-xs text-subtle">({r.pct}%)</span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function StaleRisk({ data }: { data: FindingsResponse }) {
  const stale = data.findings.filter((f) => f.status === "potentially_stale");
  const levels: Level[] = ["high", "medium", "low"];
  if (stale.length === 0) {
    return <p className="text-xs text-subtle">No potentially stale flags in this scan.</p>;
  }
  return (
    <ul className="flex flex-wrap gap-2">
      {levels.map((level) => {
        const n = stale.filter((f) => f.cleanupRisk === level).length;
        return (
          <li key={level} className="flex items-center gap-1.5 text-sm text-fg tabular-nums">
            <RiskBadge risk={level} />
            <span>
              {n} <span className="sr-only">{LEVEL_LABEL[level]} risk flags</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

interface ScanHistoryItem {
  scanId: string;
  completedAt: string;
  durationS: number | null;
  findings: string | null;
}

/** Recent completed scans, reconstructed from scan_* events in the activity log. */
function toHistory(events: ActivityEvent[]): ScanHistoryItem[] {
  return events
    .filter((e) => e.type === "scan_completed" && e.meta?.scanId)
    .slice(0, 4)
    .map((done) => {
      const id = done.meta!.scanId!;
      const started = events.find((e) => e.type === "scan_started" && e.meta?.scanId === id);
      const findings = events.find((e) => e.type === "findings_generated" && e.meta?.scanId === id);
      return {
        scanId: id,
        completedAt: done.createdAt,
        durationS: started ? seconds(started.createdAt, done.createdAt) : null,
        findings: findings?.message ?? null,
      };
    });
}

export function ScanOverview({
  data,
  lastCompleted,
  events,
  now,
  className,
}: {
  data: FindingsResponse | undefined;
  lastCompleted: ScanRun | null;
  events: ActivityEvent[] | undefined;
  now: number | null;
  className?: string;
}) {
  const history = events ? toHistory(events) : [];
  return (
    <Card className={cn("flex flex-col", className)}>
      <CardHeader
        title="Scan overview"
        description="Classification of the latest completed scan"
        actions={
          lastCompleted?.commitSha && (
            <span className="flex items-center gap-1 font-mono text-xs text-subtle">
              <GitCommitHorizontal className="size-3.5" aria-hidden="true" />
              {lastCompleted.commitSha}
            </span>
          )
        }
      />
      {!data ? (
        lastCompleted === null ? (
          <EmptyState title="No completed scan yet" description="Results appear here after the first scan finishes." />
        ) : (
          <div className="space-y-3 p-5" aria-busy="true">
            <Skeleton className="h-2.5 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        )
      ) : (
        <div className="flex flex-1 flex-col divide-y divide-line">
          <div className="px-5 py-4">
            <StatusBreakdown data={data} />
          </div>
          <div className="px-5 py-4">
            <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted">
              <TriangleAlert className="size-3.5 text-stale" aria-hidden="true" />
              Cleanup risk of potentially stale flags
            </p>
            <StaleRisk data={data} />
          </div>
          <div className="flex-1 px-5 py-4">
            <p className="mb-2 text-xs font-medium text-muted">Recent scans</p>
            {history.length === 0 ? (
              <p className="text-xs text-subtle">No scan history in the recent activity log.</p>
            ) : (
              <ol className="space-y-2">
                {history.map((h) => (
                  <li key={h.scanId} className="flex items-start gap-2.5 text-xs">
                    <CheckCircle2 className="mt-px size-3.5 shrink-0 text-active" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap gap-x-2 text-fg">
                        <time dateTime={h.completedAt} title={formatDateTime(h.completedAt)}>
                          {formatRelativeTime(h.completedAt, now ?? undefined)}
                        </time>
                        {h.durationS !== null && <span className="text-subtle">took {h.durationS < 1 ? "under 1s" : `${h.durationS}s`}</span>}
                        <span className="font-mono text-subtle">{h.scanId}</span>
                      </p>
                      {h.findings && <p className="mt-0.5 truncate text-subtle">{h.findings}</p>}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}
