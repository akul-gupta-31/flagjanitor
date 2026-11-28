"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Which files of a proposal the developer has *excluded* from review, kept in
 * sessionStorage per proposal so selections survive navigating within the
 * review workflow (finding ↔ proposal, reloads) for the browser session.
 * This is local UI state only: nothing is sent until the developer approves
 * or requests a revision, and no repository file is ever touched.
 */
const PREFIX = "flagjanitor.review.";
const EMPTY: readonly string[] = Object.freeze([]);
const listeners = new Set<() => void>();
const cache = new Map<string, readonly string[]>();

function read(proposalId: string): readonly string[] {
  const cached = cache.get(proposalId);
  if (cached) return cached;
  let value: readonly string[] = EMPTY;
  try {
    const raw = window.sessionStorage.getItem(PREFIX + proposalId);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (Array.isArray(parsed) && parsed.every((p) => typeof p === "string")) value = Object.freeze(parsed);
  } catch {
    // Storage unavailable or corrupt: fall back to "nothing excluded".
  }
  cache.set(proposalId, value);
  return value;
}

function write(proposalId: string, excluded: readonly string[]) {
  const value = Object.freeze([...new Set(excluded)]);
  cache.set(proposalId, value);
  try {
    if (value.length) window.sessionStorage.setItem(PREFIX + proposalId, JSON.stringify(value));
    else window.sessionStorage.removeItem(PREFIX + proposalId);
  } catch {
    // Keep working in memory.
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export interface ReviewSelection {
  /** Paths the developer excluded. */
  excluded: ReadonlySet<string>;
  isIncluded: (path: string) => boolean;
  setIncluded: (path: string, included: boolean) => void;
  setAll: (paths: string[], included: boolean) => void;
}

export function useReviewSelection(proposalId: string): ReviewSelection {
  const getSnapshot = useCallback(() => read(proposalId), [proposalId]);
  const list = useSyncExternalStore(subscribe, getSnapshot, () => EMPTY);
  const excluded = new Set(list);

  const setIncluded = useCallback(
    (path: string, included: boolean) => {
      const current = read(proposalId);
      write(proposalId, included ? current.filter((p) => p !== path) : [...current, path]);
    },
    [proposalId],
  );
  const setAll = useCallback(
    (paths: string[], included: boolean) => write(proposalId, included ? [] : paths),
    [proposalId],
  );

  return { excluded, isIncluded: (p) => !excluded.has(p), setIncluded, setAll };
}
