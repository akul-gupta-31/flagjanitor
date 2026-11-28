/**
 * Pure mapping from Person A's wire format to the dashboard's types.
 *
 * Rules: nothing is invented. Fields the backend does not provide stay null or
 * absent (no snippets, no evaluation or creation timestamps, no function names),
 * and every derived value is computed only from backend data, as documented next
 * to it. Unit-tested against the backend's captured responses
 * (tests/unit/person-a-map.test.mjs).
 */
import type {
  CleanupProposal,
  CodeReference,
  ConnectionStatus,
  EvidenceSignal,
  FindingDetail,
  FindingSummary,
  ProposalStatus,
  PullRequestInfo,
  ScanRun,
  ScanSummary,
} from "@/types";
import type { PaBrief, PaConnections, PaEvent, PaFinding, PaNamed, PaProposal, PaScan } from "./types";
import type { ActivityEvent, ActivityType } from "@/types";

// ---------------------------------------------------------------- identifiers

/** Findings are addressed by scan + flag key on the backend; the dashboard uses one opaque ID. */
export const findingIdOf = (scanId: string, flagKey: string) => `${scanId}~${flagKey}`;

export function parseFindingId(id: string): { scanId: string; flagKey: string } | null {
  const at = id.indexOf("~");
  if (at <= 0 || at === id.length - 1) return null;
  return { scanId: id.slice(0, at), flagKey: id.slice(at + 1) };
}

export const dataSourceOf = (mode: "demo" | "live"): "fixture" | "live" => (mode === "demo" ? "fixture" : "live");

// ---------------------------------------------------------------- scans

export function mapScan(s: PaScan): ScanRun {
  const started = Date.parse(s.started_at);
  return {
    scanId: s.scan_id,
    status: s.status,
    startedAt: s.started_at,
    // The backend measures elapsed_ms for the synchronous scan; completion = start + elapsed.
    completedAt: Number.isFinite(started) ? new Date(started + s.metrics.elapsed_ms).toISOString() : null,
    progress: null, // not reported by the backend
    currentStep: null,
    commitSha: s.repository.revision,
    dataSource: dataSourceOf(s.mode),
    details: {
      projectName: s.project.name,
      environments: s.environments.map((e) => e.name),
      repository: { id: s.repository.id, github: s.repository.github, ref: s.repository.ref, revision: s.repository.revision, sourceRoot: s.repository.source_root },
      coverage: {
        scannedFiles: s.coverage.scanned_files,
        ignoredFiles: s.coverage.ignored_files,
        gaps: s.coverage.gaps,
        dynamicSites: s.coverage.dynamic_sites,
        textOnlyFiles: s.coverage.text_only_files,
      },
      elapsedMs: s.metrics.elapsed_ms,
      proposalCandidates: s.metrics.proposal_candidates,
    },
  };
}

export function summarize(findings: FindingSummary[]): ScanSummary {
  return {
    totalFlags: findings.length,
    likelyActive: findings.filter((f) => f.status === "likely_active").length,
    potentiallyStale: findings.filter((f) => f.status === "potentially_stale").length,
    inconclusive: findings.filter((f) => f.status === "inconclusive").length,
  };
}

// ---------------------------------------------------------------- findings

export function mapFindingSummary(scanId: string, f: PaFinding): FindingSummary {
  return {
    id: findingIdOf(scanId, f.flag_key),
    flagKey: f.flag_key,
    status: f.status,
    confidence: f.confidence,
    referenceCount: f.reference_count,
    cleanupRisk: f.cleanup_risk,
    possibleReferenceCount: f.possible_reference_count,
  };
}

export function mapReference(r: PaFinding["references"][number]): CodeReference {
  const direct = r.kind === "hasFeature" || r.kind === "getValue";
  return {
    path: r.file,
    line: r.line,
    column: r.column,
    snippet: null, // the backend does not return source text
    kind: direct ? "direct" : r.kind === "possible_dynamic" ? "dynamic" : "unresolved",
    evidenceId: r.evidence_id,
    sdkMethod: direct ? r.kind : undefined,
    patchSupported: r.patch_supported,
    // Derived: the backend only marks a hasFeature site patchable when it is the condition of
    // an if/else or ternary (scanner.mjs branchEdit). getValue is a value read. Otherwise unknown.
    context: r.kind === "hasFeature" && r.patch_supported ? "condition" : r.kind === "getValue" ? "call" : undefined,
  };
}

const BLOCKER_SIGNAL: Record<string, { label: string; pointsTo: EvidenceSignal["pointsTo"]; weight: EvidenceSignal["weight"] }> = {
  segment_rule: { label: "A segment has its own rule", pointsTo: "active", weight: "strong" },
  identity_override: { label: "An identity override exists", pointsTo: "active", weight: "strong" },
  environment_split: { label: "Environments use different branches", pointsTo: "active", weight: "strong" },
  prerequisite: { label: "Another flag depends on it", pointsTo: "active", weight: "strong" },
  protected_kind: { label: "Permanent, archived or multivariate flag", pointsTo: "active", weight: "strong" },
  remote_config: { label: "Carries a remote configuration value", pointsTo: "active", weight: "weak" },
  intent_mismatch: { label: "Owner marker disagrees with the defaults", pointsTo: "neutral", weight: "strong" },
  no_retirement_signal: { label: "No retirement signal", pointsTo: "neutral", weight: "weak" },
  unsupported_use: { label: "A possible lookup needs inspection", pointsTo: "neutral", weight: "strong" },
  unknown_context: { label: "Flagsmith configuration is incomplete", pointsTo: "neutral", weight: "strong" },
  missing_environment: { label: "Missing in an expected environment", pointsTo: "neutral", weight: "strong" },
  coverage_gap: { label: "Source coverage is incomplete", pointsTo: "neutral", weight: "strong" },
  overlap: { label: "Nested conditionals need a manual edit", pointsTo: "neutral", weight: "weak" },
};
const cite = (ids: string[]) => (ids.length ? ` (evidence ${ids.join(", ")})` : "");

/**
 * Evidence signals for the dashboard's evidence view, derived from the backend's
 * blockers and evidence records. "no_references" is omitted here because the
 * dashboard derives the same fact from the reference list itself.
 */
export function deriveSignals(f: PaFinding): EvidenceSignal[] {
  const out: EvidenceSignal[] = [];
  const intent = f.evidence.find((e) => e.id.startsWith("M") && /cleanup intent/i.test(e.text));
  if (intent) out.push({ label: "Owner marked the flag for cleanup", detail: intent.text + cite([intent.id]), pointsTo: "stale", weight: "strong" });
  if (f.proposal_available) out.push({ label: "Retirement signal and matching defaults", detail: f.evidence_summary, pointsTo: "stale", weight: "strong" });
  for (const b of f.blockers) {
    if (b.code === "no_references") continue;
    const m = BLOCKER_SIGNAL[b.code] ?? { label: b.code.replace(/_/g, " "), pointsTo: "neutral" as const, weight: "weak" as const };
    out.push({ label: m.label, detail: b.text + cite(b.citations), pointsTo: m.pointsTo, weight: m.weight });
  }
  return out;
}

export function mapBrief(b: PaBrief): NonNullable<FindingDetail["explanation"]> {
  return { mode: b.mode, note: b.note, summary: b.summary, reasoning: b.reasoning, reviewChecks: b.review_checks };
}

/** Same enabled state in every environment → that state; otherwise null (the per-environment table shows the split). */
export function overallEnabled(envs: PaFinding["environments"]): boolean | null {
  const values = envs.map((e) => e.enabled);
  if (!values.length || values.some((v) => v === null)) return null;
  return values.every((v) => v === values[0]) ? values[0] : null;
}

const NO_HISTORY =
  "Flagsmith evaluation history and flag creation dates are not read by the backend, so they are shown as unknown, not as \"never evaluated\".";

export function mapFindingDetail(scan: PaScan, f: PaFinding, brief: PaBrief | null, latestProposalId: string | null): FindingDetail {
  const references = f.references.map(mapReference);
  const possible = f.possible_reference_count;
  return {
    ...mapFindingSummary(scan.scan_id, f),
    rationale: f.evidence_summary,
    evidenceSummary:
      `${f.reference_count} definite reference${f.reference_count === 1 ? "" : "s"}` +
      (possible ? `, ${possible} possible` : "") +
      ` · ${f.blockers.length} blocker${f.blockers.length === 1 ? "" : "s"}` +
      ` · ${f.environments.length} environment${f.environments.length === 1 ? "" : "s"} checked`,
    signals: deriveSignals(f),
    references,
    flagsmith: { enabled: overallEnabled(f.environments), lastEvaluatedAt: null, createdAt: null, description: null },
    limitations: [
      ...f.limitations,
      NO_HISTORY,
      // The backend counts files of unsupported types (YAML, JSON, Markdown, assets…) but reports no gap
      // for them. Say so, so "no references" is never read as "inspected everywhere".
      ...(scan.coverage.ignored_files > 0
        ? [`${scan.coverage.ignored_files} file${scan.coverage.ignored_files === 1 ? "" : "s"} of unsupported types (for example configuration, documentation or assets) were not inspected, so flag keys there would not be found.`]
        : []),
    ],
    latestProposalId,
    scanCoverage: {
      complete: scan.coverage.gaps.length === 0,
      unresolvedReferences: possible,
      evaluationWindowDays: null, // no evaluation data is read
      environmentsChecked: f.environments.map((e) => e.name),
    },
    proposalAvailable: f.proposal_available,
    blockers: f.blockers,
    evidenceRecords: f.evidence,
    explanation: brief ? mapBrief(brief) : undefined,
    environments: f.environments.map((e) => ({
      name: e.name,
      enabled: e.enabled,
      segmentOverrides: e.segment_overrides,
      identityOverrides: e.identity_overrides,
      prerequisites: e.prerequisites,
      rules: e.rules,
    })),
    branchComparison: f.branch_comparison
      ? {
          assumption: f.branch_comparison.assumption,
          reference: f.branch_comparison.reference,
          hypotheticalKeepEnabled: f.branch_comparison.hypothetical_keep_enabled,
          cases: f.branch_comparison.cases.map((c) => ({
            environment: c.environment,
            audience: c.audience,
            citation: c.citation,
            configuredExpression: c.configured_expression,
            proposedExpression: c.proposed_expression,
            branchChanges: c.branch_changes,
          })),
        }
      : null,
  };
}

// ---------------------------------------------------------------- proposals

export interface ReviewState {
  status: ProposalStatus;
  includedFiles: string[] | null;
  createdAt: string;
  decidedAt: string | null;
  decisionReason: string | null;
  pullRequest: PullRequestInfo | null;
  validatedAt: string | null;
}

const onOff = (v: boolean) => (v ? "ON" : "OFF");

export function prTitle(p: PaProposal): string {
  return `chore(flags): remove ${p.flag_key} (keep ${onOff(p.keep_enabled)} branch)`;
}

export function prBody(p: PaProposal, scan: PaScan): string {
  const lines = [
    `Removes the \`${p.flag_key}\` feature flag check and keeps the **${onOff(p.keep_enabled)}** branch.`,
    "",
    `**Why:** ${p.brief.summary}`,
    "",
    "**Evidence cited by FlagJanitor:**",
    ...p.brief.reasoning.map((r) => `- [${r.citation}] ${r.text}`),
    "",
    "**Before merging:**",
    ...p.brief.review_checks.map((c) => `- [ ] ${c}`),
    "",
    `Explanation mode: ${p.brief.mode === "llm_grounded" ? "model-selected citations (grounded)" : "deterministic (no model)"}.`,
    `Base revision: \`${p.base_revision}\` · Repository: ${scan.repository.github ?? scan.repository.id}`,
    `FlagJanitor proposal: \`${p.proposal_id}\` · Evidence digest: \`${p.evidence_digest.slice(0, 16)}…\``,
    "",
    "Opened after explicit human approval in FlagJanitor. The flag itself was not changed in Flagsmith.",
  ];
  return lines.join("\n");
}

export function mapProposal(p: PaProposal, scan: PaScan, review: ReviewState, finding: PaFinding | null): CleanupProposal {
  // Source sites the backend edits in this exact file (its patchable references there).
  const refsByFile = (path: string) =>
    (finding?.references ?? []).filter((r) => r.file === path && r.patch_supported).map((r) => r.evidence_id);
  return {
    id: p.proposal_id,
    findingId: findingIdOf(scan.scan_id, p.flag_key),
    flagKey: p.flag_key,
    status: review.status,
    revision: 1, // the backend has no revision endpoint
    summary: p.brief.summary,
    files: p.changes.map((c) => ({
      path: c.path,
      changeType: "modified",
      explanation: `Keeps the ${onOff(p.keep_enabled)} branch${refsByFile(c.path).length ? ` at the cited source sites (${refsByFile(c.path).join(", ")})` : ""}. Syntax-checked by the backend.`,
      diff: c.diff,
      beforeBlobSha: c.before_blob_sha,
      afterBlobSha: c.after_blob_sha,
    })),
    includedFiles: review.includedFiles,
    suggestedPrTitle: prTitle(p),
    suggestedPrBody: prBody(p, scan),
    createdAt: review.createdAt,
    decidedAt: review.decidedAt,
    decisionReason: review.decisionReason,
    pullRequest: review.pullRequest,
    provenance: {
      backendProposalId: p.proposal_id,
      scanId: scan.scan_id,
      baseRevision: p.base_revision,
      evidenceDigest: p.evidence_digest,
      keepEnabled: p.keep_enabled,
      dataSource: dataSourceOf(scan.mode),
      validatedAt: review.validatedAt,
      explanationMode: p.brief.mode,
    },
  };
}

// ---------------------------------------------------------------- connections

export interface Selection {
  mode: "demo" | "live";
  repository: PaConnections["repositories"][number];
}

/** Picks what to scan: explicit configuration first, else live when available, else the fixture. */
export function selectTarget(c: PaConnections, wantMode: "demo" | "live" | null, wantRepo: string | null): Selection | { error: string } {
  const mode = wantMode ?? (c.modes.includes("live") && c.repositories.some((r) => r.id !== "demo") ? "live" : "demo");
  if (!c.modes.includes(mode)) return { error: `The backend does not offer "${mode}" mode. Configure Flagsmith on the backend or set FLAGJANITOR_BACKEND_MODE=demo.` };
  const candidates = c.repositories.filter((r) => (mode === "demo" ? r.id === "demo" : r.id !== "demo"));
  const repository = wantRepo ? candidates.find((r) => r.id === wantRepo) : candidates[0];
  if (!repository) return { error: wantRepo ? `Repository "${wantRepo}" is not configured on the backend for ${mode} mode.` : `No repository is configured on the backend for ${mode} mode.` };
  return { mode, repository };
}

export function mapConnections(
  c: PaConnections,
  sel: Selection,
  flagsmith: { projects: PaNamed[]; environments: PaNamed[] } | { error: string },
  githubWriteConfigured: boolean,
): ConnectionStatus {
  const repo = sel.repository;
  const fixture = sel.mode === "demo";
  return {
    github: {
      status: "connected",
      repoFullName: repo.github ?? (fixture ? "Backend fixture (Parcel Shop)" : `Local checkout: ${repo.id}`),
      defaultBranch: repo.ref,
      repoUrl: repo.github ? `https://github.com/${repo.github}` : null,
      connectedAt: null,
    },
    flagsmith:
      "error" in flagsmith
        ? { status: "error", projectName: null, environmentName: null, connectedAt: null, error: flagsmith.error }
        : {
            status: flagsmith.projects.length ? "connected" : "error",
            projectName: flagsmith.projects[0]?.name ?? null,
            environmentName: flagsmith.environments.map((e) => e.name).join(" + ") || null,
            connectedAt: null,
            error: flagsmith.projects.length ? undefined : "The backend returned no Flagsmith project.",
          },
    capabilities: {
      proposalRevisions: false,
      pullRequests: fixture ? "fixture" : !repo.github ? "no_github" : githubWriteConfigured ? "available" : "unconfigured",
    },
    backend: { mode: sel.mode, repositoryId: repo.id, modelConfigured: c.model_configured },
  };
}

// ---------------------------------------------------------------- activity

const EVENT_TYPE: Record<string, ActivityType> = {
  scan_started: "scan_started",
  scan_completed: "scan_completed",
  list_flags: "flags_listed",
  scan_repository: "repository_scanned",
  inspect_flag_references: "flag_inspected",
  proposal_blocked: "proposal_blocked",
  proposal_generated: "proposal_created",
  proposal_revalidated: "proposal_revalidated",
  proposal_invalidated: "proposal_invalidated",
};

/** Backend scan events → activity events. Unknown actions are kept, labelled by their raw name. */
export function mapEvents(scanId: string, events: PaEvent[]): ActivityEvent[] {
  return events.flatMap((e, i) => {
    const type = EVENT_TYPE[e.action];
    if (!type) return [];
    // Flag-scoped events carry "<flag>" or "<flag> / <proposal prefix>" as detail.
    const flagScoped = ["flag_inspected", "proposal_blocked", "proposal_created", "proposal_revalidated", "proposal_invalidated"].includes(type);
    const flagKey = flagScoped ? e.detail.split(" / ")[0] : undefined;
    const message =
      type === "scan_started" ? `Backend scan started (${e.detail}).`
      : type === "scan_completed" ? `Backend scan completed: ${e.detail}.`
      : type === "flags_listed" ? `Flagsmith read: ${e.detail}.`
      : type === "repository_scanned" ? `Repository read: ${e.detail}.`
      : type === "flag_inspected" ? `References and evidence inspected for ${flagKey}.`
      : type === "proposal_blocked" ? `Cleanup withheld for ${flagKey}: the backend found blockers.`
      : type === "proposal_created" ? `Cleanup proposal generated for ${flagKey}.`
      : type === "proposal_revalidated" ? `Evidence for ${flagKey} rechecked before the pull request: unchanged.`
      : `Evidence for ${flagKey} changed since the proposal; a fresh scan is needed.`;
    return [{
      id: `${scanId}:${i}`,
      type,
      message,
      actor: "FlagJanitor backend",
      createdAt: e.time,
      meta: { scanId, ...(flagKey ? { flagKey, findingId: findingIdOf(scanId, flagKey) } : {}) },
    }];
  });
}
