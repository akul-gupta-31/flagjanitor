"use client";

import Link from "next/link";
import { ExternalLink, GitPullRequest } from "lucide-react";
import { api, apiMode } from "@/lib/api";
import { useApiQuery } from "@/lib/hooks/use-api-query";
import { useNow } from "@/lib/hooks/use-now";
import { formatDateTime, formatRelativeTime } from "@/lib/utils/format";
import { proposalHref } from "@/lib/utils/labels";
import { redactSecrets } from "@/lib/utils/redact";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";
import { safeExternalUrl } from "./pr-details";

/**
 * Pull requests created through FlagJanitor, taken from `pr_created` events in
 * the activity log. There is no list endpoint yet (API_CONTRACT.md question
 * 19), so this shows exactly what the log recorded and nothing more.
 */
export function PrListView() {
  const { data, error, reload } = useApiQuery("activity:pull-requests", () => api.getActivity({ limit: 200 }));
  const now = useNow(30_000);
  const prs = data?.events.filter((e) => e.type === "pr_created") ?? [];

  return (
    <Card>
      <CardHeader
        title="Created pull requests"
        description={apiMode === "mock" ? "Simulated in demo mode: nothing was sent to GitHub, and the links point to a reserved example domain." : "From the activity log, recorded only after GitHub confirmed each pull request. Open one on GitHub to see its current status."}
        actions={apiMode === "mock" ? <Badge tone="stale">Demo PRs, not on GitHub</Badge> : undefined}
      />
      {error ? (
        <div className="p-5"><ErrorState title="Could not load pull requests" error={error} onRetry={reload} /></div>
      ) : !data ? (
        <div className="space-y-3 p-5" aria-busy="true">{[0, 1].map((i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
      ) : prs.length === 0 ? (
        <EmptyState
          icon={<GitPullRequest className="size-6" />}
          title="No pull requests yet"
          description="Pull requests are only created from proposals you have reviewed and approved. Open a potentially stale finding, generate a proposal, approve it, then create a pull request from it."
          action={<ButtonLink href="/findings?status=potentially_stale" size="sm" variant="secondary">Go to potentially stale findings</ButtonLink>}
        />
      ) : (
        <ul className="divide-y divide-line">
          {prs.map((e) => {
            const url = safeExternalUrl(e.meta?.pullRequestUrl);
            return (
              <li key={e.id} className="flex flex-wrap items-start gap-3 px-5 py-3">
                <GitPullRequest className="mt-0.5 size-4 shrink-0 text-active" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-fg">{redactSecrets(e.message)}</p>
                  <p className="mt-0.5 text-xs text-subtle">
                    {e.meta?.flagKey && <span className="font-mono">{e.meta.flagKey}</span>}
                    {e.meta?.flagKey && " · "}by {e.actor} ·{" "}
                    <time dateTime={e.createdAt} title={formatDateTime(e.createdAt)}>{formatRelativeTime(e.createdAt, now ?? undefined)}</time>
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-3 text-xs font-medium">
                  {e.meta?.proposalId && (
                    <Link href={`${proposalHref(e.meta.proposalId)}/pull-request`} className="text-accent hover:text-fg">Details</Link>
                  )}
                  {url && (
                    <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-accent hover:text-fg">
                      {apiMode === "mock" ? "Demo link" : "GitHub"} <ExternalLink className="size-3" aria-hidden="true" />
                    </a>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
