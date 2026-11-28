"use client";

import Link from "next/link";
import { ArrowLeft, ChevronRight, GitBranch, GitPullRequest, Lock, RotateCw, ShieldCheck, TriangleAlert } from "lucide-react";
import { useCallback, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { api, apiMode, toApiError, type ApiError } from "@/lib/api";
import { toFileDiff } from "@/lib/diff/diff";
import { describePrError } from "@/lib/github/pr-errors";
import { invalidateQuery, setQueryData, useApiQuery } from "@/lib/hooks/use-api-query";
import { findingHref, proposalHref } from "@/lib/utils/labels";
import { formatDateTime } from "@/lib/utils/format";
import type { CleanupProposal, ConnectionStatus } from "@/types";
import { PageHeader } from "@/components/layout/page-header";
import { DiffStat, FileDiff } from "@/components/proposals/file-diff";
import { ProposalStatusBadge } from "@/components/proposals/proposal-status-badge";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";
import { PrDetails } from "./pr-details";

const TITLE_MAX = 256;
const BODY_MAX = 65_536;
const DRAFT_KEY = (id: string) => `flagjanitor.prDraft.${id}`;

/** Title/description edits survive navigation within the session. Never secret. */
function loadDraft(id: string, fallback: { title: string; body: string }) {
  try {
    const raw = window.sessionStorage.getItem(DRAFT_KEY(id));
    const d: unknown = raw ? JSON.parse(raw) : null;
    if (d && typeof d === "object" && typeof (d as { title: unknown }).title === "string" && typeof (d as { body: unknown }).body === "string") {
      return d as { title: string; body: string };
    }
  } catch {
    // ignore
  }
  return fallback;
}

export function PrCreateView({ proposalId }: { proposalId: string }) {
  const proposalQ = useApiQuery(`proposal:${proposalId}`, () => api.getProposal(proposalId));
  const connections = useApiQuery("connections", () => api.getConnections());
  const p = proposalQ.data;
  const [existingNotice, setExistingNotice] = useState(false);

  const breadcrumb = (
    <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1">
      <Link href="/findings" className="hover:text-fg">Findings</Link>
      <ChevronRight className="size-3" aria-hidden="true" />
      {p ? <Link href={findingHref(p.findingId)} className="font-mono hover:text-fg">{p.flagKey}</Link> : <span>Finding</span>}
      <ChevronRight className="size-3" aria-hidden="true" />
      <Link href={proposalHref(proposalId)} className="hover:text-fg">Proposal</Link>
      <ChevronRight className="size-3" aria-hidden="true" />
      <span>Pull request</span>
    </nav>
  );
  const back = (
    <ButtonLink href={proposalHref(proposalId)} variant="ghost" size="sm" icon={<ArrowLeft className="size-3.5" />}>
      Back to proposal
    </ButtonLink>
  );

  if (proposalQ.error) {
    return (
      <>
        <PageHeader eyebrow={breadcrumb} title="Create pull request" actions={back} />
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
        <Skeleton className="h-4 w-64" />
        <Skeleton className="h-8 w-80 max-w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  // ---- Already created: show it (never offer a second creation)
  if (p.status === "pr_created" && p.pullRequest) {
    return (
      <>
        <PageHeader eyebrow={breadcrumb} title="Pull request" description={<span className="font-mono">{p.flagKey}</span>} actions={back} />
        {existingNotice && (
          <p role="status" className="mb-4 rounded-lg border border-stale/30 bg-stale-muted/50 px-4 py-3 text-sm text-fg">
            A pull request already existed for this proposal, so no new one was created. Showing the existing pull request.
          </p>
        )}
        <Card className="border-active/30">
          <CardHeader
            title="Pull request created"
            description={`From proposal ${p.id} (revision ${p.revision})`}
            actions={<ButtonLink href={`${proposalHref(p.id)}/report`} size="sm" variant="secondary">View impact report</ButtonLink>}
          />
          <div className="px-5 py-4">
            <PrDetails pr={p.pullRequest} proposal={p} />
          </div>
        </Card>
      </>
    );
  }

  // ---- Not eligible
  const included = (p.includedFiles ?? []).filter((path) => p.files.some((f) => f.path === path));
  if (p.status !== "approved" || included.length === 0) {
    const reason =
      p.status === "pending_review"
        ? "This proposal has not been approved yet. Review and approve it first."
        : p.status === "rejected"
          ? "This proposal was rejected. Rejected proposals cannot become pull requests."
          : p.status === "revision_requested"
            ? "A revision was requested for this proposal. Review the latest revision instead."
            : "The approval contains no files, so there is nothing to put in a pull request.";
    return (
      <>
        <PageHeader eyebrow={breadcrumb} title="Create pull request" actions={back} />
        <Card>
          <EmptyState
            icon={<Lock className="size-6" />}
            title="A pull request can't be created from this proposal"
            description={
              <span className="flex flex-col items-center gap-2">
                <ProposalStatusBadge status={p.status} />
                {reason}
              </span>
            }
            action={<ButtonLink href={proposalHref(p.id)} size="sm">Go to the proposal</ButtonLink>}
          />
        </Card>
      </>
    );
  }

  return (
    <PrForm
      key={p.id}
      proposal={p}
      included={included}
      repoFullName={connections.data?.github.repoFullName ?? null}
      defaultBranch={connections.data?.github.defaultBranch ?? null}
      connectionsLoading={!connections.data && !connections.error}
      prCapability={connections.data?.capabilities?.pullRequests ?? "available"}
      breadcrumb={breadcrumb}
      back={back}
      onExisting={() => setExistingNotice(true)}
    />
  );
}

function PrForm({
  proposal: p,
  included,
  repoFullName,
  defaultBranch,
  connectionsLoading,
  prCapability,
  breadcrumb,
  back,
  onExisting,
}: {
  proposal: CleanupProposal;
  included: string[];
  repoFullName: string | null;
  defaultBranch: string | null;
  connectionsLoading: boolean;
  prCapability: NonNullable<ConnectionStatus["capabilities"]>["pullRequests"];
  breadcrumb: ReactNode;
  back: ReactNode;
  onExisting: () => void;
}) {
  const [draft, setDraft] = useState(() => loadDraft(p.id, { title: p.suggestedPrTitle, body: p.suggestedPrBody }));
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const inFlight = useRef(false);
  const titleId = useId();
  const bodyId = useId();

  const update = (patch: Partial<typeof draft>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    try {
      window.sessionStorage.setItem(DRAFT_KEY(p.id), JSON.stringify(next));
    } catch {
      // keep in memory
    }
  };

  const excluded = p.files.filter((f) => !included.includes(f.path)).map((f) => f.path);
  const includedChanges = useMemo(() => p.files.filter((f) => included.includes(f.path)), [p.files, included]);
  const diffs = useMemo(() => includedChanges.map((f) => toFileDiff(f)), [includedChanges]);
  const totals = diffs.reduce((a, d) => (d.kind === "ok" ? { a: a.a + d.additions, d: a.d + d.deletions } : a), { a: 0, d: 0 });
  const allParsed = diffs.every((d) => d.kind === "ok");

  const title = draft.title.trim();
  const titleError = !title ? "A title is required." : title.length > TITLE_MAX ? `Keep the title to ${TITLE_MAX} characters or fewer.` : null;
  const bodyError = draft.body.length > BODY_MAX ? "The description is too long." : null;
  const canSubmit = !titleError && !bodyError;
  // Why a PR cannot be opened in this configuration (the server refuses the same cases).
  const unavailable =
    prCapability === "fixture"
      ? "This proposal comes from Person A’s offline fixture, which is not a GitHub commit. You can prepare the pull request text here, but it cannot be opened. Scan a live repository to open real pull requests."
      : prCapability === "no_github"
        ? "The scanned repository is a local checkout without a GitHub repository, so a pull request cannot be opened."
        : prCapability === "unconfigured"
          ? "GitHub write access is not configured on the dashboard server (GITHUB_WRITE_TOKEN), so a pull request cannot be opened yet."
          : null;

  const submit = useCallback(() => {
    // Guard against double clicks and repeated submissions.
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError(null);
    api.createPullRequest(p.id, { title, body: draft.body }).then(
      (pr) => {
        setQueryData(`proposal:${p.id}`, { ...p, status: "pr_created", pullRequest: pr });
        invalidateQuery(`finding:${p.findingId}`);
        invalidateQuery("activity:recent");
        try {
          window.sessionStorage.removeItem(DRAFT_KEY(p.id));
        } catch {
          // ignore
        }
        setConfirmOpen(false);
      },
      (err: unknown) => {
        const apiError = toApiError(err);
        if (describePrError(apiError).checkExisting) {
          // Possibly created already (duplicate or timeout): reload instead of retrying blindly.
          invalidateQuery(`proposal:${p.id}`);
          if (apiError.code === "already_exists") {
            onExisting();
            setConfirmOpen(false);
          }
        }
        setError(apiError);
      },
    ).finally(() => {
      inFlight.current = false;
      setPending(false);
    });
  }, [p, title, draft.body, onExisting]);

  const info = error ? describePrError(error) : null;

  return (
    <>
      <PageHeader
        eyebrow={breadcrumb}
        title={<span className="flex flex-wrap items-baseline gap-x-3">Create pull request <span className="font-mono text-xl text-muted">{p.flagKey}</span></span>}
        description="Review the approved changes, edit the title and description, then confirm. Nothing is merged."
        actions={back}
      />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <div className="min-w-0 space-y-5 xl:col-span-2">
          <Card>
            <CardHeader title="Pull request details" />
            <div className="space-y-4 px-5 py-4">
              <div>
                <label htmlFor={titleId} className="mb-1 flex justify-between text-xs font-medium text-muted">
                  <span>Title</span>
                  <span className={title.length > TITLE_MAX ? "text-danger" : "text-subtle"}>{title.length}/{TITLE_MAX}</span>
                </label>
                <input
                  id={titleId}
                  value={draft.title}
                  onChange={(e) => update({ title: e.target.value })}
                  aria-invalid={titleError ? true : undefined}
                  className="h-10 w-full rounded-md border border-line-strong bg-canvas px-3 text-sm text-fg focus-visible:border-accent"
                />
                {titleError && <p className="mt-1 text-xs text-danger">{titleError}</p>}
              </div>
              <div>
                <label htmlFor={bodyId} className="mb-1 flex justify-between text-xs font-medium text-muted">
                  <span>Description (Markdown)</span>
                  <button type="button" className="text-accent hover:text-fg" onClick={() => update({ title: p.suggestedPrTitle, body: p.suggestedPrBody })}>
                    Reset to suggested text
                  </button>
                </label>
                <textarea
                  id={bodyId}
                  value={draft.body}
                  onChange={(e) => update({ body: e.target.value })}
                  rows={12}
                  className="w-full rounded-md border border-line-strong bg-canvas px-3 py-2 font-mono text-[13px] leading-relaxed text-fg focus-visible:border-accent"
                />
                {bodyError && <p className="mt-1 text-xs text-danger">{bodyError}</p>}
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader
              title={`Approved files (${included.length})`}
              description="Exactly these files go into the pull request. To change them, return to the proposal and approve again."
              actions={<DiffStat additions={totals.a} deletions={totals.d} />}
            />
            <ul className="divide-y divide-line">
              {includedChanges.map((f, i) => {
                const d = diffs[i];
                return (
                  <li key={f.path} className="flex items-center gap-3 px-5 py-2.5">
                    <Lock className="size-3.5 shrink-0 text-subtle" aria-label="Locked by approval" />
                    <span className="min-w-0 flex-1 truncate font-mono text-[13px] text-fg" title={f.path}>{f.path}</span>
                    {f.changeType === "deleted" && <Badge tone="danger">Deleted</Badge>}
                    {d.kind === "ok" ? <DiffStat additions={d.additions} deletions={d.deletions} /> : <span className="text-xs text-subtle">No diff</span>}
                  </li>
                );
              })}
            </ul>
            {!allParsed && <p className="border-t border-line px-5 py-2 text-xs text-stale">Some files have no readable diff. Line totals cover the readable files only.</p>}
          </Card>

          {includedChanges.map((f, i) => (
            <FileDiff key={f.path} change={f} diff={diffs[i]} anchorId={`pr-file-${i + 1}`} included />
          ))}

          {excluded.length > 0 && (
            <Card>
              <CardHeader title={`Excluded files (${excluded.length})`} description="Left out at approval. They will not be part of this pull request." />
              <ul className="space-y-1 px-5 py-3">
                {excluded.map((path) => (
                  <li key={path} className="truncate font-mono text-[13px] text-subtle line-through" title={path}>{path}</li>
                ))}
              </ul>
            </Card>
          )}
        </div>

        <div className="min-w-0 space-y-5 xl:sticky xl:top-4 xl:self-start">
          <Card className="border-accent/30">
            <CardHeader title="Destination" />
            <dl className="space-y-3 px-5 py-4 text-sm">
              <div>
                <dt className="text-xs text-muted">Repository</dt>
                <dd className="mt-0.5 font-mono text-fg">
                  {repoFullName ?? (connectionsLoading ? <Skeleton className="h-4 w-40" /> : <span className="font-sans text-danger">Unknown: no GitHub connection</span>)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Base branch (target)</dt>
                <dd className="mt-0.5 flex items-center gap-1.5 font-mono text-fg">
                  <GitBranch className="size-3.5 text-subtle" aria-hidden="true" />
                  {defaultBranch ?? <span className="font-sans text-subtle">Repository default</span>}
                  <Badge tone="neutral">Default branch</Badge>
                </dd>
                <dd className="mt-1 text-xs text-subtle">Choosing another base branch needs backend support (not in the API contract yet).</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Source branch</dt>
                <dd className="mt-0.5 text-subtle">Created by FlagJanitor when the pull request is opened (never the default branch)</dd>
              </div>
              <div className="border-t border-line pt-3">
                <dt className="text-xs text-muted">Proposal</dt>
                <dd className="mt-0.5 flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[13px] break-all text-fg">{p.id}</span>
                  <ProposalStatusBadge status={p.status} />
                  {apiMode === "mock" && <Badge tone="stale">Demo</Badge>}
                </dd>
                <dd className="mt-1 text-xs text-subtle">Revision {p.revision} · approved {formatDateTime(p.decidedAt)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Feature flag</dt>
                <dd className="mt-0.5 font-mono text-fg">{p.flagKey}</dd>
              </div>
            </dl>
            <div className="space-y-2 border-t border-line px-5 py-4">
              <Button variant="primary" className="w-full" icon={<GitPullRequest className="size-4" />} onClick={() => { setError(null); setConfirmOpen(true); }} disabled={!canSubmit || !repoFullName || unavailable !== null}>
                Create pull request
              </Button>
              {unavailable && <p className="text-xs text-stale" role="note" data-testid="pr-unavailable">{unavailable}</p>}
              {!repoFullName && !connectionsLoading && <p className="text-xs text-danger">A GitHub repository connection is required.</p>}
              <p className="flex items-start gap-1.5 text-xs text-subtle">
                <ShieldCheck className="mt-px size-3.5 shrink-0" aria-hidden="true" />
                FlagJanitor opens the pull request with your approved files only. It is never merged automatically.
              </p>
            </div>
          </Card>
          {error && !confirmOpen && info && (
            <ErrorState title={info.title} error={new Error(`${info.message} ${info.hint}`)} onRetry={info.retryable ? () => setConfirmOpen(true) : undefined} />
          )}
        </div>
      </div>

      <Dialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        busy={pending}
        title="Create this pull request?"
        description="Please confirm the details. The pull request will be opened, not merged."
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmOpen(false)} disabled={pending}>Cancel</Button>
            <Button
              variant="primary"
              onClick={submit}
              loading={pending}
              disabled={!canSubmit || (info !== null && !info.retryable)}
              icon={info?.retryable ? <RotateCw className="size-4" /> : undefined}
            >
              {pending ? "Creating…" : info?.retryable ? "Try again" : "Create pull request"}
            </Button>
          </>
        }
      >
        <dl className="space-y-2.5">
          <div><dt className="text-xs text-muted">Repository</dt><dd className="font-mono text-fg">{repoFullName}</dd></div>
          <div><dt className="text-xs text-muted">Base branch</dt><dd className="font-mono text-fg">{defaultBranch ?? "Repository default branch"}</dd></div>
          <div><dt className="text-xs text-muted">Title</dt><dd className="break-words text-fg">{title}</dd></div>
          <div>
            <dt className="text-xs text-muted">Files included ({included.length})</dt>
            <dd>
              <ul className="mt-1 space-y-0.5 rounded-md border border-line bg-canvas px-3 py-2">
                {included.map((f) => <li key={f} className="truncate font-mono text-xs text-fg" title={f}>{f}</li>)}
              </ul>
            </dd>
          </div>
        </dl>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-muted">
          {excluded.length > 0 && <li>{excluded.length} excluded file{excluded.length === 1 ? " is" : "s are"} <strong className="text-fg">not</strong> included.</li>}
          <li>Creating a pull request does not merge it.</li>
          <li>No repository changes are merged automatically; review and merging happen on GitHub.</li>
          {apiMode === "mock" && <li>Demo mode: no real pull request is created on GitHub.</li>}
        </ul>
        {error && info && (
          <div role="alert" className="mt-3 rounded-md border border-danger/30 bg-danger-muted/60 px-3 py-2.5 text-sm">
            <p className="flex items-center gap-1.5 font-medium text-fg"><TriangleAlert className="size-4 text-danger" aria-hidden="true" />{info.title}</p>
            <p className="mt-0.5 text-muted">{info.message}</p>
            <p className="mt-1 text-xs text-subtle">{info.hint}</p>
          </div>
        )}
      </Dialog>
    </>
  );
}
