/**
 * Shape checks for live backend responses.
 *
 * Two rules:
 * 1. A response missing a field the UI cannot work without is rejected with a
 *    clear `invalid_response` error (shown with Retry) instead of crashing a page.
 * 2. A response missing *optional detail* is accepted, but the gap is written
 *    into `limitations` so it reads as "not reported", never as negative
 *    evidence (e.g. missing references are not "zero references").
 *
 * Pure functions, no fetch: unit-tested in tests/unit/normalize.test.mjs.
 */
import type { ActivityPage, FindingDetail, FindingsResponse } from "@/types";
import { ApiError } from "./errors";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const invalid = (what: string, status = 200) =>
  new ApiError("invalid_response", `The backend response is incomplete: ${what}. Ask the backend team to check this endpoint.`, status);

const STATUSES = ["likely_active", "potentially_stale", "inconclusive"];
const LEVELS = ["high", "medium", "low"];
const RISKS = [...LEVELS, "unknown"];

function requireSummaryFields(f: Obj, where: string) {
  if (typeof f.id !== "string" || !f.id) throw invalid(`${where} has no id`);
  if (typeof f.flagKey !== "string" || !f.flagKey) throw invalid(`${where} has no flag key`);
  if (!STATUSES.includes(f.status as string)) throw invalid(`${where} "${f.flagKey}" has no valid classification`);
  if (!LEVELS.includes(f.confidence as string)) throw invalid(`${where} "${f.flagKey}" has no valid confidence`);
  if (!RISKS.includes(f.cleanupRisk as string)) throw invalid(`${where} "${f.flagKey}" has no valid cleanup risk`);
  if (typeof f.referenceCount !== "number" || !Number.isFinite(f.referenceCount)) throw invalid(`${where} "${f.flagKey}" has no reference count`);
}

export function normalizeFinding(raw: unknown): FindingDetail {
  if (!isObj(raw)) throw invalid("the finding is empty");
  requireSummaryFields(raw, "the finding");
  const gaps: string[] = [];
  const limitations = Array.isArray(raw.limitations) ? raw.limitations.filter((l): l is string => typeof l === "string") : [];

  let references = raw.references;
  if (!Array.isArray(references)) {
    references = [];
    gaps.push("The backend did not return code reference details for this finding, so references could not be shown or mapped.");
  }
  let signals = raw.signals;
  if (!Array.isArray(signals)) {
    signals = [];
    gaps.push("The backend did not return evidence signals for this finding.");
  }
  let flagsmith = raw.flagsmith;
  if (!isObj(flagsmith)) {
    flagsmith = { enabled: null, lastEvaluatedAt: null, createdAt: null };
    gaps.push("Flagsmith state was not included in the response; enabled state and evaluation times are unknown.");
  } else {
    flagsmith = {
      ...flagsmith,
      enabled: typeof flagsmith.enabled === "boolean" ? flagsmith.enabled : null,
      lastEvaluatedAt: typeof flagsmith.lastEvaluatedAt === "string" ? flagsmith.lastEvaluatedAt : null,
      createdAt: typeof flagsmith.createdAt === "string" ? flagsmith.createdAt : null,
    };
  }

  return {
    ...(raw as unknown as FindingDetail),
    rationale: typeof raw.rationale === "string" && raw.rationale.trim() ? raw.rationale : "No explanation was provided by the backend.",
    evidenceSummary: typeof raw.evidenceSummary === "string" ? raw.evidenceSummary : "",
    references: references as FindingDetail["references"],
    signals: signals as FindingDetail["signals"],
    flagsmith: flagsmith as unknown as FindingDetail["flagsmith"],
    limitations: [...limitations, ...gaps],
    latestProposalId: typeof raw.latestProposalId === "string" ? raw.latestProposalId : null,
  };
}

export function normalizeFindings(raw: unknown): FindingsResponse {
  if (!isObj(raw)) throw invalid("the findings list is empty");
  if (!isObj(raw.scan) || typeof raw.scan.scanId !== "string") throw invalid("the findings list has no scan");
  if (!Array.isArray(raw.findings)) throw invalid("the findings list has no findings array");
  if (!isObj(raw.summary)) throw invalid("the findings list has no summary");
  raw.findings.forEach((f, i) => {
    if (!isObj(f)) throw invalid(`finding #${i + 1} is empty`);
    requireSummaryFields(f, `finding #${i + 1}`);
  });
  return raw as unknown as FindingsResponse;
}

export function normalizeActivity(raw: unknown): ActivityPage {
  if (!isObj(raw) || !Array.isArray(raw.events)) throw invalid("the activity log has no events array");
  return { events: raw.events as ActivityPage["events"], nextCursor: typeof raw.nextCursor === "string" ? raw.nextCursor : null };
}
