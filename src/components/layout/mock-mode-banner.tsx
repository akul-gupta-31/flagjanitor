"use client";

import { FlaskConical } from "lucide-react";
import { apiMode, resetDemoData } from "@/lib/api";

/**
 * Persistent notice shown whenever the UI is running on mock data, so demo
 * results are never mistaken for a real scan. Renders nothing in live mode.
 */
export function MockModeBanner() {
  if (apiMode !== "mock") return null;

  function handleReset() {
    if (!resetDemoData) return;
    if (!window.confirm("Reset all demo data? Proposals, PRs and activity stored by this browser will be cleared.")) {
      return;
    }
    resetDemoData();
    // Full reload so every component re-fetches from the fresh demo state
    // (Cache Components keeps hidden routes mounted with their old data).
    window.location.reload();
  }

  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-stale/20 bg-stale-muted px-4 py-1.5 text-xs text-stale"
    >
      <span className="flex items-center gap-1.5 font-medium">
        <FlaskConical className="size-3.5" aria-hidden="true" />
        Demo mode
      </span>
      <span className="text-stale/80 sm:hidden">Sample data, not a real scan.</span>
      <span className="hidden text-stale/80 sm:inline">
        Showing sample data. The repository, flags and results are not from a real scan.
      </span>
      <button
        type="button"
        onClick={handleReset}
        aria-label="Reset demo data"
        className="rounded px-1.5 font-medium whitespace-nowrap underline decoration-stale/40 underline-offset-2 hover:decoration-stale"
      >
        <span className="sm:hidden">Reset</span>
        <span className="hidden sm:inline">Reset demo data</span>
      </button>
    </div>
  );
}
