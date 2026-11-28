"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CircleAlert, CircleCheck, ExternalLink, History, Info, RotateCw } from "lucide-react";
import { useState } from "react";
import { api, apiMode, toApiError, type ApiError } from "@/lib/api";
import {
  ACTIVITY_STATUS,
  CATEGORIES,
  CATEGORY_LABEL,
  matchesCategory,
  parseCategory,
  type ActivityCategory,
  type ActivityStatus,
} from "@/lib/activity/categories";
import { useApiQuery } from "@/lib/hooks/use-api-query";
import { useNow } from "@/lib/hooks/use-now";
import { ACTIVITY_LABEL, findingHref, proposalHref } from "@/lib/utils/labels";
import { formatDateTime, formatRelativeTime } from "@/lib/utils/format";
import { redactSecrets } from "@/lib/utils/redact";
import { cn } from "@/lib/utils/cn";
import type { ActivityEvent } from "@/types";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";
import { safeExternalUrl } from "@/components/pull-requests/pr-details";

const PAGE_SIZE = 25;

const STATUS_UI: Record<ActivityStatus, { label: string; tone: BadgeTone; icon: typeof Info; dot: string }> = {
  success: { label: "Success", tone: "active", icon: CircleCheck, dot: "bg-active" },
  failure: { label: "Failed", tone: "danger", icon: CircleAlert, dot: "bg-danger" },
  info: { label: "Info", tone: "neutral", icon: Info, dot: "bg-subtle" },
};

const dayFormat = new Intl.DateTimeFormat("en", { weekday: "long", month: "long", day: "numeric", year: "numeric" });

function groupByDay(events: ActivityEvent[]): Array<[string, ActivityEvent[]]> {
  const groups = new Map<string, ActivityEvent[]>();
  for (const e of events) {
    const d = new Date(e.createdAt);
    const key = Number.isNaN(d.getTime()) ? "Unknown date" : dayFormat.format(d);
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  return [...groups.entries()];
}

function EventLinks({ e }: { e: ActivityEvent }) {
  const m = e.meta ?? {};
  const prUrl = safeExternalUrl(m.pullRequestUrl);
  const isPr = e.type.startsWith("pr_");
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
      {m.flagKey && (m.findingId ? (
        <Link href={findingHref(m.findingId)} className="font-mono text-accent hover:text-fg">{m.flagKey}</Link>
      ) : (
        <span className="font-mono text-muted">{m.flagKey}</span>
      ))}
      {m.proposalId && (
        <Link href={isPr ? `${proposalHref(m.proposalId)}/pull-request` : proposalHref(m.proposalId)} className="text-accent hover:text-fg">
          {isPr ? "Pull request details" : "View proposal"}
        </Link>
      )}
      {prUrl && (
        <a href={prUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-accent hover:text-fg">
          {apiMode === "mock" ? "Demo PR link" : "Open on GitHub"} <ExternalLink className="size-3" aria-hidden="true" />
        </a>
      )}
      {m.scanId && <span className="font-mono text-subtle">scan {m.scanId}</span>}
    </div>
  );
}

/**
 * Full audit log. Events, timestamps and details come from the activity API
 * as-is (newest first). Category filtering is applied to the events loaded so
 * far; the API has no server-side type filter (API_CONTRACT.md question 22).
 */
export function ActivityView() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const category = parseCategory(params.get("type"));
  const now = useNow(30_000);
  const connections = useApiQuery("connections", () => api.getConnections());
  const first = useApiQuery("activity:log", () => api.getActivity({ limit: PAGE_SIZE }));

  // Older pages, valid only while the first page's newest event is unchanged.
  const anchor = first.data?.events[0]?.id ?? null;
  const [older, setOlder] = useState<{ anchor: string | null; events: ActivityEvent[]; cursor: string | null }>({ anchor: null, events: [], cursor: null });
  const [olderLoading, setOlderLoading] = useState(false);
  const [olderError, setOlderError] = useState<ApiError | null>(null);
  const olderValid = older.anchor === anchor && anchor !== null;
  const olderEvents = olderValid ? older.events : [];
  const cursor = olderValid && older.events.length ? older.cursor : (first.data?.nextCursor ?? null);

  const loadOlder = () => {
    if (!cursor || olderLoading) return;
    setOlderLoading(true);
    setOlderError(null);
    api.getActivity({ limit: PAGE_SIZE, before: cursor }).then(
      (page) => {
        setOlder((prev) => {
          const base = prev.anchor === anchor ? prev.events : [];
          const seen = new Set(base.map((x) => x.id));
          return { anchor, events: [...base, ...page.events.filter((x) => !seen.has(x.id))], cursor: page.nextCursor };
        });
      },
      (err: unknown) => setOlderError(toApiError(err)),
    ).finally(() => setOlderLoading(false));
  };

  // Retry/refresh also recovers connection status if that request failed too.
  const reloadAll = () => {
    first.reload();
    if (connections.error) connections.reload();
  };

  const setCategory = (c: ActivityCategory) => {
    router.replace(c === "all" ? pathname : `${pathname}?type=${c}`, { scroll: false });
  };

  const all = [...(first.data?.events ?? []), ...olderEvents]
    .slice()
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const shown = all.filter((e) => matchesCategory(e.type, category));
  const repo = connections.data?.github.repoFullName;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Filter by event type" className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={category === c}
              onClick={() => setCategory(c)}
              className={cn(
                "rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
                category === c ? "border-accent/50 bg-accent-muted text-fg" : "border-line-strong text-muted hover:bg-surface-hover hover:text-fg",
              )}
            >
              {CATEGORY_LABEL[c]}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          {apiMode === "mock" && <Badge tone="stale">Demo events</Badge>}
          <Button size="sm" variant="ghost" icon={<RotateCw className="size-3.5" />} onClick={reloadAll} loading={first.loading && !!first.data}>
            Refresh
          </Button>
        </div>
      </div>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-2.5 text-xs text-muted">
          <p aria-live="polite">
            {first.data ? (
              <>Showing <span className="font-medium text-fg tabular-nums">{shown.length}</span> of {all.length} loaded events{category !== "all" && <> · {CATEGORY_LABEL[category].toLowerCase()}</>}</>
            ) : "Loading events…"}
          </p>
          {repo && <p className="text-subtle">Repository <span className="font-mono">{repo}</span></p>}
        </div>

        {first.error ? (
          <div className="p-5"><ErrorState title="Could not load activity" error={first.error} onRetry={reloadAll} /></div>
        ) : !first.data ? (
          <div className="space-y-4 p-5" aria-busy="true">
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="flex gap-3"><Skeleton className="size-6 shrink-0" /><div className="flex-1 space-y-2"><Skeleton className="h-3.5 w-48" /><Skeleton className="h-3 w-full max-w-lg" /></div></div>
            ))}
          </div>
        ) : all.length === 0 ? (
          <EmptyState icon={<History className="size-6" />} title="No activity yet" description="Connections, scans, proposals, decisions and pull requests will be recorded here." />
        ) : shown.length === 0 ? (
          <EmptyState
            icon={<History className="size-6" />}
            title={category === "failures" ? "No failed events" : `No events in “${CATEGORY_LABEL[category]}”`}
            description={cursor ? "None in the loaded events. Load older events to search further back." : "There are no matching events."}
            action={<Button size="sm" onClick={() => setCategory("all")}>Show all events</Button>}
          />
        ) : (
          <div>
            {groupByDay(shown).map(([day, events]) => (
              <section key={day} aria-label={day}>
                <h2 className="sticky top-0 z-[1] border-b border-line bg-surface/95 px-5 py-1.5 text-[11px] font-medium tracking-wider text-subtle uppercase backdrop-blur">{day}</h2>
                <ol className="divide-y divide-line">
                  {events.map((e) => {
                    const st = STATUS_UI[ACTIVITY_STATUS[e.type]];
                    return (
                      <li key={e.id} className="flex gap-3 px-5 py-3" data-type={e.type}>
                        <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", st.dot)} aria-hidden="true" />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <p className="text-sm font-medium text-fg">{ACTIVITY_LABEL[e.type]}</p>
                            <Badge tone={st.tone} icon={<st.icon className="size-3" aria-hidden="true" />}>{st.label}</Badge>
                            <time dateTime={e.createdAt} title={formatDateTime(e.createdAt)} className="ml-auto shrink-0 text-xs text-subtle tabular-nums">
                              {formatRelativeTime(e.createdAt, now ?? undefined)} · {formatDateTime(e.createdAt)}
                            </time>
                          </div>
                          <p className="mt-0.5 text-sm break-words text-muted">{redactSecrets(e.message)}</p>
                          <p className="mt-0.5 text-xs text-subtle">by {e.actor}</p>
                          <EventLinks e={e} />
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </section>
            ))}
          </div>
        )}

        {first.data && (cursor || olderError) && (
          <div className="border-t border-line px-5 py-3">
            {olderError && <ErrorState title="Could not load older events" error={olderError} onRetry={loadOlder} className="mb-3" />}
            {cursor && (
              <Button size="sm" variant="secondary" onClick={loadOlder} loading={olderLoading}>Load older events</Button>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
