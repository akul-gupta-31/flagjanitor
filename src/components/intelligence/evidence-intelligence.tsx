"use client";

import { Bot, CircleHelp, ListChecks, Minus, ShieldQuestion, ThumbsDown, ThumbsUp } from "lucide-react";
import type { ReactNode } from "react";
import { apiMode } from "@/lib/api";
import { analyzeEvidence, type EvidenceItem } from "@/lib/intelligence/evidence";
import { useNow } from "@/lib/hooks/use-now";
import { FLAG_STATUS, LEVEL_LABEL } from "@/lib/utils/labels";
import { cn } from "@/lib/utils/cn";
import type { FindingDetail } from "@/types";
import { StatusBadge } from "@/components/findings/badges";
import { ExplanationBlock, ExplanationModeBadge } from "@/components/findings/backend-evidence";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/states";

function Column({ title, hint, icon, tone, items, empty, testId }: {
  title: string;
  hint: string;
  icon: ReactNode;
  tone: string;
  items: EvidenceItem[];
  empty: string;
  testId: string;
}) {
  return (
    <section aria-label={title} data-testid={testId} className="min-w-0 rounded-lg border border-line bg-surface">
      <header className={cn("flex items-center gap-2 border-b border-line px-4 py-2.5", tone)}>
        {icon}
        <h3 className="text-sm font-semibold text-fg">{title}</h3>
        <span className="ml-auto text-xs text-muted tabular-nums">{items.length}</span>
      </header>
      <p className="border-b border-line px-4 py-1.5 text-[11px] text-subtle">{hint}</p>
      {items.length === 0 ? (
        <p className="px-4 py-3 text-sm text-subtle">{empty}</p>
      ) : (
        <ul className="divide-y divide-line">
          {items.map((it, i) => (
            <li key={i} className="px-4 py-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <p className="mr-auto text-sm font-medium text-fg">{it.label}</p>
                {it.strength && <Badge tone={it.strength === "strong" ? "accent" : "neutral"}>{it.strength === "strong" ? "Strong" : "Weak"}</Badge>}
              </div>
              <p className="mt-0.5 text-xs leading-relaxed break-words text-muted">{it.detail}</p>
              <p className="mt-1 text-[10px] tracking-wider text-subtle uppercase">Source: {it.source}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * Evidence for and against the flag being stale, what's missing, and what to
 * check next. Scanner/API facts (left) are kept apart from the backend's
 * explanation (marked as possibly AI-written).
 */
export function EvidenceIntelligence({ finding }: { finding: FindingDetail }) {
  const now = useNow(60_000);
  if (now === null) return <Skeleton className="h-72 w-full" />;
  const a = analyzeEvidence(finding, now);
  const strongFor = a.supporting.filter((x) => x.strength === "strong").length;
  const strongAgainst = a.contradicting.filter((x) => x.strength === "strong").length;

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader
          title="Evidence Intelligence"
          description="The scanner's signals and the API's facts, sorted by whether they support or contradict the flag being stale"
          actions={<StatusBadge status={finding.status} />}
        />
        <div className="grid gap-3 px-5 py-4 sm:grid-cols-3">
          <div>
            <p className="text-xs text-muted">Classification</p>
            <p className="mt-0.5 text-sm font-medium text-fg">{FLAG_STATUS[finding.status].label}</p>
          </div>
          <div>
            <p className="text-xs text-muted">Backend confidence</p>
            <p className="mt-0.5 text-sm font-medium text-fg">{LEVEL_LABEL[finding.confidence]}</p>
          </div>
          <div>
            <p className="text-xs text-muted">Evidence balance</p>
            <p className="mt-0.5 text-sm text-fg tabular-nums">
              {a.supporting.length} for ({strongFor} strong) · {a.contradicting.length} against ({strongAgainst} strong) · {a.missing.length} gaps
            </p>
          </div>
        </div>
        <p className="border-t border-line px-5 py-2.5 text-xs text-subtle">
          Confidence is the backend&apos;s. FlagJanitor does not compute its own score; it only organises the evidence the scan produced.
          {finding.status === "inconclusive" && " This finding stays inconclusive until a developer resolves the gaps below."}
        </p>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Column testId="evidence-supporting" title="Supporting evidence" hint="Points toward the flag being stale" icon={<ThumbsUp className="size-4 text-stale" aria-hidden="true" />} tone="bg-stale-muted/30" items={a.supporting} empty="Nothing in the data points toward the flag being stale." />
        <Column testId="evidence-contradicting" title="Contradicting evidence" hint="Points toward the flag still being in use" icon={<ThumbsDown className="size-4 text-active" aria-hidden="true" />} tone="bg-active-muted/30" items={a.contradicting} empty="Nothing in the data contradicts the classification." />
        <Column testId="evidence-missing" title="Missing evidence" hint="What the scan could not establish" icon={<CircleHelp className="size-4 text-inconclusive" aria-hidden="true" />} tone="bg-inconclusive-muted/40" items={a.missing} empty="No gaps were reported. That does not mean the analysis is complete." />
      </div>

      {a.context.length > 0 && (
        <Card>
          <CardHeader title="Context" description="Neutral facts that matter for review" />
          <ul className="divide-y divide-line">
            {a.context.map((c, i) => (
              <li key={i} className="flex gap-2.5 px-5 py-2.5 text-sm">
                <Minus className="mt-1 size-3.5 shrink-0 text-subtle" aria-hidden="true" />
                <div><p className="font-medium text-fg">{c.label}</p><p className="text-xs text-muted">{c.detail}</p><p className="mt-0.5 text-[10px] tracking-wider text-subtle uppercase">Source: {c.source}</p></div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card data-testid="evidence-explanation">
          <CardHeader
            title="Why it was classified this way"
            actions={
              finding.explanation ? (
                <ExplanationModeBadge explanation={finding.explanation} />
              ) : (
                apiMode === "mock" ? (
                  <Badge tone="stale">Sample explanation · demo data</Badge>
                ) : (
                  <Badge tone="accent" icon={<Bot className="size-3" aria-hidden="true" />}>Backend explanation · may be AI-written</Badge>
                )
              )
            }
          />
          <div className="space-y-2 px-5 py-4 text-sm">
            {finding.explanation ? (
              <ExplanationBlock explanation={finding.explanation} />
            ) : (
              <>
                <p className="leading-relaxed text-fg">{finding.rationale || <span className="text-subtle">No explanation was provided.</span>}</p>
                <p className="text-xs text-subtle">Not verified evidence. Check it against the scanner facts above. Where they disagree, trust the facts.</p>
              </>
            )}
          </div>
        </Card>
        <Card>
          <CardHeader title="What to inspect next" actions={<Badge tone="neutral" icon={<ListChecks className="size-3" aria-hidden="true" />}>Rule-based checklist</Badge>} />
          <ol className="list-decimal space-y-1.5 px-5 py-4 pl-9 text-sm text-muted">
            {a.nextSteps.length ? a.nextSteps.map((s, i) => <li key={i}>{s}</li>) : <li>No specific checks were triggered by the data.</li>}
          </ol>
          <p className="flex items-start gap-1.5 border-t border-line px-5 py-2.5 text-xs text-subtle">
            <ShieldQuestion className="mt-px size-3.5 shrink-0" aria-hidden="true" />
            Generated from fixed rules over the evidence, not by an AI. No step means a flag is safe to remove.
          </p>
        </Card>
      </div>
    </div>
  );
}
