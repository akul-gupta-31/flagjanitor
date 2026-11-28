"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Bot,
  Check,
  ChevronRight,
  CircleCheck,
  CircleX,
  Clock,
  ExternalLink,
  FileX2,
  GitPullRequest,
  Info,
  MessageSquareText,
  ShieldAlert,
  TriangleAlert,
} from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { api, apiMode } from "@/lib/api";
import { toFileDiff } from "@/lib/diff/diff";
import { invalidateQuery, setQueryData, useApiQuery } from "@/lib/hooks/use-api-query";
import { useReviewSelection } from "@/lib/hooks/use-review-selection";
import { findingHref, proposalHref } from "@/lib/utils/labels";
import { formatDateTime } from "@/lib/utils/format";
import { cn } from "@/lib/utils/cn";
import type { CleanupProposal, FindingDetail } from "@/types";
import { ConfidenceMeter, RiskBadge, StatusBadge } from "@/components/findings/badges";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { ErrorState, Skeleton } from "@/components/ui/states";
import { ApproveDialog, RejectDialog, RevisionDialog } from "./decision-dialogs";
import { DiffStat, FileDiff } from "./file-diff";
import { ProposalStatusBadge } from "./proposal-status-badge";
import { safeExternalUrl } from "@/components/pull-requests/pr-details";
import { RiskPreviewCompact } from "@/components/intelligence/risk-preview";

const anchorFor = (index: number) => `file-${index + 1}`;

/** Warnings derived from the proposal and finding data; nothing is invented. */
function warningsFor(p: CleanupProposal, f: FindingDetail | undefined, missingDiffs: number, unparseable: number): ReactNode[] {
  const w: ReactNode[] = [];
  w.push("FlagJanitor's proposals can be wrong. Review every change before approving.");
  if (apiMode === "mock") w.push(<><strong className="text-stale">Demo data:</strong> this proposal comes from sample data, not a real agent run.</>);
  if (p.revision > 1 && apiMode === "mock") w.push("Demo revision: the mock backend does not regenerate code. It only removed the files you excluded and recorded your note.");
  if (f?.cleanupRisk === "high") w.push("This flag has a high cleanup risk. Check server-side and shared code paths carefully.");
  const deleted = p.files.filter((x) => x.changeType === "deleted").length;
  if (deleted) w.push(`This proposal deletes ${deleted} file${deleted === 1 ? "" : "s"}.`);
  if (f?.flagsmith.enabled === true) w.push("The flag is currently enabled in Flagsmith. Check whether the proposal keeps today's behaviour.");
  if (missingDiffs) w.push(`${missingDiffs} file${missingDiffs === 1 ? " has" : "s have"} no diff supplied by the backend.`);
  if (unparseable) w.push(`${unparseable} diff${unparseable === 1 ? "" : "s"} could not be parsed and ${unparseable === 1 ? "is" : "are"} shown as received.`);
  w.push("Approving does not change Flagsmith. The flag stays there until someone archives it manually.");
  return w;
}

function StatusBanner({ p, latestProposalId }: { p: CleanupProposal; latestProposalId: string | null | undefined }) {
  const when = formatDateTime(p.decidedAt);
  const box = (tone: string, icon: ReactNode, children: ReactNode) => (
    <div role="status" className={cn("flex items-start gap-2.5 rounded-lg border px-4 py-3 text-sm", tone)}>
      <span className="mt-0.5 shrink-0">{icon}</span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
  switch (p.status) {
    case "pending_review":
      return box("border-accent/30 bg-accent-muted/40", <Clock className="size-4 text-accent" />, <>
        <p className="font-medium text-fg">Awaiting your review</p>
        <p className="text-muted">Nothing has been changed. Review the diff, choose which files to include, then approve or reject it.</p>
      </>);
    case "approved":
      return box("border-active/30 bg-active-muted/50", <CircleCheck className="size-4 text-active" />, <>
        <p className="font-medium text-fg">Approved {when !== "—" && <span className="font-normal text-muted">on {when}</span>}</p>
        <p className="text-muted">
          {p.includedFiles?.length ?? 0} of {p.files.length} files approved. <strong className="text-fg">No pull request has been created</strong> and no repository file has changed. Opening a pull request is a separate, explicit step.
        </p>
        {(p.includedFiles?.length ?? 0) > 0 && (
          <ButtonLink href={`${proposalHref(p.id)}/pull-request`} variant="primary" size="sm" className="mt-2" icon={<GitPullRequest className="size-3.5" />}>
            Create pull request
          </ButtonLink>
        )}
        <ButtonLink href={`${proposalHref(p.id)}/report`} variant="ghost" size="sm" className="mt-2 ml-1">Impact report</ButtonLink>
      </>);
    case "rejected":
      return box("border-danger/30 bg-danger-muted/50", <CircleX className="size-4 text-danger" />, <>
        <p className="font-medium text-fg">Rejected {when !== "—" && <span className="font-normal text-muted">on {when}</span>}</p>
        <p className="text-muted">{p.decisionReason ? <>Reason: “{p.decisionReason}”</> : "No reason was given."} Nothing was changed.</p>
      </>);
    case "revision_requested":
      return box("border-stale/30 bg-stale-muted/50", <MessageSquareText className="size-4 text-stale" />, <>
        <p className="font-medium text-fg">Revision requested {when !== "—" && <span className="font-normal text-muted">on {when}</span>}</p>
        <p className="text-muted">{p.decisionReason && <>Your note: “{p.decisionReason}”. </>}This revision is now read-only.</p>
        {latestProposalId && latestProposalId !== p.id && (
          <Link href={proposalHref(latestProposalId)} className="mt-1 inline-flex items-center gap-1 text-sm font-medium text-accent hover:text-fg">
            Open the latest revision <ChevronRight className="size-3.5" aria-hidden="true" />
          </Link>
        )}
      </>);
    case "pr_created":
      return box("border-active/30 bg-active-muted/50", <GitPullRequest className="size-4 text-active" />, <>
        <p className="font-medium text-fg">Pull request created{apiMode === "mock" && <span className="font-normal text-stale"> (demo, not on GitHub)</span>}</p>
        {p.pullRequest && (
          <p className="text-muted">
            #{p.pullRequest.number}{p.pullRequest.title && <> “{p.pullRequest.title}”</>} from <span className="font-mono">{p.pullRequest.branch}</span>
            {p.pullRequest.baseBranch && <> into <span className="font-mono">{p.pullRequest.baseBranch}</span></>} · {p.pullRequest.status}. Not merged by FlagJanitor.
          </p>
        )}
        <div className="mt-2 flex flex-wrap gap-2">
          <ButtonLink href={`${proposalHref(p.id)}/pull-request`} variant="secondary" size="sm" icon={<GitPullRequest className="size-3.5" />}>
            View pull request
          </ButtonLink>
          <ButtonLink href={`${proposalHref(p.id)}/report`} variant="secondary" size="sm">Impact report</ButtonLink>
          {safeExternalUrl(p.pullRequest?.url) && (
            <a href={safeExternalUrl(p.pullRequest?.url)!} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium text-accent hover:bg-surface-hover hover:text-fg">
              {apiMode === "mock" ? "Open demo link" : "Open on GitHub"} <ExternalLink className="size-3.5" aria-hidden="true" />
            </a>
          )}
        </div>
      </>);
  }
}

/** What an approval is bound to (Person A's backend): exact bytes, base and evidence. */
function ProvenanceCard({ provenance: v }: { provenance: NonNullable<CleanupProposal["provenance"]> }) {
  const short = (s: string) => (s.length > 16 ? `${s.slice(0, 12)}…` : s);
  return (
    <Card data-testid="provenance">
      <CardHeader title="What your approval covers" description="Bound to these exact bytes and evidence" />
      <dl className="space-y-2 px-5 py-4 text-sm">
        <div><dt className="text-xs text-muted">Data source</dt><dd>{v.dataSource === "fixture" ? <Badge tone="stale">Backend fixture (offline sample)</Badge> : <Badge tone="active">Live repository</Badge>}</dd></div>
        <div><dt className="text-xs text-muted">Base revision</dt><dd className="font-mono text-[13px] text-fg" title={v.baseRevision}>{short(v.baseRevision)}</dd></div>
        <div><dt className="text-xs text-muted">Keeps branch</dt><dd className="text-fg">{v.keepEnabled === null ? "Not stated" : v.keepEnabled ? "ON" : "OFF"}</dd></div>
        <div><dt className="text-xs text-muted">Backend proposal</dt><dd className="font-mono text-[13px] text-fg" title={v.backendProposalId}>{short(v.backendProposalId)}</dd></div>
        <div><dt className="text-xs text-muted">Evidence digest</dt><dd className="font-mono text-[13px] text-fg" title={v.evidenceDigest}>{short(v.evidenceDigest)}</dd></div>
        <div><dt className="text-xs text-muted">Last rechecked by the backend</dt><dd className="text-fg">{v.validatedAt ? formatDateTime(v.validatedAt) : "Not yet (happens right before a pull request)"}</dd></div>
      </dl>
      <p className="border-t border-line px-5 py-2.5 text-xs text-subtle">If the code or Flagsmith configuration changes, the backend refuses the proposal and a fresh scan is needed.</p>
    </Card>
  );
}

export function ProposalView({ proposalId }: { proposalId: string }) {
  const router = useRouter();
  const proposalQ = useApiQuery(`proposal:${proposalId}`, () => api.getProposal(proposalId));
  const p = proposalQ.data;
  const findingQ = useApiQuery(p ? `finding:${p.findingId}` : null, () => api.getFinding(p!.findingId));
  const f = findingQ.data;
  const selection = useReviewSelection(proposalId);
  const [dialog, setDialog] = useState<"approve" | "reject" | "revise" | null>(null);
  const connQ = useApiQuery("connections", () => api.getConnections());
  // Person A's backend cannot produce revisions; hide the action rather than let it fail.
  const revisionsSupported = connQ.data?.capabilities?.proposalRevisions ?? true;

  const diffs = useMemo(() => (p ? p.files.map((file) => toFileDiff(file)) : []), [p]);

  const breadcrumb = (
    <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1">
      <Link href="/findings" className="hover:text-fg">Findings</Link>
      <ChevronRight className="size-3" aria-hidden="true" />
      {p ? (
        <Link href={findingHref(p.findingId)} className="font-mono hover:text-fg">{p.flagKey}</Link>
      ) : (
        <span>Finding</span>
      )}
      <ChevronRight className="size-3" aria-hidden="true" />
      <span>Cleanup proposal</span>
    </nav>
  );

  if (proposalQ.error) {
    return (
      <>
        <PageHeader eyebrow={breadcrumb} title="Cleanup proposal" />
        <ErrorState
          title={proposalQ.error.status === 404 ? "Proposal not found" : "Could not load this proposal"}
          error={proposalQ.error}
          onRetry={proposalQ.error.status === 404 ? undefined : proposalQ.reload}
        />
      </>
    );
  }

  if (!p) {
    return (
      <div className="space-y-4" aria-busy="true">
        <Skeleton className="h-4 w-56" />
        <Skeleton className="h-8 w-80 max-w-full" />
        <Skeleton className="h-16 w-full" />
        <div className="grid gap-5 xl:grid-cols-3">
          <Skeleton className="h-96 xl:col-span-2" />
          <Skeleton className="h-64" />
        </div>
      </div>
    );
  }

  const editable = p.status === "pending_review";
  // Decided proposals show what was actually approved; pending ones show the live selection.
  const isIncluded = (path: string) =>
    editable ? selection.isIncluded(path) : p.includedFiles ? p.includedFiles.includes(path) : p.status !== "approved";
  const included = p.files.filter((x) => isIncluded(x.path)).map((x) => x.path);
  const excluded = p.files.filter((x) => !isIncluded(x.path)).map((x) => x.path);
  const totals = diffs.reduce(
    (acc, d, i) => (d.kind === "ok" && isIncluded(p.files[i].path) ? { a: acc.a + d.additions, d: acc.d + d.deletions } : acc),
    { a: 0, d: 0 },
  );
  const missingDiffs = diffs.filter((d) => d.kind === "missing").length;
  const unparseable = diffs.filter((d) => d.kind === "unparseable").length;

  const afterDecision = (updated: CleanupProposal) => {
    setQueryData(`proposal:${updated.id}`, updated);
    invalidateQuery(`finding:${updated.findingId}`);
    invalidateQuery("activity:recent");
  };

  return (
    <>
      <PageHeader
        eyebrow={breadcrumb}
        title={
          <span className="flex flex-wrap items-baseline gap-x-3">
            Cleanup proposal <span className="font-mono text-xl text-muted">{p.flagKey}</span>
          </span>
        }
        description={
          <span className="flex flex-wrap items-center gap-2">
            <ProposalStatusBadge status={p.status} />
            <Badge tone="neutral">Revision {p.revision}</Badge>
            {apiMode === "mock" && <Badge tone="stale">Demo proposal</Badge>}
            <span className="text-xs text-subtle">Created {formatDateTime(p.createdAt)}</span>
          </span>
        }
        actions={
          <ButtonLink href={findingHref(p.findingId)} variant="ghost" size="sm" icon={<ArrowLeft className="size-3.5" />}>
            Back to finding
          </ButtonLink>
        }
      />

      <div className="space-y-5">
        <StatusBanner p={p} latestProposalId={f?.latestProposalId} />

        <Card>
          <dl className="grid grid-cols-2 divide-line sm:grid-cols-3 xl:grid-cols-6 xl:divide-x">
            <Fact label="Classification">{f ? <StatusBadge status={f.status} /> : <Skeleton className="h-5 w-24" />}</Fact>
            <Fact label="Confidence">{f ? <ConfidenceMeter confidence={f.confidence} /> : <Skeleton className="h-5 w-16" />}</Fact>
            <Fact label="Cleanup risk">{f ? <RiskBadge risk={f.cleanupRisk} /> : <Skeleton className="h-5 w-16" />}</Fact>
            <Fact label="Files affected"><span className="tabular-nums">{p.files.length}</span></Fact>
            <Fact label={editable ? "Files included" : "Files approved"}>
              <span className="tabular-nums" data-testid="included-count">{included.length} of {p.files.length}</span>
            </Fact>
            <Fact label="Changes (included)"><DiffStat additions={totals.a} deletions={totals.d} /></Fact>
          </dl>
        </Card>
        {findingQ.error && (
          <ErrorState title="Could not load the related finding" error={findingQ.error} onRetry={findingQ.reload} />
        )}

        <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
          <div className="min-w-0 space-y-5 xl:col-span-2">
            <Card>
              <CardHeader
                title="Proposal summary"
                actions={
                  p.provenance ? (
                    p.provenance.explanationMode === "llm_grounded" ? (
                      <Badge tone="accent" icon={<Bot className="size-3" aria-hidden="true" />}>Model-selected citations · grounded</Badge>
                    ) : (
                      <Badge tone="neutral">Deterministic · no model used</Badge>
                    )
                  ) : apiMode === "mock" ? (
                    <Badge tone="stale">Demo summary (sample text)</Badge>
                  ) : (
                    <Badge tone="accent" icon={<Bot className="size-3" aria-hidden="true" />}>Backend summary · may be AI-written</Badge>
                  )
                }
              />
              <div className="space-y-3 px-5 py-4 text-sm">
                <p className="leading-relaxed text-fg">{p.summary || <span className="text-subtle">No summary was provided.</span>}</p>
                <div className="rounded-md border border-line bg-surface-raised px-3 py-2.5">
                  <p className="text-[11px] font-medium tracking-wider text-subtle uppercase">Why this flag was flagged</p>
                  <p className="mt-1 text-muted">
                    {f ? f.rationale || "Unavailable" : findingQ.error ? "Unavailable" : "Loading…"}
                  </p>
                  <Link href={findingHref(p.findingId)} className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-accent hover:text-fg">
                    View full evidence <ChevronRight className="size-3" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </Card>

            <Card>
              <CardHeader
                title={`Files changed (${p.files.length})`}
                description={editable ? "Choose which file changes to include before approving" : "Files in this proposal"}
                actions={
                  editable && (
                    <div className="flex gap-1">
                      <Button size="sm" variant="ghost" onClick={() => selection.setAll(p.files.map((x) => x.path), true)} disabled={excluded.length === 0}>
                        Include all
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => selection.setAll(p.files.map((x) => x.path), false)} disabled={included.length === 0}>
                        Exclude all
                      </Button>
                    </div>
                  )
                }
              />
              {p.files.length === 0 ? (
                <p className="px-5 py-4 text-sm text-muted">This proposal contains no file changes.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {p.files.map((file, i) => {
                    const d = diffs[i];
                    const inc = isIncluded(file.path);
                    return (
                      <li key={file.path} className="flex items-center gap-3 px-5 py-2.5">
                        {editable ? (
                          <input
                            type="checkbox"
                            aria-label={`Include ${file.path}`}
                            checked={inc}
                            onChange={(e) => selection.setIncluded(file.path, e.target.checked)}
                            className="size-4 shrink-0 accent-accent-strong"
                          />
                        ) : inc ? (
                          <Check className="size-4 shrink-0 text-active" aria-label="Included" />
                        ) : (
                          <span className="size-4 shrink-0" aria-label="Excluded" />
                        )}
                        <a href={`#${anchorFor(i)}`} className={cn("min-w-0 flex-1 truncate font-mono text-[13px] hover:text-accent", inc ? "text-fg" : "text-subtle line-through")} title={file.path}>
                          {file.path}
                        </a>
                        {file.changeType === "deleted" && <FileX2 className="size-3.5 shrink-0 text-diff-del-fg" aria-label="File deleted" />}
                        {d.kind === "ok" ? <DiffStat additions={d.additions} deletions={d.deletions} /> : <span className="text-xs text-subtle">{d.kind === "missing" ? "No diff" : "Unparsed"}</span>}
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>

            {p.files.map((file, i) => (
              <FileDiff
                key={file.path}
                change={file}
                diff={diffs[i]}
                anchorId={anchorFor(i)}
                included={isIncluded(file.path)}
                onIncludedChange={editable ? (v) => selection.setIncluded(file.path, v) : undefined}
              />
            ))}
          </div>

          <div className="min-w-0 space-y-5 xl:sticky xl:top-4 xl:self-start">
            {editable && (
              <Card className="border-accent/30">
                <CardHeader title="Your decision" />
                <div className="space-y-3 px-5 py-4">
                  <p className="text-sm text-muted">
                    <strong className="text-fg tabular-nums">{included.length}</strong> of {p.files.length} files included
                  </p>
                  <Button variant="primary" className="w-full" icon={<Check className="size-4" />} onClick={() => setDialog("approve")} disabled={included.length === 0}>
                    Approve proposal
                  </Button>
                  {included.length === 0 && (
                    <p className="text-xs text-stale" role="alert">Include at least one file to approve.</p>
                  )}
                  {revisionsSupported ? (
                    <Button className="w-full" icon={<MessageSquareText className="size-4" />} onClick={() => setDialog("revise")}>
                      Request revision
                    </Button>
                  ) : (
                    <p className="text-xs text-subtle" data-testid="revisions-unsupported">The connected backend cannot produce revisions. Reject this proposal and rescan, or make the change by hand.</p>
                  )}
                  <Button variant="danger" className="w-full" icon={<CircleX className="size-4" />} onClick={() => setDialog("reject")}>
                    Reject proposal
                  </Button>
                  <p className="border-t border-line pt-3 text-xs text-subtle">
                    Approval records your decision only. It does not modify the repository, change Flagsmith or open a pull request.
                  </p>
                </div>
              </Card>
            )}

            {/* Same assessment as the finding's Risk preview tab, so both pages agree. */}
            {f && <RiskPreviewCompact finding={f} href={`${findingHref(p.findingId)}?tab=risk`} replace={false} />}
            {p.provenance && <ProvenanceCard provenance={p.provenance} />}

            <Card>
              <CardHeader title="Warnings" />
              <ul className="space-y-2.5 px-5 py-4 text-sm text-muted">
                {warningsFor(p, f, missingDiffs, unparseable).map((w, i) => (
                  <li key={i} className="flex gap-2">
                    <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-stale" aria-hidden="true" />
                    <span>{w}</span>
                  </li>
                ))}
              </ul>
            </Card>

            <Card>
              <CardHeader title="Scanner limitations" />
              {!f ? (
                <p className="px-5 py-4 text-sm text-subtle">{findingQ.error ? "Unavailable" : "Loading…"}</p>
              ) : f.limitations.length === 0 ? (
                <p className="px-5 py-4 text-sm text-muted">The backend reported no limitations. That does not mean the analysis is complete.</p>
              ) : (
                <ul className="space-y-2.5 px-5 py-4 text-sm text-muted">
                  {f.limitations.map((l) => (
                    <li key={l} className="flex gap-2">
                      <ShieldAlert className="mt-0.5 size-3.5 shrink-0 text-stale" aria-hidden="true" />
                      <span>{l}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <p className="flex items-start gap-1.5 px-1 text-xs text-subtle">
              <Info className="mt-px size-3.5 shrink-0" aria-hidden="true" />
              Proposed code is displayed for review only. It is never executed or applied by this app.
            </p>
          </div>
        </div>
      </div>

      {editable && (
        <>
          <ApproveDialog
            open={dialog === "approve"}
            onClose={() => setDialog(null)}
            proposal={p}
            included={included}
            excluded={excluded}
            onApproved={(updated) => {
              setDialog(null);
              afterDecision(updated);
            }}
          />
          <RejectDialog
            open={dialog === "reject"}
            onClose={() => setDialog(null)}
            proposal={p}
            onRejected={(updated) => {
              setDialog(null);
              afterDecision(updated);
              router.push(findingHref(updated.findingId));
            }}
          />
          <RevisionDialog
            open={dialog === "revise"}
            onClose={() => setDialog(null)}
            proposal={p}
            excluded={excluded}
            includedCount={included.length}
            onRevised={(revised) => {
              setDialog(null);
              setQueryData(`proposal:${revised.id}`, revised);
              invalidateQuery(`proposal:${p.id}`);
              invalidateQuery(`finding:${p.findingId}`);
              invalidateQuery("activity:recent");
              router.push(proposalHref(revised.id));
            }}
          />
        </>
      )}
    </>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="px-5 py-3.5">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-1.5 text-sm text-fg">{children}</dd>
    </div>
  );
}
