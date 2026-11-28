"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, toApiError, type ApiError } from "@/lib/api";
import type { ScanRun } from "@/types";

const POLL_INTERVAL_MS = 1_000;

export function isScanActive(scan: ScanRun | null | undefined): boolean {
  return scan?.status === "queued" || scan?.status === "running";
}

export interface ScanRunner {
  /** Most recent scan. undefined while loading, null if none has ever run. */
  scan: ScanRun | null | undefined;
  /** Most recent scan that completed successfully (source of the summary). */
  lastCompleted: ScanRun | null;
  /** True while a scan is queued/running or the start request is in flight. */
  busy: boolean;
  starting: boolean;
  /** Failed to load the latest scan. */
  loadError: ApiError | null;
  /** Failed to start a scan, or to poll its status. */
  actionError: ApiError | null;
  start: () => void;
  /** Re-load the latest scan (also resumes polling after an error). */
  refresh: () => void;
}

/**
 * Owns the scan lifecycle for the dashboard: loads the latest scan, starts
 * new scans (ignoring duplicate requests), and polls status until the scan
 * finishes. Progress values come only from the API; nothing is simulated
 * here, so live mode shows exactly what the backend reports.
 */
export function useScanRunner(callbacks: {
  onStarted?: (scan: ScanRun) => void;
  onFinished?: (scan: ScanRun) => void;
} = {}): ScanRunner {
  const [scan, setScan] = useState<ScanRun | null | undefined>(undefined);
  const [lastCompleted, setLastCompleted] = useState<ScanRun | null>(null);
  const [loadError, setLoadError] = useState<ApiError | null>(null);
  const [actionError, setActionError] = useState<ApiError | null>(null);
  const [starting, setStarting] = useState(false);
  const [loadNonce, setLoadNonce] = useState(0);
  const [pollNonce, setPollNonce] = useState(0);

  const startInFlight = useRef(false);
  const callbacksRef = useRef(callbacks);
  useEffect(() => {
    callbacksRef.current = callbacks;
  });

  const accept = useCallback((next: ScanRun | null) => {
    setScan(next);
    if (next?.status === "completed") setLastCompleted(next);
  }, []);

  // Load the latest scan on mount, on refresh, and whenever the page becomes
  // visible again (Next keeps hidden routes mounted and re-runs effects).
  useEffect(() => {
    let cancelled = false;
    api.getLatestScan().then(
      (latest) => {
        if (cancelled) return;
        setLoadError(null);
        accept(latest);
        // If the latest scan is still running, the summary should keep
        // showing the previous completed scan, which we don't know yet.
      },
      (err: unknown) => {
        if (!cancelled) setLoadError(toApiError(err));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [loadNonce, accept]);

  // Poll while a scan is active. Re-scheduled after every status update.
  const active = isScanActive(scan);
  const scanId = scan?.scanId;
  useEffect(() => {
    if (!active || !scanId) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      api.getScan(scanId).then(
        (next) => {
          if (cancelled) return;
          setActionError(null);
          accept(next);
          if (!isScanActive(next)) callbacksRef.current.onFinished?.(next);
        },
        (err: unknown) => {
          if (!cancelled) setActionError(toApiError(err));
        },
      );
    }, POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [active, scanId, scan, pollNonce, accept]);

  const start = useCallback(() => {
    // Guard against double clicks and repeated requests.
    if (startInFlight.current) return;
    startInFlight.current = true;
    setStarting(true);
    setActionError(null);
    api.startScan().then(
      (started) => {
        accept(started);
        callbacksRef.current.onStarted?.(started);
        // Some backends (Person A's) run the scan synchronously and return it
        // already finished, so no polling happens: report completion here.
        if (!isScanActive(started)) callbacksRef.current.onFinished?.(started);
      },
      (err: unknown) => setActionError(toApiError(err)),
    ).finally(() => {
      startInFlight.current = false;
      setStarting(false);
    });
  }, [accept]);

  const refresh = useCallback(() => {
    setActionError(null);
    setLoadNonce((n) => n + 1);
    setPollNonce((n) => n + 1);
  }, []);

  return {
    scan,
    lastCompleted,
    busy: starting || active,
    starting,
    loadError,
    actionError,
    start,
    refresh,
  };
}
