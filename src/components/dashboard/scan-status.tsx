"use client";

import { CheckCircle2, Clock, GitCommitHorizontal, ScanSearch, TriangleAlert } from "lucide-react";
import { redactSecrets } from "@/lib/utils/redact";
import { apiMode } from "@/lib/api";
import type { ScanRunner } from "@/lib/hooks/use-scan-runner";
import { formatDateTime, formatRelativeTime } from "@/lib/utils/format";
import type { ScanRun } from "@/types";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ProgressBar } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";
import { ErrorState, Skeleton } from "@/components/ui/states";

function elapsedLabel(startedAt: string, now: number | null): string {
  if (now === null) return "—";
  const seconds = Math.max(0, Math.floor((now - new Date(startedAt).getTime()) / 1000));
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m > 0 ? `${m}m ${s.toString().padStart(2, "0")}s` : `${s}s`;
}

function durationLabel(scan: ScanRun): string | null {
  if (!scan.completedAt) return null;
  const ms = new Date(scan.completedAt).getTime() - new Date(scan.startedAt).getTime();
  const seconds = Math.round(ms / 1000);
  if (!(ms >= 0)) return null;
  return `took ${ms < 1000 ? "under 1s" : seconds < 60 ? `${seconds}s` : `${Math.round(seconds / 60)}m`}`;
}

function RunningScan({ scan, repo, now }: { scan: ScanRun; repo: string | null; now: number | null }) {
  const hasProgress = scan.progress !== null;
  return (
    <Card className="border-accent/30 p-5" aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Spinner className="size-4 text-accent" />
          <p className="text-sm font-medium text-fg">
            {scan.status === "queued" ? "Scan queued" : "Scanning"}
            {repo && <span className="font-mono text-muted"> {repo}</span>}
          </p>
        </div>
        <p className="flex items-center gap-1.5 text-xs text-muted tabular-nums">
          <Clock className="size-3.5" aria-hidden="true" />
          Elapsed {elapsedLabel(scan.startedAt, now)}
          {hasProgress && <span className="text-fg"> · {scan.progress}%</span>}
        </p>
      </div>
      <ProgressBar
        value={scan.progress}
        label={hasProgress ? "Scan progress" : "Scan in progress"}
        className="mt-4"
      />
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <p className="text-muted">{scan.currentStep ?? "Waiting for status from the backend…"}</p>
        {!hasProgress && (
          <p className="text-subtle">The backend has not reported a percentage for this scan.</p>
        )}
        {apiMode === "mock" && hasProgress && (
          <p className="text-subtle">Simulated scan (demo data)</p>
        )}
      </div>
      <p className="mt-3 text-xs text-subtle">
        Scans are read-only. Nothing in the repository or Flagsmith is changed.
      </p>
    </Card>
  );
}

export function ScanStatus({
  runner,
  repo,
  now,
}: {
  runner: ScanRunner;
  repo: string | null;
  now: number | null;
}) {
  const { scan, lastCompleted, loadError, actionError, start, refresh, busy } = runner;

  if (loadError) {
    return <ErrorState title="Could not load the latest scan" error={loadError} onRetry={refresh} />;
  }

  if (scan === undefined) {
    return (
      <Card className="p-5">
        <Skeleton className="h-4 w-72 max-w-full" />
      </Card>
    );
  }

  const shown = scan?.status === "completed" ? scan : lastCompleted;

  return (
    <div className="space-y-3">
      {actionError && (
        <ErrorState
          title={busy ? "Lost contact with the scan" : "The scan could not be started"}
          error={actionError}
          onRetry={busy ? refresh : start}
        />
      )}

      {scan && (scan.status === "queued" || scan.status === "running") && (
        <RunningScan scan={scan} repo={repo} now={now} />
      )}

      {scan?.status === "failed" && (
        <Card className="flex flex-wrap items-start gap-3 border-danger/30 p-5" role="alert">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-fg">The last scan failed</p>
            <p className="mt-0.5 text-sm text-muted">
              {scan.error ? redactSecrets(scan.error) : "The backend did not report a reason."} Previous results are still shown below.
            </p>
          </div>
          <Button size="sm" variant="secondary" onClick={start} disabled={busy}>
            Run scan again
          </Button>
        </Card>
      )}

      {shown ? (
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
          <span className="flex items-center gap-1.5">
            <CheckCircle2 className="size-3.5 text-active" aria-hidden="true" />
            Last scan completed{" "}
            <time dateTime={shown.completedAt ?? undefined} title={formatDateTime(shown.completedAt)} className="text-fg">
              {formatRelativeTime(shown.completedAt, now ?? undefined)}
            </time>
          </span>
          <span className="text-subtle">{formatDateTime(shown.completedAt)}</span>
          {shown.commitSha && (
            <span className="flex items-center gap-1 font-mono text-subtle">
              <GitCommitHorizontal className="size-3.5" aria-hidden="true" />
              {shown.commitSha}
            </span>
          )}
          {durationLabel(shown) && <span className="text-subtle">{durationLabel(shown)}</span>}
        </p>
      ) : (
        scan === null && (
          <p className="flex items-center gap-1.5 text-xs text-muted">
            <ScanSearch className="size-3.5" aria-hidden="true" />
            No scans have run yet.
          </p>
        )
      )}
    </div>
  );
}
