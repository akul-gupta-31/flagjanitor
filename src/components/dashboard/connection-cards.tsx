"use client";

import { ExternalLink, Flag, GitBranch } from "lucide-react";
import type { ReactNode } from "react";
import { api } from "@/lib/api";
import { useApiQuery } from "@/lib/hooks/use-api-query";
import { formatRelativeTime } from "@/lib/utils/format";
import { redactSecrets } from "@/lib/utils/redact";
import type { ConnectionState } from "@/types";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { ErrorState, Skeleton } from "@/components/ui/states";

const stateLabel: Record<ConnectionState, { label: string; tone: BadgeTone }> = {
  connected: { label: "Connected", tone: "active" },
  not_connected: { label: "Not connected", tone: "neutral" },
  error: { label: "Error", tone: "danger" },
};

function ConnectionCard({
  icon,
  label,
  state,
  primary,
  secondary,
  error,
  link,
}: {
  icon: ReactNode;
  label: string;
  state: ConnectionState;
  primary: ReactNode;
  secondary: ReactNode;
  error?: string;
  link?: string | null;
}) {
  const s = stateLabel[state];
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-2 text-xs font-medium text-muted">
          {icon}
          {label}
        </span>
        <Badge tone={s.tone}>{s.label}</Badge>
      </div>
      <div className="mt-3 flex items-center gap-2">
        <p className="truncate font-mono text-sm text-fg">{primary}</p>
        {link && (
          <a
            href={link}
            target="_blank"
            rel="noopener noreferrer"
            className="text-subtle hover:text-accent"
            aria-label={`Open ${label} in a new tab`}
          >
            <ExternalLink className="size-3.5" />
          </a>
        )}
      </div>
      <p className="mt-1 text-xs text-muted">{secondary}</p>
      {error && <p className="mt-2 text-xs text-danger">{redactSecrets(error)}</p>}
    </Card>
  );
}

/**
 * GitHub + Flagsmith connection status, read through the API layer.
 * "grid" lays the cards side by side; "stack" places them in one column.
 */
export function ConnectionCards({ layout = "grid" }: { layout?: "grid" | "stack" }) {
  const gridClass = layout === "grid" ? "grid gap-4 md:grid-cols-2" : "grid gap-4 md:grid-cols-2 lg:grid-cols-1";
  const { data, error, reload } = useApiQuery("connections", () =>
    api.getConnections(),
  );

  if (error) {
    return (
      <ErrorState
        title="Could not load connection status"
        error={error}
        onRetry={reload}
      />
    );
  }

  // Skeleton only on first load; refetches keep showing the current data.
  if (!data) {
    return (
      <div className={gridClass}>
        {[0, 1].map((i) => (
          <Card key={i} className="space-y-3 p-5">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-5 w-56" />
            <Skeleton className="h-3 w-40" />
          </Card>
        ))}
      </div>
    );
  }

  const { github, flagsmith } = data;
  return (
    <div className={gridClass}>
      <ConnectionCard
        icon={<GitBranch className="size-3.5" aria-hidden="true" />}
        label="GitHub repository"
        state={github.status}
        primary={github.repoFullName ?? "No repository connected"}
        secondary={
          github.status === "connected"
            ? `Branch ${github.defaultBranch ?? "—"} · connected ${formatRelativeTime(github.connectedAt)}`
            : "Connect a repository on the backend to enable scans."
        }
        error={github.error}
        link={github.repoUrl}
      />
      <ConnectionCard
        icon={<Flag className="size-3.5" aria-hidden="true" />}
        label="Flagsmith project"
        state={flagsmith.status}
        primary={flagsmith.projectName ?? "No project connected"}
        secondary={
          flagsmith.status === "connected"
            ? `Environment ${flagsmith.environmentName ?? "—"} · connected ${formatRelativeTime(flagsmith.connectedAt)}`
            : "Connect a Flagsmith project on the backend to enable scans."
        }
        error={flagsmith.error}
      />
    </div>
  );
}
