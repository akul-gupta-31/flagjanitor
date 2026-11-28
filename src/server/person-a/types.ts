/**
 * Wire types of Person A's backend (HTTP contract v1, see PERSON_B_HANDOFF.md and
 * person-a-backend/docs/example-response.json). Transcribed from the backend
 * source (src/service.mjs, src/decision.mjs, src/agent.mjs); snake_case as sent.
 *
 * SERVER ONLY. Nothing under src/server may be imported by browser code.
 */

export interface PaConnections {
  schema_version: number;
  modes: ("demo" | "live")[];
  repositories: { id: string; github: string | null; ref: string; source_root: string }[];
  model_configured: boolean;
}

export interface PaNamed {
  id: number;
  name: string;
}

export interface PaScan {
  scan_id: string;
  status: "completed";
  mode: "demo" | "live";
  project: PaNamed;
  environments: PaNamed[];
  repository: { id: string; github: string | null; ref: string; revision: string; source_root: string };
  started_at: string;
  coverage: {
    scanned_files: number;
    ignored_files: number;
    gaps: string[];
    dynamic_sites: { file: string; line: number; column: number; prefix: string }[];
    text_only_files: string[];
  };
  metrics: { elapsed_ms: number; flags_inspected: number; proposal_candidates: number };
}

export type PaReferenceKind = "hasFeature" | "getValue" | "possible_dynamic" | "unresolved_literal";

export interface PaReference {
  file: string;
  line: number;
  column: number;
  kind: PaReferenceKind;
  prefix?: string;
  evidence_id: string;
  patch_supported: boolean;
}

export interface PaEnvironmentState {
  id: number;
  name: string;
  enabled: boolean | null;
  plain_boolean: boolean | null;
  segment_overrides: number | null;
  identity_overrides: number | null;
  prerequisites: number | null;
  rules: { segment: string; enabled: boolean }[];
}

export interface PaBlocker {
  code: string;
  text: string;
  citations: string[];
}

export interface PaFinding {
  flag_key: string;
  status: "likely_active" | "potentially_stale" | "inconclusive";
  confidence: "high" | "medium" | "low";
  cleanup_risk: "high" | "medium" | "low" | "unknown";
  reference_count: number;
  possible_reference_count: number;
  references: PaReference[];
  environments: PaEnvironmentState[];
  evidence_summary: string;
  evidence: { id: string; text: string }[];
  blockers: PaBlocker[];
  limitations: string[];
  proposal_available: boolean;
  keep_enabled: boolean | null;
  branch_comparison: {
    assumption: string;
    reference: string;
    hypothetical_keep_enabled: boolean;
    cases: {
      environment: string;
      audience: string;
      citation: string;
      configured_expression: string;
      proposed_expression: string;
      branch_changes: boolean;
    }[];
  } | null;
}

export interface PaBrief {
  mode: "llm_grounded" | "deterministic";
  note: string | null;
  action: "propose_cleanup" | "hold_for_review";
  edit: { tool: "keep_branch"; branch: "on" | "off"; sites: string[] } | null;
  summary: string;
  reasoning: { citation: string; text: string }[];
  review_checks: string[];
}

export interface PaInspect {
  finding: PaFinding;
  brief: PaBrief;
}

export interface PaProposal {
  proposal_id: string;
  repository: string;
  base_revision: string;
  flag_key: string;
  keep_enabled: boolean;
  evidence_digest: string;
  requires_human_approval: true;
  changes: { path: string; before_blob_sha: string; after_blob_sha: string; content: string; diff: string }[];
  diff: string;
  brief: PaBrief;
}

export interface PaValidation {
  valid: true;
  proposal_id: string;
  base_revision: string;
  mode: "demo" | "live";
  requires_human_approval: true;
  checked_at: string;
}

export interface PaEvent {
  time: string;
  actor: string;
  action: string;
  detail: string;
}
