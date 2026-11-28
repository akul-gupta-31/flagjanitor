import { CircleCheck, CircleHelp, TriangleAlert } from "lucide-react";
import type { FlagStatus, Level, RiskLevel } from "@/types";
import { FLAG_STATUS, LEVEL_LABEL } from "@/lib/utils/labels";
import { Badge, type BadgeTone } from "@/components/ui/badge";

/**
 * Shared finding badges. Every status carries an icon and a text label, so
 * meaning never depends on colour alone. There is deliberately no
 * "safe to delete" badge.
 */
const STATUS_ICON = {
  likely_active: CircleCheck,
  potentially_stale: TriangleAlert,
  inconclusive: CircleHelp,
} as const;

export function StatusBadge({ status }: { status: FlagStatus }) {
  const { label, tone } = FLAG_STATUS[status];
  const Icon = STATUS_ICON[status];
  return (
    <Badge tone={tone} icon={<Icon className="size-3" aria-hidden="true" />}>
      {label}
    </Badge>
  );
}

const RISK_TONE: Record<RiskLevel, BadgeTone> = { high: "danger", medium: "stale", low: "neutral", unknown: "inconclusive" };

export function RiskBadge({ risk }: { risk: RiskLevel }) {
  return (
    <Badge tone={RISK_TONE[risk]} icon={risk === "unknown" ? <CircleHelp className="size-3" aria-hidden="true" /> : undefined}>
      <span className="sr-only">Cleanup risk: </span>
      {risk === "unknown" ? "Unknown" : LEVEL_LABEL[risk]}
      <span aria-hidden="true"> risk</span>
    </Badge>
  );
}

/** Confidence as a 3-step meter plus a label. */
export function ConfidenceMeter({ confidence }: { confidence: Level }) {
  const filled = confidence === "high" ? 3 : confidence === "medium" ? 2 : 1;
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted">
      <span className="flex gap-0.5" aria-hidden="true">
        {[1, 2, 3].map((i) => (
          <span
            key={i}
            className={i <= filled ? "h-2.5 w-1 rounded-sm bg-accent" : "h-2.5 w-1 rounded-sm bg-line-strong"}
          />
        ))}
      </span>
      <span>
        <span className="sr-only">Confidence: </span>
        {LEVEL_LABEL[confidence]}
      </span>
    </span>
  );
}
