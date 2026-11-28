"use client";

import { ArrowRight, History, Play } from "lucide-react";
import Link from "next/link";
import { api } from "@/lib/api";
import { invalidateQuery, useApiQuery } from "@/lib/hooks/use-api-query";
import { useNow } from "@/lib/hooks/use-now";
import { isScanActive, useScanRunner } from "@/lib/hooks/use-scan-runner";
import { ActivityList } from "@/components/activity/activity-list";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";
import { FlagsOverview } from "./flags-overview";
import { HowItWorks } from "./how-it-works";
import { SafetyGate } from "@/components/safety-gate/safety-gate";
import { ScanOverview } from "./scan-overview";
import { ScanStatus } from "./scan-status";
import { ScanSummary } from "./scan-summary";

/** Events fetched: enough to rebuild a short scan history; the feed shows the newest few. */
const ACTIVITY_FETCH_LIMIT = 30;
const ACTIVITY_SHOWN = 6;

export function DashboardView() {
  const connections = useApiQuery("connections", () => api.getConnections());
  const activity = useApiQuery("activity:recent", () =>
    api.getActivity({ limit: ACTIVITY_FETCH_LIMIT }),
  );

  const runner = useScanRunner({
    onStarted: () => activity.reload(),
    onFinished: () => {
      activity.reload();
      // The Safety Gate (and any other view) reads the shared latest-scan query: refresh it too.
      invalidateQuery("scan:latest");
    },
  });

  const scanning = isScanActive(runner.scan);
  // Tick every second while scanning (elapsed time), otherwise every 30s.
  const now = useNow(scanning ? 1_000 : 30_000);

  // Everything below describes the most recent *completed* scan.
  const summaryScanId = runner.lastCompleted?.scanId ?? null;
  const findings = useApiQuery(summaryScanId ? `findings:${summaryScanId}` : null, () =>
    api.getFindings(summaryScanId as string),
  );
  const findingsError = findings.error?.code === "scan_not_complete" ? null : findings.error;

  const github = connections.data?.github;
  const flagsmith = connections.data?.flagsmith;
  const connected = github?.status === "connected" && flagsmith?.status === "connected";
  const canRun = runner.scan !== undefined && !runner.busy && connected;

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={
          github?.repoFullName && flagsmith?.projectName ? (
            <>
              Cleanup overview for <span className="font-mono text-fg">{github.repoFullName}</span> against{" "}
              <span className="text-fg">{flagsmith.projectName}</span> · {flagsmith.environmentName}
            </>
          ) : (
            "Scan results, flags that need attention and recent activity."
          )
        }
        actions={
          <div className="flex flex-col items-start gap-1 sm:items-end">
            <Button
              variant="primary"
              icon={<Play className="size-4" />}
              loading={runner.starting || scanning}
              disabled={!canRun}
              onClick={runner.start}
              className="h-10 px-5"
            >
              {scanning ? "Scanning…" : runner.starting ? "Starting…" : "Run scan"}
            </Button>
            {connections.data && !connected && (
              <p className="text-xs text-muted">Connect GitHub and Flagsmith to run a scan.</p>
            )}
          </div>
        }
      />

      <div className="space-y-5">
        <HowItWorks />
        <SafetyGate />

        {/* Run scan depends on connection status, so its failure is shown here
            (not only in the top bar) with a retry. */}
        {connections.error && (
          <ErrorState
            title="Could not load connection status"
            error={connections.error}
            onRetry={connections.reload}
          />
        )}

        <ScanStatus runner={runner} repo={github?.repoFullName ?? null} now={now} />

        {/* If the latest scan failed to load, ScanStatus shows the error and a
            retry; placeholder tiles here would wrongly suggest it is loading. */}
        {!runner.loadError && (
          <ScanSummary
            data={findings.data}
            error={findingsError}
            onRetry={findings.reload}
            hasCompletedScan={summaryScanId !== null}
            scanRunning={scanning}
            noScanYet={runner.scan === null}
            onRunScan={runner.start}
            canRunScan={canRun}
          />
        )}

        {/* Explicit single column (minmax(0,1fr)) so wide content can't overflow on
            phones; side by side only from xl, where the activity column has room. */}
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-5">
          {!runner.loadError && (
            <ScanOverview
              data={findingsError ? undefined : findings.data}
              lastCompleted={runner.lastCompleted}
              events={activity.data?.events}
              now={now}
              className="min-w-0 xl:col-span-3"
            />
          )}

          <Card className={runner.loadError ? "flex min-w-0 flex-col xl:col-span-5" : "flex min-w-0 flex-col xl:col-span-2"}>
            <CardHeader
              title="Recent activity"
              description="Scans, findings, proposals and pull requests"
              actions={
                <Link
                  href="/activity"
                  aria-label="View all activity"
                  className="flex items-center gap-1 text-xs font-medium text-accent hover:text-fg"
                >
                  View all
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              }
            />
            {activity.error ? (
              <div className="p-4">
                <ErrorState title="Could not load activity" error={activity.error} onRetry={activity.reload} />
              </div>
            ) : !activity.data ? (
              <div className="space-y-4 p-4" aria-busy="true">
                {Array.from({ length: 4 }, (_, i) => (
                  <div key={i} className="flex gap-3">
                    <Skeleton className="size-6 shrink-0" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-3.5 w-32" />
                      <Skeleton className="h-3 w-full" />
                    </div>
                  </div>
                ))}
              </div>
            ) : activity.data.events.length === 0 ? (
              <EmptyState
                icon={<History className="size-6" />}
                title="No activity yet"
                description="Connections, scans and decisions will be recorded here."
              />
            ) : (
              <ActivityList events={activity.data.events.slice(0, ACTIVITY_SHOWN)} now={now} compact />
            )}
          </Card>
        </div>

        {!findingsError && !runner.loadError && (
          <FlagsOverview findings={findings.data?.findings} hasCompletedScan={summaryScanId !== null} />
        )}
      </div>
    </>
  );
}
