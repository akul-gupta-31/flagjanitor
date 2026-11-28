import { Bot, ClipboardCheck, GitCompareArrows, Layers, Lock, ShieldCheck } from "lucide-react";
import type { BranchComparison, Blocker, EnvironmentState, EvidenceRecord, Explanation } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";

/**
 * Views for evidence that only Person A's backend provides. Each renders only
 * when the data is present, so demo data and other backends are unaffected.
 */

const onOff = (v: boolean | null) => (v === null ? "Unknown" : v ? "ON" : "OFF");

function Cite({ id }: { id: string }) {
  return (
    <span className="inline-flex h-5 shrink-0 items-center rounded border border-line-strong bg-surface-raised px-1.5 font-mono text-[11px] text-muted">
      <span className="sr-only">Evidence </span>
      {id}
    </span>
  );
}

/** Accurate label for how the explanation was produced. */
export function ExplanationModeBadge({ explanation }: { explanation: Explanation }) {
  return explanation.mode === "llm_grounded" ? (
    <Badge tone="accent" icon={<Bot className="size-3" aria-hidden="true" />}>Model-selected citations · grounded</Badge>
  ) : (
    <Badge tone="neutral" icon={<ShieldCheck className="size-3" aria-hidden="true" />}>Deterministic · no model used</Badge>
  );
}

export function ExplanationBlock({ explanation }: { explanation: Explanation }) {
  return (
    <div className="space-y-3" data-testid="backend-explanation" data-mode={explanation.mode}>
      <div className="flex flex-wrap items-center gap-2">
        <ExplanationModeBadge explanation={explanation} />
      </div>
      <p className="leading-relaxed text-fg">{explanation.summary}</p>
      <p className="text-xs text-subtle">
        {explanation.mode === "llm_grounded"
          ? "A language model chose which evidence to cite and which checks to list. Every sentence below is quoted from the backend's evidence records, not written by the model."
          : "Assembled by fixed rules from the backend's evidence records. No language model was involved."}
      </p>
      {explanation.note && <p className="rounded-md border border-stale/30 bg-stale-muted/40 px-3 py-2 text-xs text-stale">{explanation.note}</p>}
      {explanation.reasoning.length > 0 && (
        <ul className="space-y-1.5" aria-label="Cited evidence">
          {explanation.reasoning.map((r) => (
            <li key={r.citation} className="flex items-start gap-2 text-sm text-muted">
              <Cite id={r.citation} />
              <span className="min-w-0 break-words">{r.text}</span>
            </li>
          ))}
        </ul>
      )}
      {explanation.reviewChecks.length > 0 && (
        <div className="rounded-md border border-line bg-surface-raised px-3 py-2.5">
          <p className="mb-1 flex items-center gap-1.5 text-[11px] font-medium tracking-wider text-subtle uppercase">
            <ClipboardCheck className="size-3.5" aria-hidden="true" />Human review checks
          </p>
          <ul className="list-disc space-y-0.5 pl-5 text-sm text-muted">
            {explanation.reviewChecks.map((c) => <li key={c}>{c}</li>)}
          </ul>
        </div>
      )}
    </div>
  );
}

export function BlockersCard({ blockers, evidence }: { blockers: Blocker[]; evidence: EvidenceRecord[] }) {
  const text = (id: string) => evidence.find((e) => e.id === id)?.text;
  return (
    <Card className="border-stale/30" data-testid="blockers">
      <CardHeader
        title="Why a cleanup is withheld"
        description="The backend's policy only offers a cleanup when none of these apply"
        actions={<Lock className="size-4 text-stale" aria-hidden="true" />}
      />
      <ul className="divide-y divide-line">
        {blockers.map((b, i) => (
          <li key={`${b.code}-${i}`} className="px-5 py-3" data-blocker={b.code}>
            <p className="text-sm font-medium text-fg">{b.text}</p>
            {b.citations.length > 0 && (
              <ul className="mt-1.5 space-y-1">
                {b.citations.map((c) => (
                  <li key={c} className="flex items-start gap-2 text-xs text-muted">
                    <Cite id={c} />
                    <span className="min-w-0 break-words">{text(c) ?? "Evidence record not returned."}</span>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function BranchComparisonCard({ comparison }: { comparison: BranchComparison }) {
  const keep = comparison.hypotheticalKeepEnabled ? "ON" : "OFF";
  const changed = comparison.cases.filter((c) => c.branchChanges);
  return (
    <Card data-testid="branch-comparison">
      <CardHeader
        title="Who would notice? Branch comparison"
        description={`If only the ${keep} branch were kept (site ${comparison.reference}), what each configured audience would get instead`}
        actions={<GitCompareArrows className="size-4 text-accent" aria-hidden="true" />}
      />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[34rem] text-left text-sm">
          <thead>
            <tr className="border-b border-line text-[11px] tracking-wider text-subtle uppercase">
              <th scope="col" className="px-5 py-2 font-medium">Environment · audience</th>
              <th scope="col" className="px-3 py-2 font-medium">Today</th>
              <th scope="col" className="px-3 py-2 font-medium">After cleanup</th>
              <th scope="col" className="px-5 py-2 font-medium">Changes?</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {comparison.cases.map((c, i) => (
              <tr key={i} data-changes={c.branchChanges}>
                <td className="px-5 py-2.5">
                  <span className="text-fg">{c.environment}</span> <span className="text-muted">· {c.audience}</span> <Cite id={c.citation} />
                </td>
                <td className="px-3 py-2.5 font-mono text-xs text-muted">{c.configuredExpression}</td>
                <td className="px-3 py-2.5 font-mono text-xs text-muted">{c.proposedExpression}</td>
                <td className="px-5 py-2.5">{c.branchChanges ? <Badge tone="danger">Changes</Badge> : <Badge tone="neutral">Same</Badge>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="border-t border-line px-5 py-2.5 text-xs text-subtle">
        {changed.length > 0 ? `${changed.length} configured audience${changed.length === 1 ? "" : "s"} would see different behaviour. ` : "No configured audience would see different behaviour. "}
        {comparison.assumption} No identities or traffic were measured.
      </p>
    </Card>
  );
}

export function EnvironmentsCard({ environments }: { environments: EnvironmentState[] }) {
  const n = (v: number | null) => (v === null ? "unknown" : String(v));
  return (
    <Card data-testid="environments">
      <CardHeader title="Flagsmith environments" description="Configuration as read by the backend" actions={<Layers className="size-4 text-subtle" aria-hidden="true" />} />
      <ul className="divide-y divide-line">
        {environments.map((e) => (
          <li key={e.name} className="px-5 py-3 text-sm">
            <div className="flex items-center gap-2">
              <span className="mr-auto font-medium text-fg">{e.name}</span>
              <Badge tone={e.enabled === null ? "inconclusive" : e.enabled ? "active" : "neutral"}>Default {onOff(e.enabled)}</Badge>
            </div>
            <p className="mt-1 text-xs text-muted">
              Segment overrides {n(e.segmentOverrides)} · identity overrides {n(e.identityOverrides)} · prerequisites {n(e.prerequisites)}
            </p>
            {e.rules.map((r) => (
              <p key={r.segment} className="mt-1 text-xs text-stale">Segment “{r.segment}”: {onOff(r.enabled)}</p>
            ))}
          </li>
        ))}
      </ul>
      <p className="border-t border-line px-5 py-2.5 text-xs text-subtle">Evaluation counts and history are not read, so usage is unknown.</p>
    </Card>
  );
}
