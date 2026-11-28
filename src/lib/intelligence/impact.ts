/**
 * Cleanup Impact Report: a factual summary of a reviewed proposal and its PR.
 * Built only from the proposal, its approval, the PR info and the finding.
 * It never claims changes were merged or applied unless the backend reports
 * a merged PR.
 */
import { toFileDiff } from "@/lib/diff/diff";
import type { CleanupProposal, FindingDetail } from "@/types";
import { isTestPath, isTestReference } from "./references";

export type ReviewStage = "proposed" | "approved" | "pr_created" | "merged";

export interface ImpactReport {
  repository: string | null;
  flagKey: string;
  proposalId: string;
  revision: number;
  status: CleanupProposal["status"];
  stages: Array<{ stage: ReviewStage; label: string; reached: boolean; at: string | null; note?: string }>;
  pr: { number: number; url: string; status: string; branch: string; baseBranch: string | null } | null;
  filesIncluded: string[];
  filesExcluded: string[];
  lines: { additions: number; deletions: number; source: "backend" | "proposal diffs" } | null;
  referencesAddressed: number;
  referencesRemaining: Array<{ path: string; line: number | null }>;
  referencesTotal: number;
  testsDiscovered: string[];
  suggestedTests: string[];
  remainingRisks: string[];
  limitations: string[];
}

export function buildImpactReport(p: CleanupProposal, f: FindingDetail | undefined, repository: string | null): ImpactReport {
  const decided = p.status === "approved" || p.status === "pr_created";
  const included = decided ? (p.includedFiles ?? []).filter((x) => p.files.some((y) => y.path === x)) : p.files.map((x) => x.path);
  const excluded = p.files.map((x) => x.path).filter((x) => !included.includes(x));
  const pr = p.pullRequest;

  let lines: ImpactReport["lines"] = null;
  if (pr?.additions !== undefined && pr?.deletions !== undefined) lines = { additions: pr.additions, deletions: pr.deletions, source: "backend" };
  else {
    const diffs = p.files.filter((x) => included.includes(x.path)).map((x) => toFileDiff(x));
    if (diffs.length && diffs.every((d) => d.kind === "ok")) {
      lines = diffs.reduce((acc, d) => (d.kind === "ok" ? { ...acc, additions: acc.additions + d.additions, deletions: acc.deletions + d.deletions } : acc), { additions: 0, deletions: 0, source: "proposal diffs" as const });
    }
  }

  const refs = f?.references ?? [];
  const addressed = refs.filter((r) => included.includes(r.path));
  const remaining = refs.filter((r) => !included.includes(r.path)).map((r) => ({ path: r.path, line: r.line }));
  const testsDiscovered = [...new Set(refs.filter(isTestReference).map((r) => r.path))];
  const suggestedTests = [...new Set([...testsDiscovered, ...included.filter(isTestPath)])];

  const remainingRisks: string[] = [];
  if (remaining.length) remainingRisks.push(`${remaining.length} known reference${remaining.length === 1 ? " remains" : "s remain"} outside the included files; the flag can't be removed from Flagsmith until ${remaining.length === 1 ? "it is" : "they are"} handled.`);
  if (excluded.length) remainingRisks.push(`${excluded.length} file${excluded.length === 1 ? " was" : "s were"} excluded at review.`);
  if (f && f.references.length < f.referenceCount) remainingRisks.push(`Details were only returned for ${f.references.length} of ${f.referenceCount} references.`);
  if (refs.some((r) => r.kind === "dynamic")) remainingRisks.push("Some references build the flag key at runtime and may not be covered.");
  if (f?.scanCoverage && !f.scanCoverage.complete) remainingRisks.push(`The scan was incomplete${f.scanCoverage.skippedPaths?.length ? ` (not scanned: ${f.scanCoverage.skippedPaths.join(", ")})` : ""}.`);
  if (f && !f.scanCoverage) remainingRisks.push("Scan coverage was not reported by the backend.");
  if (!testsDiscovered.length) remainingRisks.push("No tests referencing the flag were found.");
  remainingRisks.push("The flag itself still exists in Flagsmith; archive it manually only after the change is merged and deployed.");

  const merged = pr?.status === "merged";
  return {
    repository: pr?.repoFullName ?? repository,
    flagKey: p.flagKey,
    proposalId: p.id,
    revision: p.revision,
    status: p.status,
    stages: [
      { stage: "proposed", label: "Cleanup proposed", reached: true, at: p.createdAt },
      { stage: "approved", label: "Proposal approved", reached: decided, at: decided ? p.decidedAt : null, note: p.status === "rejected" ? "Rejected" : p.status === "revision_requested" ? "Superseded by a revision" : undefined },
      { stage: "pr_created", label: "Pull request created", reached: !!pr, at: pr?.createdAt ?? null },
      { stage: "merged", label: "Pull request merged", reached: merged, at: null, note: merged ? "Reported by the backend; merge time not provided" : pr ? `Not merged (PR status: ${pr.status})` : "No pull request" },
    ],
    pr: pr ? { number: pr.number, url: pr.url, status: pr.status, branch: pr.branch, baseBranch: pr.baseBranch ?? null } : null,
    filesIncluded: included,
    filesExcluded: excluded,
    lines,
    referencesAddressed: addressed.length,
    referencesRemaining: remaining,
    referencesTotal: f?.referenceCount ?? refs.length,
    testsDiscovered,
    suggestedTests,
    remainingRisks,
    limitations: f?.limitations ?? [],
  };
}

const md = (s: string) => s.replace(/([\\`*_[\]|])/g, "\\$1");

export function impactReportMarkdown(r: ImpactReport, generatedAt: string, demo: boolean): string {
  const L: string[] = [];
  L.push(`# Cleanup impact report: \`${r.flagKey}\``, "");
  if (demo) L.push("> **Demo data.** Generated from FlagJanitor's sample project. No real repository or pull request is involved.", "");
  L.push(`- **Repository:** ${r.repository ? `\`${r.repository}\`` : "Not reported"}`);
  L.push(`- **Feature flag:** \`${r.flagKey}\``);
  L.push(`- **Proposal:** \`${r.proposalId}\` (revision ${r.revision})`);
  L.push(`- **Pull request:** ${r.pr ? `[#${r.pr.number}](${r.pr.url}) (${r.pr.status}, \`${r.pr.branch}\`${r.pr.baseBranch ? ` → \`${r.pr.baseBranch}\`` : ""})` : "Not created"}`);
  L.push(`- **Generated:** ${generatedAt}`, "");
  L.push("## Review status", "");
  for (const s of r.stages) L.push(`- [${s.reached ? "x" : " "}] ${s.label}${s.at ? `: ${s.at}` : ""}${s.note ? ` (${md(s.note)})` : ""}`);
  L.push("", "> FlagJanitor never merges or applies changes. A created pull request still needs review and merging on GitHub.", "");
  L.push(`## Files included (${r.filesIncluded.length})`, "", ...(r.filesIncluded.length ? r.filesIncluded.map((x) => `- \`${x}\``) : ["- None"]), "");
  L.push(`## Files excluded (${r.filesExcluded.length})`, "", ...(r.filesExcluded.length ? r.filesExcluded.map((x) => `- \`${x}\``) : ["- None"]), "");
  L.push("## Change size", "", r.lines ? `+${r.lines.additions} / −${r.lines.deletions} lines (${r.lines.source === "backend" ? "reported by the backend" : "computed from the proposal diffs"})` : "Not available", "");
  L.push("## References", "", `- Addressed by included files: ${r.referencesAddressed} of ${r.referencesTotal}`);
  for (const x of r.referencesRemaining) L.push(`- Remaining: \`${x.path}\`${x.line !== null ? `:${x.line}` : ""}`);
  L.push("", "## Tests", "", `- Discovered (by file name or reported context): ${r.testsDiscovered.length ? r.testsDiscovered.map((x) => `\`${x}\``).join(", ") : "none"}`);
  L.push(`- Suggested to run: ${r.suggestedTests.length ? r.suggestedTests.map((x) => `\`${x}\``).join(", ") : "no specific tests identified; run the suites that cover the included files"}`, "");
  L.push("## Remaining risks", "", ...r.remainingRisks.map((x) => `- ${md(x)}`), "");
  L.push("## Scanner limitations", "", ...(r.limitations.length ? r.limitations.map((x) => `- ${md(x)}`) : ["- None reported (this does not mean the analysis is complete)"]), "");
  return L.join("\n");
}
