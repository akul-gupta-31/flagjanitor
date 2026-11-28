"use client";

import Link from "next/link";
import { ArrowRight, CircleHelp, Lock, ShieldCheck, type LucideIcon } from "lucide-react";
import { api, apiMode } from "@/lib/api";
import { useApiQuery } from "@/lib/hooks/use-api-query";
import { useLatestFindings } from "@/lib/hooks/use-latest-findings";
import { useNow } from "@/lib/hooks/use-now";
import { GATE_LABEL, pickGateScenarios, summarizeGate, type GateDecision } from "@/lib/intelligence/safety-gate";
import { findingHref } from "@/lib/utils/labels";
import { cn } from "@/lib/utils/cn";
import type { FindingSummary } from "@/types";
import { StatusBadge } from "@/components/findings/badges";
import { RiskLevelBadge } from "@/components/intelligence/risk-preview";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/states";

const STYLE: Record<GateDecision, { icon: LucideIcon; ring: string; chip: string; title: string; question: string }> = {
  candidate: { icon: ShieldCheck, ring: "border-active/40", chip: "border-active/40 bg-active-muted text-active", title: "Proceed to review", question: "When can cleanup go ahead?" },
  withheld: { icon: Lock, ring: "border-danger/40", chip: "border-danger/40 bg-danger-muted text-danger", title: "Withheld", question: "When must it stop?" },
  inconclusive: { icon: CircleHelp, ring: "border-stale/40", chip: "border-stale/40 bg-stale-muted text-stale", title: "Not enough evidence", question: "When can't it decide?" },
};

const NEXT: Record<GateDecision, { label: string; tab: string | null }> = {
  candidate: { label: "Investigate in Dependency Detective", tab: "detective" },
  withheld: { label: "See why it's withheld", tab: null },
  inconclusive: { label: "See what's missing", tab: "evidence" },
};

/**
 * Three real findings, one per Safety Gate decision, side by side. Data comes from the
 * same queries as the finding pages, so classification and risk always agree.
 */
export function SafetyGate() {
  const state = useLatestFindings();
  if (state.kind !== "ready") {
    if (state.kind === "loading") return <Skeleton className="h-72 w-full" />;
    return null; // no scan yet / running / failed: the dashboard already explains these states
  }
  const picks = pickGateScenarios(state.data.findings);
  const backend = apiMode === "live";
  return (
    <section aria-labelledby="safety-gate-title" data-testid="safety-gate" className="rounded-lg border border-line bg-surface">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2 border-b border-line px-5 py-4">
        <div className="min-w-0 flex-1">
          <h2 id="safety-gate-title" className="flex items-center gap-2 text-base font-semibold text-fg">
            <ShieldCheck className="size-4 text-accent" aria-hidden="true" />
            Safety Gate
          </h2>
          <p className="mt-0.5 text-sm text-muted">
            FlagJanitor doesn&apos;t just spot stale flags. It shows when cleanup can go ahead, when it must stop, and when there isn&apos;t enough evidence to decide.
          </p>
        </div>
        <Badge tone={backend ? "accent" : "stale"}>{backend ? "Backend data" : "Demo data"}</Badge>
      </div>
      <div className="grid grid-cols-1 gap-4 p-4 lg:grid-cols-3">
        {(["candidate", "withheld", "inconclusive"] as const).map((d) => (
          <GateCard key={d} expected={d} summary={picks[d]} />
        ))}
      </div>
      <p className="border-t border-line px-5 py-2.5 text-xs text-subtle">
        {backend
          ? "Decisions come from the backend's deterministic policy and its blockers, not from an AI model."
          : "Sample scenarios from demo data."}{" "}
        Even a candidate is never deleted or changed automatically: it goes to a proposal you review, approve and confirm.
      </p>
    </section>
  );
}

function GateCard({ expected, summary }: { expected: GateDecision; summary: FindingSummary | null }) {
  const detail = useApiQuery(summary ? `finding:${summary.id}` : null, () => api.getFinding(summary!.id));
  const now = useNow(60_000);
  const style = STYLE[expected];

  if (!summary) {
    return (
      <article className="rounded-md border border-dashed border-line px-4 py-4 text-sm text-muted" data-gate={expected}>
        <p className="font-medium text-fg">{style.question}</p>
        <p className="mt-1">No finding in the latest scan falls in this category.</p>
      </article>
    );
  }
  if (detail.error) return <article className="rounded-md border border-line px-4 py-4 text-sm text-muted" data-gate={expected}>Could not load <span className="font-mono">{summary.flagKey}</span>: {detail.error.message}</article>;
  if (!detail.data || now === null) return <Skeleton className="h-64 w-full" />;

  const f = detail.data;
  const g = summarizeGate(f, now);
  // The summary was picked by status; the detail decides (e.g. a backend may withhold a stale flag).
  const s = STYLE[g.decision];
  const next = NEXT[g.decision];
  const href = next.tab ? `${findingHref(f.id)}?tab=${next.tab}` : findingHref(f.id);
  const DecisionIcon = s.icon;

  return (
    <article className={cn("flex flex-col rounded-md border bg-surface-raised", s.ring)} data-gate={g.decision} data-flag={f.flagKey}>
      <div className="space-y-2 border-b border-line px-4 py-3">
        <p className="text-[11px] font-medium tracking-wider text-subtle uppercase">{STYLE[expected].question}</p>
        <span className={cn("inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-xs font-semibold", s.chip)} data-testid="gate-decision">
          <DecisionIcon className="size-3.5" aria-hidden="true" />
          {GATE_LABEL[g.decision]}
        </span>
        <Link href={findingHref(f.id)} className="block truncate font-mono text-[15px] font-medium text-fg hover:text-accent" title={f.flagKey}>{f.flagKey}</Link>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
          <StatusBadge status={f.status} />
          <span className="flex items-center gap-1">Risk <RiskLevelBadge level={g.risk} /></span>
          <span className="tabular-nums">{f.referenceCount} reference{f.referenceCount === 1 ? "" : "s"}{f.possibleReferenceCount ? ` +${f.possibleReferenceCount} possible` : ""}</span>
        </div>
      </div>

      <div className="flex-1 space-y-3 px-4 py-3 text-sm">
        {g.reason && (
          <div data-testid="gate-reason">
            <p className="text-[11px] font-medium tracking-wider text-subtle uppercase">
              {g.decision === "withheld" ? "Why it stops" : g.decision === "inconclusive" ? "What's unresolved" : "Before you approve"}
              <span className="ml-1 normal-case tracking-normal text-subtle">· {g.reason.source}</span>
            </p>
            <p className="mt-0.5 text-fg">{g.reason.text}</p>
            {g.reason.citations.length > 0 && (
              <ul className="mt-1 space-y-0.5">
                {g.reason.citations.slice(0, 3).map((c) => (
                  <li key={c.id} className="flex gap-1.5 text-xs text-muted"><span className="font-mono text-subtle">{c.id}</span><span className="min-w-0 break-words">{c.text}</span></li>
                ))}
              </ul>
            )}
          </div>
        )}
        <dl className="grid grid-cols-3 gap-2 text-center" aria-label="Evidence balance">
          {([["For cleanup", g.counts.supporting], ["Against", g.counts.contradicting], ["Missing", g.counts.missing]] as const).map(([label, n]) => (
            <div key={label} className="rounded border border-line py-1.5">
              <dt className="text-[11px] text-subtle">{label}</dt>
              <dd className="text-base font-semibold text-fg tabular-nums">{n}</dd>
            </div>
          ))}
        </dl>
        <p className="text-xs text-muted">
          {g.decision === "candidate" && g.topContradicting && <>Against it: <span className="text-fg">{g.topContradicting.label}</span>. </>}
          {g.decision !== "candidate" && g.topSupporting && <>For cleanup: <span className="text-fg">{g.topSupporting.label}</span>. </>}
          {g.topMissing && <>Missing: <span className="text-fg">{g.topMissing.label}</span>.</>}
        </p>
      </div>

      <div className="border-t border-line px-4 py-3">
        <Link href={href} className="inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:text-fg" data-testid="gate-next">
          {next.label} <ArrowRight className="size-3.5" aria-hidden="true" />
        </Link>
        {g.decision === "withheld" && <p className="mt-1 text-xs text-subtle">No proposal or pull request can be started while this applies.</p>}
        {g.decision === "candidate" && <p className="mt-1 text-xs text-subtle">A candidate is reviewed by you, file by file. Nothing is removed automatically.</p>}
      </div>
    </article>
  );
}

/** The Safety Gate decision for one finding, as a chip (used on finding pages). */
export function GateChip({ decision }: { decision: GateDecision }) {
  const s = STYLE[decision];
  const Icon = s.icon;
  return (
    <span className={cn("inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-semibold", s.chip)} data-testid="gate-chip" data-gate={decision}>
      <Icon className="size-3" aria-hidden="true" />
      <span className="sr-only">Safety Gate: </span>
      {GATE_LABEL[decision]}
    </span>
  );
}
