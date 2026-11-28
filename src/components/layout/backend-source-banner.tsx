"use client";

import { Server } from "lucide-react";
import { api, apiMode } from "@/lib/api";
import { useApiQuery } from "@/lib/hooks/use-api-query";

/**
 * Live mode only. When Person A's backend is scanning its offline fixture
 * (backend "demo" mode), say so on every page: the scanner, policy and diffs are
 * real, but the repository and Flagsmith records are a built-in sample.
 * Live repositories show a smaller "connected" note instead. Renders nothing
 * in demo mode (the demo banner covers that) or while connections load.
 */
export function BackendSourceBanner() {
  const enabled = apiMode === "live";
  const connections = useApiQuery(enabled ? "connections" : null, () => api.getConnections());
  const backend = connections.data?.backend;
  if (!enabled || !backend) return null;

  if (backend.mode === "demo") {
    return (
      <div role="status" data-testid="backend-fixture-banner" className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-accent/20 bg-accent-muted px-4 py-1.5 text-xs text-accent">
        <span className="flex items-center gap-1.5 font-medium">
          <Server className="size-3.5" aria-hidden="true" />
          Backend fixture
        </span>
        <span className="text-accent/80 sm:hidden">Real analysis, sample repository.</span>
        <span className="hidden text-accent/80 sm:inline">
          Real scanner and policy from Person A&apos;s backend, run on its built-in sample repository and invented Flagsmith records.
        </span>
      </div>
    );
  }
  return (
    <div role="status" data-testid="backend-live-banner" className="flex items-center justify-center gap-1.5 border-b border-active/20 bg-active-muted px-4 py-1 text-xs text-active">
      <Server className="size-3.5" aria-hidden="true" />
      Live: repository “{backend.repositoryId}” and the configured Flagsmith project
    </div>
  );
}

/** Top-bar chip naming the data source: demo data, backend fixture, or live. */
export function DataSourceChip() {
  const live = apiMode === "live";
  const connections = useApiQuery(live ? "connections" : null, () => api.getConnections());
  const mode = connections.data?.backend?.mode;
  const [label, tone] = !live
    ? ["Demo data", "border-stale/30 bg-stale-muted text-stale"]
    : mode === "demo"
      ? ["Backend fixture", "border-accent/30 bg-accent-muted text-accent"]
      : ["Live API", "border-active/30 bg-active-muted text-active"];
  return <span className={`shrink-0 rounded border px-2 py-0.5 text-[11px] font-medium ${tone}`}>{label}</span>;
}
