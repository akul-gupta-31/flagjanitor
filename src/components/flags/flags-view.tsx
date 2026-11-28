"use client";

import { ArrowRight, Info, ListChecks } from "lucide-react";
import { apiMode } from "@/lib/api";
import { useLatestFindings } from "@/lib/hooks/use-latest-findings";
import { gateDecision } from "@/lib/intelligence/safety-gate";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { ErrorState, Skeleton } from "@/components/ui/states";

/**
 * What FlagJanitor knows about flags comes from scans. There is no endpoint that
 * lists every flag in Flagsmith independently of a scan, so this page shows the
 * flags the latest scan covered and points to Findings. It never presents itself
 * as a complete live inventory.
 */
export function FlagsView() {
  const state = useLatestFindings();
  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
      <Card className="xl:col-span-2" data-testid="flags-scanned">
        <CardHeader
          title="Flags covered by the latest scan"
          description="Each flag the scan read is a finding, with its evidence, risk and Safety Gate decision"
          actions={<Badge tone={apiMode === "mock" ? "stale" : "accent"}>{apiMode === "mock" ? "Demo data" : "From the latest scan"}</Badge>}
        />
        <div className="px-5 py-4">
          {state.kind === "loading" && <Skeleton className="h-24 w-full" />}
          {state.kind === "error" && <ErrorState title="Could not load the latest scan" error={state.error} onRetry={state.retry} />}
          {(state.kind === "no-scan" || state.kind === "scan-failed" || state.kind === "scan-running") && (
            <p className="text-sm text-muted">
              {state.kind === "scan-running" ? "A scan is running." : state.kind === "scan-failed" ? "The latest scan failed." : "No scan has run yet."} Run a scan from the dashboard to see which flags it covers.
            </p>
          )}
          {state.kind === "ready" && (() => {
            const f = state.data.findings;
            const s = state.data.summary;
            const candidates = f.filter((x) => gateDecision(x) === "candidate").length;
            const stat = (label: string, n: number) => (
              <div className="rounded-md border border-line bg-surface-raised px-3 py-2.5">
                <dt className="text-xs text-muted">{label}</dt>
                <dd className="text-xl font-semibold text-fg tabular-nums">{n}</dd>
              </div>
            );
            return (
              <>
                <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {stat("Flags scanned", s.totalFlags)}
                  {stat("Likely active", s.likelyActive)}
                  {stat("Potentially stale", s.potentiallyStale)}
                  {stat("Inconclusive", s.inconclusive)}
                </dl>
                <p className="mt-3 text-sm text-muted">
                  {candidates} of {f.length} can proceed to human review in the Safety Gate. Every flag has its own page with the Dependency Detective, Evidence, Risk preview and Timeline.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <ButtonLink href="/findings" size="sm" variant="primary" icon={<ListChecks className="size-3.5" />}>Open all findings</ButtonLink>
                  <ButtonLink href="/findings?status=potentially_stale" size="sm" variant="secondary">Potentially stale only <ArrowRight className="size-3.5" aria-hidden="true" /></ButtonLink>
                </div>
              </>
            );
          })()}
        </div>
      </Card>
      <Card className="border-line" data-testid="flags-limitation">
        <CardHeader title="Why there is no full inventory here" actions={<Info className="size-4 text-subtle" aria-hidden="true" />} />
        <div className="space-y-2 px-5 py-4 text-sm text-muted">
          <p>FlagJanitor reads Flagsmith as part of a scan. There is no separate endpoint that lists every flag in your project on demand, so this page doesn&apos;t pretend to be a live inventory.</p>
          <p>Flags the scan never saw (other projects, flags created after the scan) won&apos;t appear until the next scan. Run a new scan from the dashboard to refresh.</p>
        </div>
      </Card>
    </div>
  );
}
