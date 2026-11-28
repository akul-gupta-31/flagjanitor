"use client";

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { ApiError, toApiError } from "@/lib/api";

export interface QueryState<T> {
  data: T | undefined;
  error: ApiError | null;
  /** True while a request for this key is in flight. */
  loading: boolean;
  /** Re-runs the request for every component using this key. */
  reload: () => void;
}

// ---------------------------------------------------------------------------
// Shared per-key store
//
// Every component that asks for the same key (e.g. the sidebar, the dashboard
// and the connection cards all reading "connections") shares one entry, so
// they always agree: one request, one result, and a retry anywhere updates
// all of them. Data is kept for the session (until a full reload) and
// refreshed whenever a component using the key mounts or becomes visible.
// ---------------------------------------------------------------------------

interface Snapshot {
  data: unknown;
  error: ApiError | null;
  loading: boolean;
}

interface Entry {
  snapshot: Snapshot;
  inFlight: Promise<void> | null;
  /** Incremented per request so a slow, superseded response is ignored. */
  generation: number;
  /** Last fetcher used, so the entry can be refreshed from outside a component. */
  fetcher: (() => Promise<unknown>) | null;
  listeners: Set<() => void>;
}

const store = new Map<string, Entry>();
const IDLE: Snapshot = { data: undefined, error: null, loading: false };
const PENDING: Snapshot = { data: undefined, error: null, loading: true };

function entryFor(key: string): Entry {
  let entry = store.get(key);
  if (!entry) {
    entry = { snapshot: PENDING, inFlight: null, generation: 0, listeners: new Set(), fetcher: null };
    store.set(key, entry);
  }
  return entry;
}

function update(entry: Entry, patch: Partial<Snapshot>) {
  entry.snapshot = { ...entry.snapshot, ...patch };
  entry.listeners.forEach((notify) => notify());
}

/** Starts a request unless one is already running (or `force` is set). */
function fetchKey(key: string, fetcher: () => Promise<unknown>, force: boolean) {
  const entry = entryFor(key);
  entry.fetcher = fetcher;
  if (entry.inFlight && !force) return;
  const generation = ++entry.generation;
  update(entry, { loading: true, error: null });
  const request = fetcher().then(
    (data) => {
      if (generation === entry.generation) update(entry, { data, error: null, loading: false });
    },
    (err: unknown) => {
      if (generation === entry.generation) update(entry, { error: toApiError(err), loading: false });
    },
  );
  entry.inFlight = request.finally(() => {
    if (generation === entry.generation) entry.inFlight = null;
  });
}

/**
 * Puts fresh data for a key (e.g. the proposal returned by a decision call)
 * so every component showing it updates immediately, and cancels any
 * older in-flight request for that key.
 */
export function setQueryData<T>(key: string, data: T): void {
  const entry = entryFor(key);
  entry.generation++;
  entry.inFlight = null;
  update(entry, { data, error: null, loading: false });
}

/**
 * Marks a key as changed: refetches it now if a mounted component uses it.
 * Unmounted keys refetch automatically on their next mount anyway.
 */
export function invalidateQuery(key: string): void {
  const entry = store.get(key);
  if (entry?.fetcher && entry.listeners.size > 0) fetchKey(key, entry.fetcher, true);
}

function getServerSnapshot(): Snapshot {
  return PENDING;
}

/**
 * Minimal data-fetching hook for the API layer.
 *
 * @param key     Identifies the request (e.g. `finding:${id}`). Changing it
 *                switches to that key's data. Pass null to skip fetching.
 * @param fetcher Performs the request. Need not be memoised.
 */
export function useApiQuery<T>(
  key: string | null,
  fetcher: () => Promise<T>,
): QueryState<T> {
  const fetcherRef = useRef(fetcher);
  useEffect(() => {
    fetcherRef.current = fetcher;
  });

  const subscribe = useCallback(
    (notify: () => void) => {
      if (key === null) return () => {};
      const entry = entryFor(key);
      entry.listeners.add(notify);
      return () => {
        entry.listeners.delete(notify);
      };
    },
    [key],
  );
  const getSnapshot = useCallback(
    () => (key === null ? IDLE : (store.get(key)?.snapshot ?? PENDING)),
    [key],
  );
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  // Fetch on mount, on key change, and when a hidden route becomes visible
  // again (Next re-runs effects then). Concurrent mounts share one request.
  useEffect(() => {
    if (key !== null) fetchKey(key, () => fetcherRef.current(), false);
  }, [key]);

  const reload = useCallback(() => {
    if (key !== null) fetchKey(key, () => fetcherRef.current(), true);
  }, [key]);

  return {
    data: snapshot.data as T | undefined,
    error: snapshot.error,
    loading: snapshot.loading,
    reload,
  };
}
