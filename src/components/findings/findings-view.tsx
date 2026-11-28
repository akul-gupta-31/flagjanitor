"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { GitCommitHorizontal, LayoutDashboard, ListX, RotateCw, ScanSearch, TriangleAlert } from "lucide-react";
import { useCallback, useEffect, useRef } from "react";
import {
  DEFAULT_QUERY,
  SORT_LABEL,
  STATUSES,
  applyFindingsQuery,
  findingsListHref,
  isFiltered,
  parseFindingsQuery,
  serializeFindingsQuery,
  type FindingsQuery,
} from "@/lib/findings/query";
import { redactSecrets } from "@/lib/utils/redact";
import { useLatestFindings } from "@/lib/hooks/use-latest-findings";
import { useNow } from "@/lib/hooks/use-now";
import { FLAG_STATUS, LEVEL_LABEL } from "@/lib/utils/labels";
import { formatDateTime, formatRelativeTime } from "@/lib/utils/format";
import type { FindingSummary, FlagStatus } from "@/types";
import { MetricCards } from "@/components/dashboard/scan-summary";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";
import { FindingsHeader as Header } from "./findings-header";
import { FindingsTable } from "./findings-table";
import { FindingsToolbar } from "./findings-toolbar";

/** Detail link that remembers the list's filters so "Back to findings" restores them. */
export function findingDetailHref(finding: FindingSummary, query: FindingsQuery): string {
  const base = `/findings/${encodeURIComponent(finding.id)}`;
  const back = serializeFindingsQuery(query);
  return back ? `${base}?back=${encodeURIComponent(back)}` : base;
}

export function FindingsView() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const query = parseFindingsQuery(searchParams);
  const state = useLatestFindings();
  const now = useNow(30_000);

  // The latest *intended* query. router.replace is asynchronous, so two quick
  // changes (e.g. classification then risk) must build on each other rather
  // than on the not-yet-updated URL, or the first change is lost. Re-synced
  // from the URL whenever it actually changes (back/forward, external links).
  const intended = useRef<FindingsQuery>(query);
  const urlKey = searchParams.toString();
  useEffect(() => {
    intended.current = parseFindingsQuery(new URLSearchParams(urlKey));
  }, [urlKey]);

  // replace (not push): filter tweaks shouldn't flood the back button.
  const update = useCallback(
    (patch: Partial<FindingsQuery>) => {
      const nextQuery = { ...intended.current, ...patch };
      intended.current = nextQuery;
      const next = findingsListHref(nextQuery);
      router.replace(next === "/findings" ? pathname : next, { scroll: false });
    },
    [router, pathname],
  );
  const clear = useCallback(() => update(DEFAULT_QUERY), [update]);

  if (state.kind === "loading") {
    return (
      <>
        <Header />
        <div className="space-y-4" aria-busy="true">
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />)}
          </div>
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-72 w-full" />
        </div>
      </>
    );
  }

  if (state.kind === "error") {
    return (
      <>
        <Header />
        <ErrorState title="Could not load findings" error={state.error} onRetry={state.retry} />
      </>
    );
  }

  if (state.kind === "no-scan") {
    return (
      <>
        <Header />
        <Card>
          <EmptyState
            icon={<ScanSearch className="size-6" />}
            title="No scan has run yet"
            description="Findings appear after the first scan of the connected repository."
            action={<ButtonLink href="/" variant="primary" size="sm" icon={<LayoutDashboard className="size-3.5" />}>Go to dashboard to run a scan</ButtonLink>}
          />
        </Card>
      </>
    );
  }

  if (state.kind === "scan-running") {
    return (
      <>
        <Header />
        <Card>
          <EmptyState
            icon={<Spinner className="size-6 text-accent" />}
            title="A scan is in progress"
            description="Findings will be available when it completes. The API only exposes the latest scan, so earlier results can't be shown meanwhile."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button size="sm" icon={<RotateCw className="size-3.5" />} onClick={state.refresh}>Check again</Button>
                <ButtonLink href="/" size="sm" variant="ghost">View progress on dashboard</ButtonLink>
              </div>
            }
          />
        </Card>
      </>
    );
  }

  if (state.kind === "scan-failed") {
    return (
      <>
        <Header />
        <Card>
          <EmptyState
            icon={<TriangleAlert className="size-6 text-danger" />}
            title="The latest scan failed"
            description={state.scan.error ? redactSecrets(state.scan.error) : "The backend did not report a reason. Run a new scan from the dashboard."}
            action={<ButtonLink href="/" size="sm">Go to dashboard</ButtonLink>}
          />
        </Card>
      </>
    );
  }

  const { scan, data, refreshing } = state;
  const rows = applyFindingsQuery(data.findings, query);
  const counts = Object.fromEntries(
    STATUSES.map((s) => [s, data.findings.filter((f) => f.status === s).length]),
  ) as Record<FlagStatus, number>;
  const activeFilters = [
    query.q && `matching "${query.q}"`,
    query.status && FLAG_STATUS[query.status].label.toLowerCase(),
    query.risk && `${query.risk === "unknown" ? "unknown" : LEVEL_LABEL[query.risk].toLowerCase()} cleanup risk`,
  ].filter(Boolean);

  return (
    <>
      <Header />
      <div className="space-y-5">
        <MetricCards
          data={data}
          updating={refreshing}
          selected={query.status}
          hrefFor={(status) => findingsListHref({ ...query, status: status ?? null })}
        />

        <Card>
          <div className="border-b border-line px-5 py-4">
            <FindingsToolbar query={query} onChange={update} onClear={clear} counts={counts} />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-line px-5 py-2.5 text-xs">
            <p className="text-muted" aria-live="polite">
              Showing <span className="font-medium text-fg tabular-nums">{rows.length}</span> of{" "}
              <span className="tabular-nums">{data.findings.length}</span> flags
              {activeFilters.length > 0 && <> {activeFilters.join(", ")}</>}
              {query.sort !== "priority" && <span className="text-subtle"> · sorted by {SORT_LABEL[query.sort].toLowerCase()}</span>}
            </p>
            <p className="flex flex-wrap items-center gap-x-2 text-subtle">
              <span>
                From scan <span className="font-mono">{scan.scanId}</span>, completed{" "}
                <time dateTime={scan.completedAt ?? undefined} title={formatDateTime(scan.completedAt)}>
                  {formatRelativeTime(scan.completedAt, now ?? undefined)}
                </time>
              </span>
              {scan.commitSha && (
                <span className="flex items-center gap-1 font-mono">
                  <GitCommitHorizontal className="size-3.5" aria-hidden="true" />
                  {scan.commitSha}
                </span>
              )}
            </p>
          </div>

          {data.findings.length === 0 ? (
            <EmptyState title="The latest scan found no feature flags" description="Nothing to review in this repository." />
          ) : rows.length === 0 ? (
            <EmptyState
              icon={<ListX className="size-6" />}
              title="No flags match these filters"
              description={isFiltered(query) ? `No flags ${activeFilters.join(", ")}.` : undefined}
              action={<Button size="sm" onClick={clear}>Clear filters</Button>}
            />
          ) : (
            <FindingsTable
              findings={rows}
              hrefFor={(f) => findingDetailHref(f, query)}
              sort={{ value: query.sort, onChange: (sort) => update({ sort }) }}
              detectedAt={scan.completedAt}
              now={now}
              label="Findings"
            />
          )}
        </Card>
      </div>
    </>
  );
}
