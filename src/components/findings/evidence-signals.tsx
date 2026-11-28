import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import type { EvidenceSignal, SignalDirection } from "@/types";
import { Badge, type BadgeTone } from "@/components/ui/badge";

const DIRECTION: Record<SignalDirection, { label: string; tone: BadgeTone; icon: typeof Minus }> = {
  stale: { label: "Points to stale", tone: "stale", icon: ArrowDownRight },
  active: { label: "Points to active", tone: "active", icon: ArrowUpRight },
  neutral: { label: "Neutral", tone: "neutral", icon: Minus },
};

/** Individual evidence signals exactly as reported by the API. */
export function EvidenceSignals({ signals }: { signals: EvidenceSignal[] }) {
  if (signals.length === 0) {
    return (
      <p className="px-5 py-4 text-sm text-muted">
        The backend reported no individual evidence signals for this finding.
      </p>
    );
  }
  return (
    <ul className="divide-y divide-line">
      {signals.map((s, i) => {
        const d = DIRECTION[s.pointsTo];
        return (
          <li key={`${s.label}-${i}`} className="px-5 py-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <p className="mr-auto text-sm font-medium text-fg">{s.label}</p>
              <Badge tone={d.tone} icon={<d.icon className="size-3" aria-hidden="true" />}>{d.label}</Badge>
              <Badge tone={s.weight === "strong" ? "accent" : "neutral"}>
                {s.weight === "strong" ? "Strong signal" : "Weak signal"}
              </Badge>
            </div>
            <p className="mt-1 text-sm text-muted">{s.detail}</p>
            {s.weight === "weak" && (
              <p className="mt-1 text-xs text-subtle">Weak signals cannot establish a classification on their own.</p>
            )}
          </li>
        );
      })}
    </ul>
  );
}
