/**
 * Findings list query: search, filters and sort, kept in the URL so that
 * dashboard links (e.g. ?status=potentially_stale), bookmarks and the
 * "back to findings" link all restore the same view.
 *
 * Everything here is pure and works on the data the API returned; nothing
 * is fetched or inferred.
 */
import type { FindingSummary, FlagStatus, Level, RiskLevel } from "@/types";

export type FindingsSort =
  | "priority"
  | "confidence-desc"
  | "confidence-asc"
  | "references-desc"
  | "references-asc";

export interface FindingsQuery {
  q: string;
  status: FlagStatus | null;
  risk: RiskLevel | null;
  sort: FindingsSort;
}

export const STATUSES: FlagStatus[] = ["likely_active", "potentially_stale", "inconclusive"];
export const LEVELS: Level[] = ["high", "medium", "low"];
export const RISKS: RiskLevel[] = ["high", "medium", "low", "unknown"];
export const SORTS: FindingsSort[] = [
  "priority",
  "confidence-desc",
  "confidence-asc",
  "references-desc",
  "references-asc",
];

export const SORT_LABEL: Record<FindingsSort, string> = {
  priority: "Review priority",
  "confidence-desc": "Confidence: high to low",
  "confidence-asc": "Confidence: low to high",
  "references-desc": "References: most first",
  "references-asc": "References: fewest first",
};

export const DEFAULT_QUERY: FindingsQuery = { q: "", status: null, risk: null, sort: "priority" };

const oneOf = <T extends string>(value: string | null, allowed: readonly T[]): T | null =>
  value !== null && (allowed as readonly string[]).includes(value) ? (value as T) : null;

/** Reads a query from URL params. Unknown or malformed values are ignored. */
export function parseFindingsQuery(params: { get(name: string): string | null }): FindingsQuery {
  return {
    q: (params.get("q") ?? "").trim().slice(0, 200),
    status: oneOf(params.get("status"), STATUSES),
    risk: oneOf(params.get("risk"), RISKS),
    sort: oneOf(params.get("sort"), SORTS) ?? "priority",
  };
}

/** Serialises a query, omitting defaults, e.g. "status=inconclusive&sort=references-desc". */
export function serializeFindingsQuery(query: FindingsQuery): string {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  if (query.status) params.set("status", query.status);
  if (query.risk) params.set("risk", query.risk);
  if (query.sort !== "priority") params.set("sort", query.sort);
  return params.toString();
}

export function findingsListHref(query: FindingsQuery): string {
  const qs = serializeFindingsQuery(query);
  return qs ? `/findings?${qs}` : "/findings";
}

export function isFiltered(query: FindingsQuery): boolean {
  return query.q !== "" || query.status !== null || query.risk !== null;
}

const STATUS_RANK: Record<FlagStatus, number> = { potentially_stale: 0, inconclusive: 1, likely_active: 2 };
const LEVEL_RANK: Record<Level, number> = { high: 0, medium: 1, low: 2 };
// Unknown risk sorts with the risky ones: it must never look safer than "low".
const RISK_RANK: Record<RiskLevel, number> = { high: 0, unknown: 0.5, medium: 1, low: 2 };

/** Default review order: potentially stale first (riskiest first), then inconclusive, then active. */
export function byPriority(a: FindingSummary, b: FindingSummary): number {
  return (
    STATUS_RANK[a.status] - STATUS_RANK[b.status] ||
    RISK_RANK[a.cleanupRisk] - RISK_RANK[b.cleanupRisk] ||
    a.flagKey.localeCompare(b.flagKey)
  );
}

const COMPARATORS: Record<FindingsSort, (a: FindingSummary, b: FindingSummary) => number> = {
  priority: byPriority,
  "confidence-desc": (a, b) => LEVEL_RANK[a.confidence] - LEVEL_RANK[b.confidence] || byPriority(a, b),
  "confidence-asc": (a, b) => LEVEL_RANK[b.confidence] - LEVEL_RANK[a.confidence] || byPriority(a, b),
  "references-desc": (a, b) => b.referenceCount - a.referenceCount || byPriority(a, b),
  "references-asc": (a, b) => a.referenceCount - b.referenceCount || byPriority(a, b),
};

/** Applies search, filters (combined with AND) and sort. */
export function applyFindingsQuery(findings: FindingSummary[], query: FindingsQuery): FindingSummary[] {
  const needle = query.q.toLowerCase();
  return findings
    .filter(
      (f) =>
        (!needle || f.flagKey.toLowerCase().includes(needle)) &&
        (!query.status || f.status === query.status) &&
        (!query.risk || f.cleanupRisk === query.risk),
    )
    .sort(COMPARATORS[query.sort]);
}
