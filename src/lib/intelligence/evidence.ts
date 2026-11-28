/**
 * Evidence Intelligence: organises the API's data into evidence FOR the flag
 * being stale (supporting), AGAINST it (contradicting), MISSING evidence, and
 * neutral context. Deterministic rules over scanner signals, references,
 * Flagsmith state and scan coverage. No scores are invented and nothing here
 * is AI-generated; each item says where it came from.
 */
import type { FindingDetail } from "@/types";
import { isTestReference } from "./references";

export type EvidenceSource = "scanner signal" | "code references" | "Flagsmith" | "scan coverage" | "scanner limitation";

export interface EvidenceItem {
  label: string;
  detail: string;
  source: EvidenceSource;
  strength?: "strong" | "weak";
}

export interface EvidenceAnalysis {
  supporting: EvidenceItem[];
  contradicting: EvidenceItem[];
  missing: EvidenceItem[];
  context: EvidenceItem[];
  nextSteps: string[];
}

const DAY = 86_400_000;
const RECENT_DAYS = 7;
const daysAgo = (iso: string, now: number) => Math.floor((now - new Date(iso).getTime()) / DAY);

export function analyzeEvidence(f: FindingDetail, now: number): EvidenceAnalysis {
  const out: EvidenceAnalysis = { supporting: [], contradicting: [], missing: [], context: [], nextSteps: [] };
  const signalText = f.signals.map((s) => `${s.label} ${s.detail}`.toLowerCase()).join(" | ");

  // 1. Scanner signals, exactly as reported.
  for (const s of f.signals) {
    const item: EvidenceItem = { label: s.label, detail: s.detail, source: "scanner signal", strength: s.weight };
    (s.pointsTo === "stale" ? out.supporting : s.pointsTo === "active" ? out.contradicting : out.context).push(item);
  }

  // 2. Code references.
  const files = new Set(f.references.map((r) => r.path));
  const codeRefs = f.references.filter((r) => r.context !== "comment");
  if (f.referenceCount > 0) {
    out.contradicting.push({
      label: `${f.referenceCount} reference${f.referenceCount === 1 ? "" : "s"} still in code`,
      detail: `Found in ${files.size || "an unknown number of"} file${files.size === 1 ? "" : "s"}${codeRefs.length < f.references.length ? `; ${f.references.length - codeRefs.length} of the returned references are comments` : ""}. Code that reads the flag must be changed before the flag can go.`,
      source: "code references",
      strength: codeRefs.length > 0 ? "strong" : "weak",
    });
  } else if ((f.possibleReferenceCount ?? 0) > 0 || f.references.length > 0) {
    // No definite reads, but possible ones (runtime-built keys, bare mentions): that is not "no references".
    const n = Math.max(f.possibleReferenceCount ?? 0, f.references.length);
    out.missing.push({
      label: `${n} possible reference${n === 1 ? "" : "s"} could not be resolved`,
      detail: "The scanner found code that may read this flag (for example a runtime-built key) but cannot tell whether it does. Check it by hand.",
      source: "code references",
    });
    out.missing.push({ label: "Usage outside this repository", detail: "Other repositories, services, mobile apps, configuration or unsupported SDK patterns may still use this flag.", source: "code references" });
  } else {
    out.supporting.push({ label: "No references in the scanned repository", detail: "The scanner found no literal or dynamic match.", source: "code references", strength: "weak" });
    out.missing.push({ label: "Usage outside this repository", detail: "Other repositories, services, mobile apps, configuration or unsupported SDK patterns may still use this flag.", source: "code references" });
  }
  const dynamic = f.references.filter((r) => r.kind === "dynamic").length;
  if (dynamic) out.missing.push({ label: `${dynamic} reference${dynamic === 1 ? "" : "s"} with a runtime-built key`, detail: "Static analysis cannot tell exactly which flag these read.", source: "code references" });
  if (f.references.length < f.referenceCount) {
    out.missing.push({ label: `Details missing for ${f.referenceCount - f.references.length} reference${f.referenceCount - f.references.length === 1 ? "" : "s"}`, detail: `The scanner reported ${f.referenceCount} references but returned details for ${f.references.length}.`, source: "code references" });
  }
  if (f.referenceCount > 0 && !f.references.some(isTestReference)) {
    out.context.push({ label: "No tests reference this flag", detail: "Judged by file names and reported context. Untested code paths make cleanup harder to verify, not safer.", source: "code references" });
  }

  // 3. Flagsmith state (skipped if a scanner signal already covers it).
  const fs = f.flagsmith;
  const envs = f.environments ?? [];
  const unknownEnvs = envs.filter((e) => e.enabled === null).map((e) => e.name);
  const split = envs.length > 1 && unknownEnvs.length === 0 && new Set(envs.map((e) => e.enabled)).size > 1;
  if (split) out.context.push({ label: "Different state per environment", detail: envs.map((e) => `${e.name}: ${e.enabled ? "ON" : "OFF"}`).join(", ") + ". Removing the flag forces one behaviour everywhere.", source: "Flagsmith" });
  else if (fs.enabled === null) out.missing.push({ label: "Enabled state unknown", detail: unknownEnvs.length ? `Not determined for: ${unknownEnvs.join(", ")}.` : "The backend could not determine whether the flag is on.", source: "Flagsmith" });
  else if (fs.enabled && !/enabled|rollout|rolled out|100%/.test(signalText)) out.contradicting.push({ label: "Enabled in Flagsmith", detail: "Users currently get the 'on' behaviour; removal must keep or deliberately change it.", source: "Flagsmith", strength: "weak" });
  else if (!fs.enabled && !/disabled|off for/.test(signalText)) out.supporting.push({ label: "Disabled in Flagsmith", detail: "Disabled alone does not prove the flag is unused (kill switches and fallbacks are normally off).", source: "Flagsmith", strength: "weak" });

  const windowDays = f.scanCoverage?.evaluationWindowDays;
  if (fs.lastEvaluatedAt === null) {
    out.missing.push({ label: "No evaluation data", detail: "Missing evaluations do not prove a flag is unused.", source: "Flagsmith" });
  } else {
    const d = daysAgo(fs.lastEvaluatedAt, now);
    if (d <= RECENT_DAYS && !/evaluat/.test(signalText)) {
      out.contradicting.push({ label: d <= 0 ? "Evaluated today" : `Evaluated ${d} day${d === 1 ? "" : "s"} ago`, detail: "Something still requests this flag, but evaluations alone don't tell you which code path depends on it.", source: "Flagsmith", strength: "strong" });
    } else if (windowDays && d > windowDays) {
      out.supporting.push({ label: `No evaluations in the last ${windowDays} days`, detail: "Based on the available evaluation window only.", source: "Flagsmith", strength: "weak" });
    }
  }

  // 4. Scan coverage.
  const cov = f.scanCoverage;
  if (!cov) {
    out.missing.push({ label: "Scan coverage not reported", detail: "The backend did not say what was and wasn't scanned, so completeness is unknown.", source: "scan coverage" });
  } else {
    if (!cov.complete) out.missing.push({ label: "Incomplete scan", detail: "The backend reports that part of the repository or references could not be checked.", source: "scan coverage" });
    if (cov.skippedPaths?.length) out.missing.push({ label: "Paths not scanned", detail: cov.skippedPaths.join(", "), source: "scan coverage" });
    if (cov.unresolvedReferences) out.missing.push({ label: `${cov.unresolvedReferences} unresolved reference${cov.unresolvedReferences === 1 ? "" : "s"}`, detail: "Found but not resolvable to this exact key.", source: "scan coverage" });
    if (cov.evaluationWindowDays === null) out.missing.push({ label: "No evaluation window", detail: "Evaluation history was not available to the backend.", source: "scan coverage" });
    if (cov.environmentsChecked?.length) out.context.push({ label: "Environments checked", detail: cov.environmentsChecked.join(", "), source: "scan coverage" });
  }

  // 5. Limitations are always missing evidence.
  for (const l of f.limitations) out.missing.push({ label: "Scanner limitation", detail: l, source: "scanner limitation" });

  // Rule-based next steps.
  if (f.referenceCount > 0) out.nextSteps.push(`Review the ${f.referenceCount} code reference${f.referenceCount === 1 ? "" : "s"} in the Dependency Detective, especially conditions and server-side code.`);
  if (dynamic || cov?.unresolvedReferences) out.nextSteps.push("Search the codebase for runtime-built flag keys that could resolve to this flag.");
  if (cov?.skippedPaths?.length) out.nextSteps.push(`Check the skipped paths manually: ${cov.skippedPaths.join(", ")}.`);
  if (f.referenceCount === 0) out.nextSteps.push("Check other repositories, services and mobile apps that share this Flagsmith project.");
  if (fs.lastEvaluatedAt === null || !cov) out.nextSteps.push("Check Flagsmith evaluation analytics for every environment before deciding.");
  if (fs.enabled) out.nextSteps.push("Confirm the rollout is finished and the 'on' behaviour should become permanent.");
  if (f.referenceCount > 0 && !f.references.some(isTestReference)) out.nextSteps.push("Find or add tests that cover the code paths behind this flag.");
  if (f.status === "inconclusive") out.nextSteps.push("Ask the owning team how this flag is used; the evidence is not strong enough either way.");
  return out;
}
