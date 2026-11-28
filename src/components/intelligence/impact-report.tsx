"use client";

import Link from "next/link";
import { ArrowLeft, Check, CheckCircle2, ChevronRight, Circle, Copy, Download, ExternalLink, FileText } from "lucide-react";
import { useState, type ReactNode } from "react";
import { api, apiMode } from "@/lib/api";
import { buildImpactReport, impactReportMarkdown } from "@/lib/intelligence/impact";
import { useApiQuery } from "@/lib/hooks/use-api-query";
import { useNow } from "@/lib/hooks/use-now";
import { findingHref, proposalHref } from "@/lib/utils/labels";
import { formatDateTime } from "@/lib/utils/format";
import { PageHeader } from "@/components/layout/page-header";
import { DiffStat } from "@/components/proposals/file-diff";
import { ProposalStatusBadge } from "@/components/proposals/proposal-status-badge";
import { safeExternalUrl } from "@/components/pull-requests/pr-details";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { ErrorState, Skeleton } from "@/components/ui/states";

function Section({ title, children, count }: { title: string; children: ReactNode; count?: number }) {
  return (
    <Card>
      <CardHeader title={count === undefined ? title : `${title} (${count})`} />
      <div className="px-5 py-4 text-sm">{children}</div>
    </Card>
  );
}

const files = (list: string[], empty: string, struck = false) =>
  list.length ? (
    <ul className="space-y-0.5">{list.map((f) => <li key={f} className={`truncate font-mono text-[13px] ${struck ? "text-subtle line-through" : "text-fg"}`} title={f}>{f}</li>)}</ul>
  ) : <p className="text-subtle">{empty}</p>;

/** Cleanup Impact Report for one proposal (and its PR, if one was created). */
export function ImpactReportView({ proposalId }: { proposalId: string }) {
  const proposalQ = useApiQuery(`proposal:${proposalId}`, () => api.getProposal(proposalId));
  const p = proposalQ.data;
  const findingQ = useApiQuery(p ? `finding:${p.findingId}` : null, () => api.getFinding(p!.findingId));
  const connections = useApiQuery("connections", () => api.getConnections());
  const now = useNow(60_000);
  const [copied, setCopied] = useState<"idle" | "copied" | "failed">("idle");

  if (proposalQ.error) {
    return (
      <>
        <PageHeader title="Cleanup impact report" />
        <ErrorState title={proposalQ.error.status === 404 ? "Proposal not found" : "Could not load this proposal"} error={proposalQ.error} onRetry={proposalQ.error.status === 404 ? undefined : proposalQ.reload} />
      </>
    );
  }
  if (!p || (!findingQ.data && !findingQ.error) || now === null) return <Skeleton className="h-96 w-full" />;

  const report = buildImpactReport(p, findingQ.data, connections.data?.github.repoFullName ?? null);
  const markdown = impactReportMarkdown(report, new Date(now).toISOString(), apiMode === "mock");
  const prUrl = safeExternalUrl(report.pr?.url);

  const copy = () => {
    navigator.clipboard.writeText(markdown).then(() => setCopied("copied"), () => setCopied("failed"));
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([markdown], { type: "text/markdown;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `flagjanitor-impact-${report.flagKey}-${report.proposalId}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <PageHeader
        eyebrow={
          <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1">
            <Link href="/findings" className="hover:text-fg">Findings</Link><ChevronRight className="size-3" aria-hidden="true" />
            <Link href={findingHref(p.findingId)} className="font-mono hover:text-fg">{p.flagKey}</Link><ChevronRight className="size-3" aria-hidden="true" />
            <Link href={proposalHref(p.id)} className="hover:text-fg">Proposal</Link><ChevronRight className="size-3" aria-hidden="true" />
            <span>Impact report</span>
          </nav>
        }
        title={<span className="flex flex-wrap items-baseline gap-x-3">Cleanup impact report <span className="font-mono text-xl text-muted">{p.flagKey}</span></span>}
        description={<span className="flex flex-wrap items-center gap-2"><ProposalStatusBadge status={p.status} /><Badge tone="neutral">Revision {p.revision}</Badge>{apiMode === "mock" && <Badge tone="stale">Demo report</Badge>}</span>}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" icon={copied === "copied" ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} onClick={copy}>
              {copied === "copied" ? "Copied" : copied === "failed" ? "Copy failed" : "Copy Markdown"}
            </Button>
            <Button size="sm" variant="secondary" icon={<Download className="size-3.5" />} onClick={download}>Download .md</Button>
            <ButtonLink href={proposalHref(p.id)} size="sm" variant="ghost" icon={<ArrowLeft className="size-3.5" />}>Back to proposal</ButtonLink>
          </div>
        }
      />

      <div className="space-y-5" data-testid="impact-report">
        <Card>
          <CardHeader title="Review status" description="FlagJanitor never merges or applies changes" />
          <ol className="grid gap-3 px-5 py-4 sm:grid-cols-4">
            {report.stages.map((s) => (
              <li key={s.stage} data-stage={s.stage} data-reached={s.reached} className="flex gap-2">
                {s.reached ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-active" aria-hidden="true" /> : <Circle className="mt-0.5 size-4 shrink-0 text-subtle" aria-hidden="true" />}
                <div>
                  <p className={`text-sm font-medium ${s.reached ? "text-fg" : "text-muted"}`}>{s.label}<span className="sr-only">{s.reached ? " (done)" : " (not reached)"}</span></p>
                  {s.at && <p className="text-xs text-subtle">{formatDateTime(s.at)}</p>}
                  {s.note && <p className="text-xs text-subtle">{s.note}</p>}
                </div>
              </li>
            ))}
          </ol>
        </Card>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Section title="Summary">
            <dl className="space-y-2.5">
              <div><dt className="text-xs text-muted">Repository</dt><dd className="font-mono text-fg">{report.repository ?? <span className="font-sans text-subtle">Not reported</span>}</dd></div>
              <div><dt className="text-xs text-muted">Feature flag</dt><dd className="font-mono text-fg">{report.flagKey}</dd></div>
              <div><dt className="text-xs text-muted">Proposal</dt><dd className="font-mono text-fg">{report.proposalId}</dd></div>
              <div>
                <dt className="text-xs text-muted">Pull request</dt>
                <dd className="text-fg">
                  {report.pr ? (
                    <span className="flex flex-wrap items-center gap-2">#{report.pr.number} · {report.pr.status} · <span className="font-mono text-[13px]">{report.pr.branch}{report.pr.baseBranch && ` → ${report.pr.baseBranch}`}</span>
                      {prUrl && <a href={prUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-accent hover:text-fg">{apiMode === "mock" ? "Demo link" : "Open on GitHub"} <ExternalLink className="size-3" aria-hidden="true" /></a>}
                    </span>
                  ) : <span className="text-subtle">Not created</span>}
                </dd>
              </div>
              <div><dt className="text-xs text-muted">Change size</dt><dd>{report.lines ? <span className="flex items-center gap-2"><DiffStat additions={report.lines.additions} deletions={report.lines.deletions} /><span className="text-xs text-subtle">{report.lines.source === "backend" ? "reported by the backend" : "computed from the proposal diffs"}</span></span> : <span className="text-subtle">Not available</span>}</dd></div>
            </dl>
          </Section>
          <Section title="References">
            <p className="text-fg"><span className="tabular-nums">{report.referencesAddressed}</span> of <span className="tabular-nums">{report.referencesTotal}</span> known references are in the included files.</p>
            {report.referencesRemaining.length > 0 && (
              <>
                <p className="mt-2 text-xs text-muted">Remaining references (not changed by this cleanup):</p>
                <ul className="mt-1 space-y-0.5">{report.referencesRemaining.map((r, i) => <li key={i} className="font-mono text-xs text-stale">{r.path}{r.line !== null && `:${r.line}`}</li>)}</ul>
              </>
            )}
          </Section>
          <Section title="Files included" count={report.filesIncluded.length}>{files(report.filesIncluded, "None")}</Section>
          <Section title="Files excluded" count={report.filesExcluded.length}>{files(report.filesExcluded, "None", true)}</Section>
          <Section title="Tests">
            <p className="text-xs text-muted">Discovered (by file name or reported context)</p>
            {files(report.testsDiscovered, "No tests referencing this flag were found.")}
            <p className="mt-3 text-xs text-muted">Suggested to run</p>
            {files(report.suggestedTests, "No specific tests identified. Run the suites covering the included files.")}
          </Section>
          <Section title="Remaining risks">
            <ul className="list-disc space-y-1 pl-5 text-muted">{report.remainingRisks.map((r, i) => <li key={i}>{r}</li>)}</ul>
          </Section>
        </div>

        <Section title="Scanner limitations">
          {report.limitations.length ? <ul className="list-disc space-y-1 pl-5 text-muted">{report.limitations.map((l) => <li key={l}>{l}</li>)}</ul> : <p className="text-subtle">None reported. That does not mean the analysis is complete.</p>}
        </Section>

        <Card>
          <CardHeader title="Markdown preview" actions={<FileText className="size-4 text-subtle" aria-hidden="true" />} />
          <pre data-testid="impact-markdown" className="max-h-80 overflow-auto px-5 py-4 font-mono text-xs leading-relaxed whitespace-pre-wrap text-muted">{markdown}</pre>
        </Card>
      </div>
    </>
  );
}
