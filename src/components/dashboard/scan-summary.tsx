import Link from "next/link";
import { CircleCheck, CircleHelp, Flag, Play, ScanSearch, TriangleAlert, type LucideIcon } from "lucide-react";
import type { ApiError } from "@/lib/api";
import { findingsHref } from "@/lib/utils/labels";
import { cn } from "@/lib/utils/cn";
import type { FindingsResponse, FlagStatus } from "@/types";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";

interface Metric {
  label: string;
  value: number;
  detail: string;
  icon: LucideIcon;
  iconClass: string;
  status?: FlagStatus;
}

/** Supporting details are derived from the findings payload, never invented. */
function toMetrics({ summary, findings }: FindingsResponse): Metric[] {
  const refs = findings.reduce((n, f) => n + f.referenceCount, 0);
  const pct = (n: number) => (summary.totalFlags ? Math.round((n / summary.totalFlags) * 100) : 0);
  const staleHighRisk = findings.filter((f) => f.status === "potentially_stale" && f.cleanupRisk === "high").length;
  // Possible (ambiguous) references count as references: "no references" must mean none at all.
  const unreferenced = findings.filter((f) => f.status === "inconclusive" && f.referenceCount === 0 && !f.possibleReferenceCount).length;
  return [
    {
      label: "Flags scanned",
      value: summary.totalFlags,
      detail: `${refs} code reference${refs === 1 ? "" : "s"} found`,
      icon: Flag,
      iconClass: "text-accent bg-accent-muted border-accent/20",
    },
    {
      label: "Likely active",
      value: summary.likelyActive,
      detail: `${pct(summary.likelyActive)}% of scanned flags`,
      icon: CircleCheck,
      iconClass: "text-active bg-active-muted border-active/20",
      status: "likely_active",
    },
    {
      label: "Potentially stale",
      value: summary.potentiallyStale,
      detail:
        summary.potentiallyStale === 0
          ? "Nothing to review"
          : `${staleHighRisk} high cleanup risk · review evidence first`,
      icon: TriangleAlert,
      iconClass: "text-stale bg-stale-muted border-stale/20",
      status: "potentially_stale",
    },
    {
      label: "Inconclusive",
      value: summary.inconclusive,
      detail:
        unreferenced > 0
          ? `Need manual review · ${unreferenced} with no references here`
          : "Need manual review before any cleanup",
      icon: CircleHelp,
      iconClass: "text-inconclusive bg-inconclusive-muted border-inconclusive/20",
      status: "inconclusive",
    },
  ];
}

function MetricCard({
  metric,
  updating,
  href,
  selected,
}: {
  metric: Metric;
  updating: boolean;
  href: string;
  selected: boolean;
}) {
  const Icon = metric.icon;
  return (
    <Link
      href={href}
      aria-current={selected ? "true" : undefined}
      className={cn(
        "group flex flex-col rounded-lg border bg-surface p-4 transition-colors hover:border-line-strong hover:bg-surface-raised",
        selected ? "border-accent/60 ring-1 ring-accent/40" : "border-line",
      )}
    >
      <span className="flex items-start justify-between gap-2">
        <span className="text-xs font-medium text-muted">{metric.label}</span>
        <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-md border", metric.iconClass)}>
          <Icon className="size-3.5" aria-hidden="true" />
        </span>
      </span>
      <span className={cn("mt-1 text-[28px] leading-none font-semibold text-fg tabular-nums transition-opacity", updating && "opacity-50")}>
        {metric.value}
      </span>
      <span className="mt-2.5 border-t border-line pt-2.5 text-xs leading-snug text-subtle group-hover:text-muted max-[359px]:hidden">
        {metric.detail}
      </span>
    </Link>
  );
}

export function ScanSummary({
  data,
  error,
  onRetry,
  hasCompletedScan,
  scanRunning,
  noScanYet,
  onRunScan,
  canRunScan,
}: {
  data: FindingsResponse | undefined;
  error: ApiError | null;
  onRetry: () => void;
  hasCompletedScan: boolean;
  scanRunning: boolean;
  noScanYet: boolean;
  onRunScan: () => void;
  canRunScan: boolean;
}) {
  if (error) {
    return <ErrorState title="Could not load scan results" error={error} onRetry={onRetry} />;
  }

  if (noScanYet) {
    return (
      <Card>
        <EmptyState
          icon={<ScanSearch className="size-6" />}
          title="No scan results yet"
          description="Run a scan to find feature flag references in the repository and classify each flag."
          action={
            <Button variant="primary" size="sm" icon={<Play className="size-3.5" />} onClick={onRunScan} disabled={!canRunScan}>
              Run first scan
            </Button>
          }
        />
      </Card>
    );
  }

  if (!hasCompletedScan && scanRunning) {
    return (
      <Card>
        <EmptyState
          icon={<ScanSearch className="size-6" />}
          title="Results will appear when the scan completes"
          description="There is no earlier completed scan to show in the meantime."
        />
      </Card>
    );
  }

  if (!data) {
    return (
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-busy="true">
        {[0, 1, 2, 3].map((i) => (
          <Card key={i} className="space-y-3 p-4">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-7 w-10" />
            <Skeleton className="h-3 w-32 max-w-full" />
          </Card>
        ))}
      </div>
    );
  }

  return (
    <section aria-label="Scan summary">
      <MetricCards data={data} updating={scanRunning} />
      {scanRunning && (
        <p className="mt-2 text-xs text-subtle">
          Showing the previous scan&apos;s results until the current scan completes.
        </p>
      )}
    </section>
  );
}

/**
 * The four metric cards. On the dashboard they link to the filtered findings
 * list; the findings page passes `hrefFor` (to keep its other filters) and
 * `selected` to highlight the active status filter (null = all flags).
 */
export function MetricCards({
  data,
  updating = false,
  hrefFor = findingsHref,
  selected,
}: {
  data: FindingsResponse;
  updating?: boolean;
  hrefFor?: (status: FlagStatus | undefined) => string;
  selected?: FlagStatus | null;
}) {
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {toMetrics(data).map((m) => (
        <MetricCard
          key={m.label}
          metric={m}
          updating={updating}
          href={hrefFor(m.status)}
          selected={selected !== undefined && (m.status ?? null) === selected}
        />
      ))}
    </div>
  );
}
