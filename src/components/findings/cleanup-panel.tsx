"use client";

import { useRouter } from "next/navigation";
import { ChevronRight, FileDiff, Sparkles } from "lucide-react";
import { useState } from "react";
import { api, apiMode, toApiError, type ApiError } from "@/lib/api";
import { invalidateQuery, setQueryData, useApiQuery } from "@/lib/hooks/use-api-query";
import { proposalHref } from "@/lib/utils/labels";
import type { FindingDetail } from "@/types";
import { ProposalStatusBadge } from "@/components/proposals/proposal-status-badge";
import { RiskPreviewCompact } from "@/components/intelligence/risk-preview";
import { GateChip } from "@/components/safety-gate/safety-gate";
import { gateDecision } from "@/lib/intelligence/safety-gate";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { ErrorState, Skeleton } from "@/components/ui/states";

/**
 * Cleanup entry point on a finding. Proposals are only offered for
 * potentially stale flags; generating one drafts changes for review and
 * applies nothing.
 */
export function CleanupPanel({ finding, riskHref }: { finding: FindingDetail; riskHref: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const latestId = finding.latestProposalId;
  const latest = useApiQuery(latestId ? `proposal:${latestId}` : null, () => api.getProposal(latestId as string));

  const generate = () => {
    if (pending) return;
    setPending(true);
    setError(null);
    api.generateProposal(finding.id).then(
      (proposal) => {
        setQueryData(`proposal:${proposal.id}`, proposal);
        invalidateQuery(`finding:${finding.id}`);
        invalidateQuery("activity:recent");
        // Reset before navigating: Next keeps this page mounted (hidden), so a
        // lingering pending state would show "Drafting…" on return.
        setPending(false);
        router.push(proposalHref(proposal.id));
      },
      (err: unknown) => {
        setError(toApiError(err));
        setPending(false);
      },
    );
  };

  // Person A’s backend decides with proposal_available; without it, only potentially stale findings qualify.
  const offered = finding.proposalAvailable ?? finding.status === "potentially_stale";
  if (!offered) {
    const blocker = finding.blockers?.[0];
    return (
      <Card>
        <CardHeader title="Cleanup" actions={<GateChip decision={gateDecision(finding)} />} />
        <div className="flex gap-2.5 px-5 py-4 text-sm text-muted" data-testid="cleanup-withheld">
          <FileDiff className="mt-0.5 size-4 shrink-0 text-subtle" aria-hidden="true" />
          <div className="space-y-1.5">
            <p>
              {finding.status === "inconclusive"
                ? "Cleanup proposals are not offered for inconclusive findings. Investigate the evidence manually first."
                : finding.status === "likely_active"
                  ? "Cleanup proposals are not offered for flags classified as likely active."
                  : "The backend does not offer a cleanup for this flag."}
            </p>
            {blocker && (
              <p className="text-xs">
                Backend reason: <span className="text-fg">{blocker.text}</span>
                {finding.blockers!.length > 1 && ` (+${finding.blockers!.length - 1} more, listed under “Why a cleanup is withheld”)`}
              </p>
            )}
          </div>
        </div>
      </Card>
    );
  }

  const p = latest.data;
  const canGenerateNew = !latestId || (p && (p.status === "rejected"));

  return (
    <Card className="border-accent/20">
      <CardHeader title="Cleanup proposal" actions={<GateChip decision={gateDecision(finding)} />} />
      <div className="space-y-3 px-5 py-4 text-sm">
        {latestId && !p && !latest.error && <Skeleton className="h-16 w-full" />}
        {latest.error && <ErrorState title="Could not load the latest proposal" error={latest.error} onRetry={latest.reload} />}

        {p && (
          <div className="space-y-2 rounded-md border border-line bg-surface-raised px-3 py-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <ProposalStatusBadge status={p.status} />
              <span className="text-xs text-subtle">
                Revision {p.revision} · {p.files.length} file{p.files.length === 1 ? "" : "s"}
              </span>
            </div>
            <ButtonLink href={proposalHref(p.id)} size="sm" variant={p.status === "pending_review" ? "primary" : "secondary"} className="w-full">
              {p.status === "pending_review" ? "Review proposal" : "View proposal"}
              <ChevronRight className="size-3.5" aria-hidden="true" />
            </ButtonLink>
            {p.status === "approved" && (p.includedFiles?.length ?? 0) > 0 && (
              <ButtonLink href={`${proposalHref(p.id)}/pull-request`} size="sm" variant="primary" className="w-full">
                Create pull request
              </ButtonLink>
            )}
            {p.status === "pr_created" && p.pullRequest && (
              <ButtonLink href={`${proposalHref(p.id)}/pull-request`} size="sm" variant="primary" className="w-full">
                View pull request #{p.pullRequest.number}
              </ButtonLink>
            )}
          </div>
        )}

        {canGenerateNew && (
          <>
            <RiskPreviewCompact finding={finding} href={riskHref} />
            <p className="text-muted">
              {latestId
                ? "The last proposal was rejected. You can ask for a new one."
                : "FlagJanitor can draft code changes that remove this flag. You review every change; nothing is applied automatically."}
            </p>
            <Button variant={latestId ? "secondary" : "primary"} className="w-full" icon={<Sparkles className="size-4" />} onClick={generate} loading={pending}>
              {pending ? "Drafting proposal…" : latestId ? "Generate new proposal" : "Generate cleanup proposal"}
            </Button>
            {pending && <p className="text-xs text-subtle" role="status">Asking the backend to draft a proposal. This can take a moment.</p>}
            {error && <ErrorState title="No proposal was generated" error={error} onRetry={generate} />}
          </>
        )}

        <p className="text-xs text-subtle">
          “Potentially stale” is not confirmation that the flag can be removed.
          {apiMode === "mock" && " Proposals in demo mode come from sample data."}
        </p>
      </div>
    </Card>
  );
}
