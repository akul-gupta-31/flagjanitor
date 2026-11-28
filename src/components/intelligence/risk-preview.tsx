import { CircleHelp, ShieldAlert, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { assessRisk, type RiskLevel } from "@/lib/intelligence/risk";
import type { FindingDetail } from "@/types";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";

const TONE: Record<RiskLevel, BadgeTone> = { low: "neutral", medium: "stale", high: "danger", unknown: "inconclusive" };
const LABEL: Record<RiskLevel, string> = { low: "Low", medium: "Medium", high: "High", unknown: "Unknown" };

export function RiskLevelBadge({ level }: { level: RiskLevel }) {
  return (
    <Badge tone={TONE[level]} icon={level === "unknown" ? <CircleHelp className="size-3" aria-hidden="true" /> : undefined}>
      <span className="sr-only">Risk: </span>{LABEL[level]}
    </Badge>
  );
}

/** Full "What could break?" table for the finding page. */
export function RiskPreview({ finding }: { finding: FindingDetail }) {
  const r = assessRisk(finding);
  return (
    <div className="space-y-5">
      <Card>
        <CardHeader
          title="What could break? Risk preview"
          description="Before any cleanup is drafted: what removing this flag would touch, judged from the scan"
          actions={<span className="flex items-center gap-2 text-xs text-muted">Overall <RiskLevelBadge level={r.overall} /></span>}
        />
        <div className="hidden md:block">
          <table className="w-full text-left text-sm" data-testid="risk-table">
            <thead>
              <tr className="border-b border-line text-[11px] tracking-wider text-subtle uppercase">
                <th scope="col" className="px-5 py-2.5 font-medium">Factor</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Found</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Risk</th>
                <th scope="col" className="px-5 py-2.5 font-medium">Why it matters</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {r.factors.map((x) => (
                <tr key={x.id} data-factor={x.id}>
                  <td className="px-5 py-3 font-medium text-fg">{x.label}{x.basis && <span className="mt-0.5 block text-[11px] font-normal text-subtle">{x.basis}</span>}</td>
                  <td className="px-3 py-3 text-muted tabular-nums">{x.value}</td>
                  <td className="px-3 py-3"><RiskLevelBadge level={x.level} /></td>
                  <td className="px-5 py-3 text-xs text-muted">{x.why}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="divide-y divide-line md:hidden">
          {r.factors.map((x) => (
            <li key={x.id} className="px-5 py-3" data-factor={x.id}>
              <div className="flex items-center gap-2"><p className="mr-auto text-sm font-medium text-fg">{x.label}</p><span className="text-xs text-muted">{x.value}</span><RiskLevelBadge level={x.level} /></div>
              <p className="mt-1 text-xs text-muted">{x.why}</p>
              {x.basis && <p className="mt-0.5 text-[11px] text-subtle">Basis: {x.basis}</p>}
            </li>
          ))}
        </ul>
        <p className="border-t border-line px-5 py-2.5 text-xs text-subtle">
          Bands are deliberately coarse. &quot;Unknown&quot; means the scan could not establish the factor, never &quot;fine&quot;. Low risk is not the same as safe to remove.
        </p>
      </Card>
      {r.manualReview.length > 0 && (
        <Card className="border-stale/30">
          <CardHeader title="Areas requiring manual review" />
          <ul className="space-y-2 px-5 py-4 text-sm text-muted">
            {r.manualReview.map((m, i) => (
              <li key={i} className="flex gap-2"><ShieldAlert className="mt-0.5 size-3.5 shrink-0 text-stale" aria-hidden="true" /><span>{m}</span></li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

/** Compact summary shown next to "Generate cleanup proposal". */
export function RiskPreviewCompact({ finding, href, replace = true }: { finding: FindingDetail; href: string; replace?: boolean }) {
  const r = assessRisk(finding);
  const flagged = r.factors.filter((x) => x.level === "high" || x.level === "unknown");
  return (
    <div className="rounded-md border border-line bg-surface-raised px-3 py-2.5" data-testid="risk-compact">
      <div className="flex items-center gap-2">
        <TriangleAlert className="size-3.5 text-stale" aria-hidden="true" />
        <p className="mr-auto text-xs font-medium text-fg">What could break?</p>
        <RiskLevelBadge level={r.overall} />
      </div>
      {flagged.length > 0 && (
        <ul className="mt-1.5 space-y-0.5 text-xs text-muted">
          {flagged.slice(0, 3).map((x) => <li key={x.id}>{x.label}: {x.value}</li>)}
        </ul>
      )}
      <Link href={href} replace={replace} scroll={false} className="mt-1.5 inline-block text-xs font-medium text-accent hover:text-fg">Review the full risk preview →</Link>
    </div>
  );
}
