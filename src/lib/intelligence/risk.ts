/**
 * "What could break?" risk preview. Each factor is derived from scanner and
 * Flagsmith data with coarse bands (low / medium / high), or "unknown" when
 * the data cannot establish it. No percentages or scores are produced, and
 * no factor ever concludes that a cleanup is safe.
 */
import type { FindingDetail, Level } from "@/types";
import { dedupeReferences, hasContextInfo, isServerPath, isTestReference } from "./references";

export type RiskLevel = Level | "unknown";

export interface RiskFactor {
  id: "files" | "references" | "conditions" | "tests" | "server" | "dynamic" | "coverage" | "backend";
  label: string;
  value: string;
  level: RiskLevel;
  /** Why this factor matters / how it was judged. */
  why: string;
  /** Short note when the factor is a heuristic, not a scanner fact. */
  basis?: string;
}

export interface RiskAssessment {
  overall: RiskLevel;
  factors: RiskFactor[];
  manualReview: string[];
}

const band = (n: number, med: number, high: number): Level => (n >= high ? "high" : n >= med ? "medium" : "low");

export function assessRisk(f: FindingDetail): RiskAssessment {
  const { unique } = dedupeReferences(f.references);
  const files = new Set(unique.map((r) => r.path));
  // "No references" only when there are no definite ones, no returned details and no possible ones
  // (e.g. a runtime-built key that may match is still something to inspect).
  const possible = f.possibleReferenceCount ?? 0;
  const none = f.referenceCount === 0 && unique.length === 0 && possible === 0;
  const factors: RiskFactor[] = [];

  factors.push(none
    ? { id: "files", label: "Affected files", value: "0 found", level: "unknown", why: "No references were found, but usage outside the scanned code (other repos, services, config) can't be ruled out." }
    : { id: "files", label: "Affected files", value: String(files.size), level: band(files.size, 3, 5), why: "Each file touched is another place where removing the flag can change behaviour." });

  const incompleteDetails = unique.length < f.referenceCount;
  factors.push(none
    ? { id: "references", label: "Detected references", value: "0", level: "unknown", why: "Zero detected references is not proof of zero usage." }
    : { id: "references", label: "Detected references", value: incompleteDetails ? `${f.referenceCount} (details for ${unique.length})` : possible ? `${f.referenceCount} definite, ${possible} possible` : String(f.referenceCount), level: band(f.referenceCount + possible, 4, 10), why: incompleteDetails ? "Only some reference details were returned, so the rest can't be reviewed here." : possible ? "Possible references (runtime-built keys or bare mentions) can't be resolved automatically and must be checked by hand." : "More references mean more code to change and review." });

  if (none || !hasContextInfo(unique)) {
    factors.push({ id: "conditions", label: "Conditional branches", value: "Unknown", level: "unknown", why: "The scanner did not report how references are used, so affected if/else branches can't be counted." });
  } else {
    const n = unique.filter((r) => r.context === "condition").length;
    factors.push({ id: "conditions", label: "Conditional branches", value: String(n), level: n === 0 ? "low" : band(n, 1, 3), why: "Each condition has a branch that will be deleted. The kept branch must match today's behaviour." });
  }

  const tests = unique.filter(isTestReference);
  factors.push(none
    ? { id: "tests", label: "Related tests", value: "Unknown", level: "unknown", why: "With no references, there are no tests to relate to.", basis: "test files judged by name" }
    : tests.length
      ? { id: "tests", label: "Related tests", value: `${tests.length} found`, level: "low", why: "Tests reference the flag; they must be updated and should catch regressions.", basis: "test files judged by name or reported context" }
      : { id: "tests", label: "Related tests", value: "None found", level: "medium", why: "No test references the flag, so a behaviour change may go unnoticed. This does not make the cleanup safer.", basis: "test files judged by name or reported context" });

  if (none) factors.push({ id: "server", label: "Server-side references", value: "Unknown", level: "unknown", why: "No references to inspect.", basis: "path convention" });
  else {
    const server = unique.filter((r) => isServerPath(r.path));
    factors.push({ id: "server", label: "Server-side references", value: server.length ? `${server.length} in ${new Set(server.map((r) => r.path)).size} file(s)` : "None found", level: server.length ? "high" : "low", why: server.length ? "API routes and middleware affect every request; mistakes there have a wide blast radius." : "No references in API routes, server code or middleware by path convention.", basis: "path convention (api/, server/, middleware, route files)" });
  }

  const dynamic = unique.filter((r) => r.kind === "dynamic").length;
  factors.push(none
    ? { id: "dynamic", label: "Runtime-built keys", value: "Unknown", level: "unknown", why: "No references to inspect." }
    : { id: "dynamic", label: "Runtime-built keys", value: dynamic ? String(dynamic) : "None", level: dynamic ? "high" : "low", why: dynamic ? "Some usages build the key at runtime, so not every dependency is visible." : "All references use the literal key." });

  const cov = f.scanCoverage;
  factors.push(!cov
    ? { id: "coverage", label: "Scan completeness", value: "Not reported", level: "unknown", why: "The backend did not say what was scanned." }
    : cov.complete
      ? { id: "coverage", label: "Scan completeness", value: "Complete", level: "low", why: "The backend reports the scan covered the repository." }
      : { id: "coverage", label: "Scan completeness", value: "Incomplete", level: "high", why: `Part of the repository was not checked${cov.skippedPaths?.length ? ` (${cov.skippedPaths.join(", ")})` : ""}${cov.unresolvedReferences ? `; ${cov.unresolvedReferences} reference(s) unresolved` : ""}.` });

  factors.push({ id: "backend", label: "Backend cleanup risk", value: f.cleanupRisk[0].toUpperCase() + f.cleanupRisk.slice(1), level: f.cleanupRisk, why: "The backend's own assessment for this finding." });

  const levels = factors.map((x) => x.level);
  const overall: RiskLevel = levels.includes("high") ? "high" : levels.includes("unknown") ? "unknown" : levels.includes("medium") ? "medium" : "low";

  const manualReview: string[] = [];
  for (const x of factors) {
    if (x.level === "high" || x.level === "unknown") manualReview.push(`${x.label}: ${x.why}`);
  }
  return { overall, factors, manualReview };
}
