"use client";

import { api, type ApiError } from "@/lib/api";
import type { FindingsResponse, ScanRun } from "@/types";
import { useApiQuery } from "./use-api-query";

export type LatestFindingsState =
  | { kind: "loading" }
  | { kind: "error"; error: ApiError; retry: () => void }
  | { kind: "no-scan" }
  | { kind: "scan-running"; scan: ScanRun; refresh: () => void }
  | { kind: "scan-failed"; scan: ScanRun }
  | { kind: "ready"; scan: ScanRun; data: FindingsResponse; refreshing: boolean };

/**
 * Findings of the most recent scan, via the shared query store (so the
 * dashboard and findings pages reuse each other's data).
 *
 * Limitation: the contract exposes only the *latest* scan. While a scan is
 * running there is no way to fetch the previous scan's findings, so this
 * reports "scan-running" instead. See docs/API_CONTRACT.md open questions.
 */
export function useLatestFindings(): LatestFindingsState {
  const latest = useApiQuery("scan:latest", () => api.getLatestScan());
  const scan = latest.data;
  const scanId = scan?.status === "completed" ? scan.scanId : null;
  const findings = useApiQuery(scanId ? `findings:${scanId}` : null, () =>
    api.getFindings(scanId as string),
  );

  if (latest.error) return { kind: "error", error: latest.error, retry: latest.reload };
  if (scan === undefined) return { kind: "loading" };
  if (scan === null) return { kind: "no-scan" };
  if (scan.status === "failed") return { kind: "scan-failed", scan };
  if (scan.status !== "completed") return { kind: "scan-running", scan, refresh: latest.reload };
  if (findings.error) return { kind: "error", error: findings.error, retry: findings.reload };
  if (!findings.data) return { kind: "loading" };
  return { kind: "ready", scan, data: findings.data, refreshing: findings.loading || latest.loading };
}
