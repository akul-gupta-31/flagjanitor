"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Current time that re-renders every `intervalMs`, so relative timestamps
 * ("2 minutes ago", elapsed scan time) stay accurate.
 *
 * Returns null while prerendering. With Cache Components, reading
 * `Date.now()` during render would freeze a build-time value into the static
 * shell, so the clock is only read in the browser. The value is rounded down
 * to the interval, which keeps it stable between ticks as
 * useSyncExternalStore requires.
 */
export function useNow(intervalMs: number): number | null {
  const subscribe = useCallback(
    (onTick: () => void) => {
      const id = setInterval(onTick, intervalMs);
      return () => clearInterval(id);
    },
    [intervalMs],
  );
  const getSnapshot = useCallback(
    () => Math.floor(Date.now() / intervalMs) * intervalMs,
    [intervalMs],
  );
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

function getServerSnapshot(): null {
  return null;
}
