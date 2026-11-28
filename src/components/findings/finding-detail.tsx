"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, ChevronRight, Info, Network, ShieldAlert } from "lucide-react";
import type { ReactNode } from "react";
import { api, apiMode } from "@/lib/api";
import { findingsListHref, parseFindingsQuery } from "@/lib/findings/query";
import { useApiQuery } from "@/lib/hooks/use-api-query";
import { formatDateTime } from "@/lib/utils/format";
import type { FindingDetail as Finding } from "@/types";
import { PageHeader } from "@/components/layout/page-header";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { ErrorState, Skeleton } from "@/components/ui/states";
import { ConfidenceMeter, RiskBadge, StatusBadge } from "./badges";
import { BlockersCard, BranchComparisonCard, EnvironmentsCard, ExplanationBlock } from "./backend-evidence";
import { CleanupPanel } from "./cleanup-panel";
import { CodeReferences } from "./code-references";
import { EvidenceSignals } from "./evidence-signals";
import { DependencyDetective } from "@/components/intelligence/dependency-detective";
import { EvidenceIntelligence } from "@/components/intelligence/evidence-intelligence";
import { LifecycleTimeline } from "@/components/intelligence/lifecycle-timeline";
import { RiskPreview } from "@/components/intelligence/risk-preview";
import { cn } from "@/lib/utils/cn";

export type FindingTab = "overview" | "detective" | "evidence" | "risk" | "timeline";
const TABS: Array<{ id: FindingTab; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "detective", label: "Dependency Detective" },
  { id: "evidence", label: "Evidence" },
  { id: "risk", label: "Risk preview" },
  { id: "timeline", label: "Timeline" },
];
const parseTab = (v: string | null): FindingTab => (TABS.some((t) => t.id === v) ? (v as FindingTab) : "overview");

const unavailable = <span className="text-subtle">Unavailable</span>;

/**
 * Caveats that apply to *this* finding's data. They explain how to read the
 * evidence; they never add evidence of their own.
 */
function readingNotes(f: Finding): string[] {
  const notes: string[] = [];
  if (f.status === "potentially_stale") {
    notes.push(
      "“Potentially stale” is a prompt to review, not confirmation that the flag is unused. Any cleanup goes through a proposal and a pull request you approve.",
    );
  } else if (f.status === "inconclusive") {
    notes.push(
      "The evidence is not strong enough either way, so this finding stays inconclusive until a developer investigates. It is not proposed for cleanup.",
    );
  } else {
    notes.push("The evidence indicates this flag is in use. Cleanup is not recommended.");
  }
  if (f.flagsmith.enabled === false) {
    notes.push(
      "This flag is disabled in Flagsmith. A disabled flag is not automatically stale: it may be a kill switch, a fallback or a paused rollout.",
    );
  }
  if (f.flagsmith.lastEvaluatedAt === null) {
    notes.push("No evaluation data is available. Missing or old evaluations do not prove a flag is unused.");
  }
  if (f.referenceCount === 0) {
    notes.push(
      "No references were found here. The flag may still be used through dynamic keys, configuration, other services or unsupported SDK patterns.",
    );
  }
  if (f.references.some((r) => r.kind === "dynamic")) {
    notes.push("Some references build the flag key at runtime; static analysis cannot resolve them exactly.");
  }
  return notes;
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="px-5 py-3.5">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-1.5 text-sm text-fg">{children}</dd>
    </div>
  );
}

export function FindingDetail({ findingId }: { findingId: string }) {
  const searchParams = useSearchParams();
  // Rebuilt from parsed, validated values; the raw param is never used as a URL.
  const backHref = findingsListHref(parseFindingsQuery(new URLSearchParams(searchParams.get("back") ?? "")));
  const tab = parseTab(searchParams.get("tab"));
  // Tab links keep the (sanitised-on-use) back parameter.
  const tabHref = (t: FindingTab) => {
    const p = new URLSearchParams();
    const b = searchParams.get("back");
    if (b) p.set("back", b);
    if (t !== "overview") p.set("tab", t);
    const qs = p.toString();
    return `/findings/${encodeURIComponent(findingId)}${qs ? `?${qs}` : ""}`;
  };
  const { data, error, reload } = useApiQuery(`finding:${findingId}`, () => api.getFinding(findingId));

  const breadcrumb = (
    <nav aria-label="Breadcrumb" className="flex items-center gap-1">
      <Link href={backHref} className="hover:text-fg">Findings</Link>
      <ChevronRight className="size-3" aria-hidden="true" />
      <span className="font-mono">{data?.flagKey ?? findingId}</span>
    </nav>
  );
  const back = (
    <ButtonLink href={backHref} variant="ghost" size="sm" icon={<ArrowLeft className="size-3.5" />}>
      Back to findings
    </ButtonLink>
  );

  if (error) {
    return (
      <>
        <PageHeader eyebrow={breadcrumb} title="Finding" actions={back} />
        <ErrorState
          title={error.status === 404 ? "Finding not found" : "Could not load this finding"}
          error={error}
          onRetry={error.status === 404 ? undefined : reload}
        />
      </>
    );
  }

  if (!data) {
    return (
      <div className="space-y-4" aria-busy="true">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-8 w-72 max-w-full" />
        <Skeleton className="h-20 w-full" />
        <div className="grid gap-5 lg:grid-cols-3">
          <Skeleton className="h-64 lg:col-span-2" />
          <Skeleton className="h-64" />
        </div>
      </div>
    );
  }

  const fs = data.flagsmith;
  // Person A reports per environment: a known split is not the same as "unknown".
  const splitEnvs = (data.environments ?? []).length > 1 && data.environments!.every((e) => e.enabled !== null) && new Set(data.environments!.map((e) => e.enabled)).size > 1;
  const notes = readingNotes(data);

  return (
    <>
      <PageHeader
        eyebrow={breadcrumb}
        title={<span className="font-mono text-2xl break-all">{data.flagKey}</span>}
        description={fs.description ?? <span className="text-subtle">No description was returned.</span>}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {tab !== "detective" && (
              <ButtonLink href={tabHref("detective")} replace scroll={false} variant="secondary" size="sm" icon={<Network className="size-3.5" />}>
                Open Dependency Detective
              </ButtonLink>
            )}
            {back}
          </div>
        }
      />

      <div className="space-y-5">
        <Card>
          <dl className="grid grid-cols-2 divide-line sm:grid-cols-4 xl:grid-cols-7 xl:divide-x">
            <Fact label="Classification"><StatusBadge status={data.status} /></Fact>
            <Fact label="Confidence"><ConfidenceMeter confidence={data.confidence} /></Fact>
            <Fact label="Cleanup risk"><RiskBadge risk={data.cleanupRisk} /></Fact>
            <Fact label="Code references">
              <span className="tabular-nums">{data.referenceCount}</span>
              {data.possibleReferenceCount ? <span className="ml-1 text-xs text-muted">+{data.possibleReferenceCount} possible</span> : null}
            </Fact>
            <Fact label="Enabled in Flagsmith">
              {fs.enabled !== null ? (fs.enabled ? "Yes" : "No") : splitEnvs ? <span className="text-sm">Differs by environment</span> : <span className="text-subtle">Unknown</span>}
            </Fact>
            <Fact label="Last evaluated">
              {fs.lastEvaluatedAt ? <time dateTime={fs.lastEvaluatedAt}>{formatDateTime(fs.lastEvaluatedAt)}</time> : unavailable}
            </Fact>
            <Fact label="Created in Flagsmith">
              {fs.createdAt ? <time dateTime={fs.createdAt}>{formatDateTime(fs.createdAt)}</time> : unavailable}
            </Fact>
          </dl>
        </Card>

        <nav aria-label="Finding sections" className="-mx-1 overflow-x-auto">
          <ul className="flex min-w-max gap-1 border-b border-line px-1">
            {TABS.map((t) => (
              <li key={t.id}>
                <Link
                  href={tabHref(t.id)}
                  replace
                  scroll={false}
                  aria-current={tab === t.id ? "page" : undefined}
                  className={cn(
                    "-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors",
                    tab === t.id ? "border-accent text-fg" : "border-transparent text-muted hover:text-fg",
                  )}
                >
                  {t.id === "detective" && <Network className="size-3.5" aria-hidden="true" />}
                  {t.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        {tab === "detective" && <DependencyDetective finding={data} />}
        {tab === "evidence" && <EvidenceIntelligence finding={data} />}
        {tab === "risk" && <RiskPreview finding={data} />}
        {tab === "timeline" && <LifecycleTimeline finding={data} />}
        {tab === "overview" && (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
          <div className="min-w-0 space-y-5 xl:col-span-2">
            <Card>
              <CardHeader
                title="Why it was classified this way"
                description={data.explanation ? "The backend’s review brief, with the evidence it cites. Check it against the scanner evidence below." : apiMode === "mock" ? "Sample explanation (demo data, not AI output). Check it against the scanner evidence below." : "Explanation from the analysis backend (may be AI-written). Check it against the scanner evidence below."}
              />
              <div className="space-y-3 px-5 py-4 text-sm">
                {data.explanation ? <ExplanationBlock explanation={data.explanation} /> : <p className="leading-relaxed text-fg">{data.rationale || unavailable}</p>}
                <div className="rounded-md border border-line bg-surface-raised px-3 py-2.5">
                  <p className="text-[11px] font-medium tracking-wider text-subtle uppercase">Evidence summary</p>
                  <p className="mt-1 text-muted">{data.evidenceSummary || unavailable}</p>
                </div>
              </div>
            </Card>

            {data.blockers && data.blockers.length > 0 && <BlockersCard blockers={data.blockers} evidence={data.evidenceRecords ?? []} />}
            {data.branchComparison && <BranchComparisonCard comparison={data.branchComparison} />}

            <Card>
              <CardHeader
                title="Evidence signals"
                description="Scanner evidence: each signal, what it points to, and how much weight it carries"
              />
              <EvidenceSignals signals={data.signals} />
            </Card>

            <Card>
              <CardHeader
                title="Code references"
                description={`${data.referenceCount} reference${data.referenceCount === 1 ? "" : "s"} reported on the scanned branch`}
              />
              <CodeReferences references={data.references} referenceCount={data.referenceCount} />
            </Card>
          </div>

          <div className="min-w-0 space-y-5">
            {data.environments && data.environments.length > 0 && <EnvironmentsCard environments={data.environments} />}
            <Card className="border-accent/20">
              <CardHeader title="Reading this finding" />
              <ul className="space-y-2.5 px-5 py-4 text-sm text-muted">
                {notes.map((n) => (
                  <li key={n} className="flex gap-2">
                    <Info className="mt-0.5 size-3.5 shrink-0 text-accent" aria-hidden="true" />
                    <span>{n}</span>
                  </li>
                ))}
              </ul>
            </Card>

            <Card>
              <CardHeader title="Scanner limitations" description="What this analysis could not check" />
              {data.limitations.length === 0 ? (
                <p className="px-5 py-4 text-sm text-muted">
                  The backend reported no limitations. That does not mean the analysis is complete.
                </p>
              ) : (
                <ul className="space-y-2.5 px-5 py-4 text-sm text-muted">
                  {data.limitations.map((l) => (
                    <li key={l} className="flex gap-2">
                      <ShieldAlert className="mt-0.5 size-3.5 shrink-0 text-stale" aria-hidden="true" />
                      <span>{l}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <CleanupPanel finding={data} riskHref={tabHref("risk")} />
          </div>
        </div>
        )}
      </div>
    </>
  );
}
