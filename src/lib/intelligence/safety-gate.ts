/**
 * FlagJanitor Safety Gate: the three decisions a finding can reach.
 *
 *   "candidate"   cleanup may proceed to HUMAN REVIEW (never automatic)
 *   "withheld"    cleanup is withheld for a concrete reason (backend blocker or active-use evidence)
 *   "inconclusive" not enough evidence to decide either way
 *
 * The decision uses exactly the rule the cleanup panel uses (backend `proposalAvailable`
 * when present, otherwise "potentially stale"), so the gate and the finding page can
 * never disagree. Reasons are taken from the finding's own data; nothing is invented.
 */
import type { FindingDetail, FindingSummary } from "@/types";
import { analyzeEvidence, type EvidenceItem } from "./evidence";
import { assessRisk, type RiskLevel } from "./risk";

export type GateDecision = "candidate" | "withheld" | "inconclusive";

export function gateDecision(f: Pick<FindingDetail, "status" | "proposalAvailable">): GateDecision {
  const offered = f.proposalAvailable ?? f.status === "potentially_stale";
  if (offered) return "candidate";
  return f.status === "inconclusive" ? "inconclusive" : "withheld";
}

export const GATE_LABEL: Record<GateDecision, string> = {
  candidate: "Can proceed to human review",
  withheld: "Cleanup withheld",
  inconclusive: "Needs investigation",
};

export interface GateReason {
  /** One-sentence reason, quoted from the finding's data. */
  text: string;
  /** Where it came from. */
  source: "backend blocker" | "scanner signal" | "evidence" | "risk preview";
  /** Evidence IDs or records the reason cites, when the backend provides them. */
  citations: { id: string; text: string }[];
}

export interface GateSummary {
  decision: GateDecision;
  reason: GateReason | null;
  risk: RiskLevel;
  counts: { supporting: number; contradicting: number; missing: number };
  topSupporting: EvidenceItem | null;
  topContradicting: EvidenceItem | null;
  topMissing: EvidenceItem | null;
  /** Areas the risk preview flags for manual review (shown for candidates as warnings). */
  warnings: string[];
}

const strongFirst = (items: EvidenceItem[]) => [...items].sort((a, b) => (a.strength === "strong" ? 0 : 1) - (b.strength === "strong" ? 0 : 1))[0] ?? null;

export function summarizeGate(f: FindingDetail, now: number): GateSummary {
  const decision = gateDecision(f);
  const ev = analyzeEvidence(f, now);
  const risk = assessRisk(f);
  const records = f.evidenceRecords ?? [];
  const cite = (ids: string[]) => ids.map((id) => ({ id, text: records.find((r) => r.id === id)?.text ?? "Evidence record not returned." }));
  let reason: GateReason | null = null;

  if (decision === "withheld") {
    const blocker = f.blockers?.[0];
    const active = f.signals.find((s) => s.pointsTo === "active" && s.weight === "strong") ?? f.signals.find((s) => s.pointsTo === "active");
    reason = blocker
      ? { text: blocker.text, source: "backend blocker", citations: cite(blocker.citations) }
      : active
        ? { text: `${active.label}: ${active.detail}`, source: "scanner signal", citations: [] }
        : { text: "The flag is classified as likely active.", source: "evidence", citations: [] };
  } else if (decision === "inconclusive") {
    const missing = strongFirst(ev.missing);
    const blocker = f.blockers?.find((b) => b.code !== "no_retirement_signal") ?? f.blockers?.[0];
    reason = blocker
      ? { text: blocker.text, source: "backend blocker", citations: cite(blocker.citations) }
      : missing
        ? { text: `${missing.label}: ${missing.detail}`, source: "evidence", citations: [] }
        : null;
  } else {
    const first = risk.manualReview[0];
    reason = first ? { text: first, source: "risk preview", citations: [] } : null;
  }

  return {
    decision,
    reason,
    risk: risk.overall,
    counts: { supporting: ev.supporting.length, contradicting: ev.contradicting.length, missing: ev.missing.length },
    topSupporting: strongFirst(ev.supporting),
    topContradicting: strongFirst(ev.contradicting),
    topMissing: strongFirst(ev.missing),
    warnings: risk.manualReview,
  };
}

/** Preferred showcase flags per decision (demo data first, then Person A's fixture). */
const PREFERRED: Record<GateDecision, string[]> = {
  candidate: ["legacy_search_v1", "checkout_v2"],
  withheld: ["invoice_v2", "maintenance_mode"],
  inconclusive: ["experiment_pricing_ab", "offer_student"],
};

/**
 * Picks one finding per decision from the loaded findings, using only their real
 * classification. A preferred flag is used only if its data actually puts it in that
 * category; otherwise the first finding in that category is used, or none.
 * (Summaries lack `proposalAvailable`; the gate card re-checks the decision from the detail.)
 */
export function pickGateScenarios(findings: FindingSummary[]): Record<GateDecision, FindingSummary | null> {
  const byStatus: Record<GateDecision, FindingSummary["status"]> = { candidate: "potentially_stale", withheld: "likely_active", inconclusive: "inconclusive" };
  const pick = (d: GateDecision) => {
    const pool = findings.filter((f) => f.status === byStatus[d]);
    return PREFERRED[d].map((k) => pool.find((f) => f.flagKey === k)).find(Boolean) ?? pool[0] ?? null;
  };
  return { candidate: pick("candidate"), withheld: pick("withheld"), inconclusive: pick("inconclusive") };
}
