"use client";

import Link from "next/link";
import { Building2, Check, ChevronDown, Flag, GitBranch, RotateCw, Settings, type LucideIcon } from "lucide-react";
import { api, apiMode } from "@/lib/api";
import { useApiQuery } from "@/lib/hooks/use-api-query";
import { cn } from "@/lib/utils/cn";
import type { ConnectionState, ConnectionStatus } from "@/types";
import { StatusDot, type BadgeTone } from "@/components/ui/badge";
import { Menu } from "@/components/ui/menu";
import { Skeleton } from "@/components/ui/states";

const STATE_TONE: Record<ConnectionState, BadgeTone> = {
  connected: "active",
  not_connected: "neutral",
  error: "danger",
};

interface ContextItem {
  key: string;
  label: string;
  icon: LucideIcon;
  value: string;
  detail: string | null;
  state: ConnectionState;
  noun: string;
  mono: boolean;
}

/**
 * Derives the organization / repository / Flagsmith context from the
 * connection status. "Organization" is the GitHub owner of the connected
 * repository. The API exposes exactly one connection of each kind, so the
 * menus show the active one and explain that switching is configured on the
 * backend; nothing here pretends to offer other projects.
 */
function toItems(c: ConnectionStatus): ContextItem[] {
  const repo = c.github.repoFullName;
  // "owner/name" for GitHub; anything else (a backend fixture, a local checkout) has no owner.
  const [owner, name] = repo && repo.includes("/") ? [repo.split("/")[0], repo.split("/").slice(1).join("/")] : [repo ? "Not on GitHub" : null, repo];
  return [
    {
      key: "org",
      label: "Organization",
      icon: Building2,
      value: owner ?? "Not connected",
      detail: "GitHub owner of the connected repository",
      state: c.github.status,
      noun: "organization",
      mono: false,
    },
    {
      key: "repo",
      label: "Repository",
      icon: GitBranch,
      value: name ?? "Not connected",
      detail: c.github.defaultBranch ? `Default branch: ${c.github.defaultBranch}` : null,
      state: c.github.status,
      noun: "repository",
      mono: true,
    },
    {
      key: "flagsmith",
      label: "Flagsmith",
      icon: Flag,
      value: c.flagsmith.projectName
        ? `${c.flagsmith.projectName} · ${c.flagsmith.environmentName ?? "—"}`
        : "Not connected",
      detail: c.flagsmith.environmentName ? `Environment: ${c.flagsmith.environmentName}` : null,
      state: c.flagsmith.status,
      noun: "Flagsmith project",
      mono: false,
    },
  ];
}

function SelectorMenu({ item }: { item: ContextItem }) {
  const Icon = item.icon;
  return (
    <Menu
      label={`${item.label}: ${item.value}`}
      trigger={
        <>
          <Icon className="size-3.5 shrink-0 text-subtle" aria-hidden="true" />
          <span className="flex min-w-0 flex-col leading-tight">
            <span className="text-[10px] font-medium tracking-wider text-subtle uppercase">{item.label}</span>
            <span className={cn("truncate text-[13px] font-medium text-fg", item.mono && "font-mono")}>
              {item.value}
            </span>
          </span>
          <ChevronDown className="size-3.5 shrink-0 text-subtle" aria-hidden="true" />
        </>
      }
    >
      {(close) => (
        <div>
          <div className="flex items-center gap-2 rounded-md bg-surface-hover px-3 py-2">
            <StatusDot tone={STATE_TONE[item.state]} />
            <span className="min-w-0 flex-1">
              <span className={cn("block truncate text-sm text-fg", item.mono && "font-mono")}>{item.value}</span>
              {item.detail && <span className="block text-xs text-muted">{item.detail}</span>}
            </span>
            <Check className="size-4 text-accent" aria-label="Selected" />
          </div>
          <p className="px-3 pt-2 pb-1 text-xs leading-relaxed text-subtle">
            Only one {item.noun} is connected. Connections are configured on the FlagJanitor backend.
            {apiMode === "mock" && " This is demo connection data."}
          </p>
          <Link
            href="/settings"
            onClick={close}
            className="mt-1 flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-medium text-accent hover:bg-surface-hover"
          >
            <Settings className="size-3.5" aria-hidden="true" />
            Connection settings
          </Link>
        </div>
      )}
    </Menu>
  );
}

/** "Connection status unavailable" with a retry (shared store: retries everywhere). */
function ConnectionsUnavailable({ onRetry }: { onRetry: () => void }) {
  return (
    <p className="flex items-center gap-2 text-xs text-muted">
      <StatusDot tone="danger" /> Connection status unavailable
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium text-accent hover:bg-surface-hover hover:text-fg"
      >
        <RotateCw className="size-3" aria-hidden="true" /> Retry
      </button>
    </p>
  );
}

/** Horizontal selectors for the desktop top bar. */
export function ContextSelectors() {
  const { data, error, reload } = useApiQuery("connections", () => api.getConnections());

  if (error) return <ConnectionsUnavailable onRetry={reload} />;
  if (!data) {
    return (
      <div className="flex items-center gap-4" aria-busy="true">
        <Skeleton className="h-7 w-28" />
        <Skeleton className="h-7 w-36" />
        <Skeleton className="h-7 w-40" />
      </div>
    );
  }

  const items = toItems(data);
  return (
    <nav aria-label="Project context" className="flex min-w-0 items-center gap-1">
      {items.map((item, i) => (
        <div key={item.key} className="flex min-w-0 items-center gap-1">
          {i > 0 && <span className="text-line-strong" aria-hidden="true">/</span>}
          <SelectorMenu item={item} />
        </div>
      ))}
    </nav>
  );
}

/** Stacked, read-only context list for the mobile drawer. */
export function ContextList() {
  const { data, error, reload } = useApiQuery("connections", () => api.getConnections());
  if (error) return <ConnectionsUnavailable onRetry={reload} />;
  if (!data) return <Skeleton className="h-16 w-full" />;
  return (
    <dl className="space-y-2.5">
      {toItems(data).map((item) => (
        <div key={item.key} className="flex items-center gap-2.5">
          <item.icon className="size-3.5 shrink-0 text-subtle" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <dt className="text-[10px] font-medium tracking-wider text-subtle uppercase">{item.label}</dt>
            <dd className={cn("truncate text-sm text-fg", item.mono && "font-mono")}>{item.value}</dd>
          </div>
          <StatusDot tone={STATE_TONE[item.state]} />
        </div>
      ))}
    </dl>
  );
}
