import type { IsoDateString, Level, RiskLevel } from "./common";

/**
 * Classification of a flag. There is intentionally no "safe to delete"
 * value: the strongest claim FlagJanitor makes is "potentially stale".
 */
export type FlagStatus = "likely_active" | "potentially_stale" | "inconclusive";

export interface FindingSummary {
  id: string;
  flagKey: string;
  status: FlagStatus;
  confidence: Level;
  /** Definite references (literal SDK reads). */
  referenceCount: number;
  cleanupRisk: RiskLevel;
  /** Ambiguous mentions (runtime-built keys, bare literals). Person A's backend only. */
  possibleReferenceCount?: number;
}

export type SignalDirection = "stale" | "active" | "neutral";
export type SignalWeight = "strong" | "weak";

/** One piece of evidence that contributed to the classification. */
export interface EvidenceSignal {
  label: string;
  detail: string;
  pointsTo: SignalDirection;
  /**
   * "weak" for signals that cannot prove staleness on their own,
   * e.g. "disabled in production" or "no recent evaluations".
   */
  weight: SignalWeight;
}

/** How a reference uses the flag. PROVISIONAL (API_CONTRACT.md question 26). */
export type ReferenceContext = "condition" | "call" | "import" | "comment" | "test" | "other";

export interface CodeReference {
  path: string;
  /** Null when the scanner could not determine the line. */
  line: number | null;
  /** One-based column, when the scanner reports it. */
  column?: number;
  /** Source text of the line. Null when the backend returns no source (Person A's does not). */
  snippet: string | null;
  /**
   * "direct": literal key in a supported SDK read. "dynamic": runtime-built key that may
   * match. "unresolved": literal mention outside a supported SDK call. "config": config file.
   */
  kind?: "direct" | "dynamic" | "unresolved" | "config";
  /** Backend evidence ID this reference is cited as (e.g. "R1"). */
  evidenceId?: string;
  /** SDK method the scanner matched (e.g. "hasFeature"). */
  sdkMethod?: string;
  /** Whether the backend can generate a patch for this site. */
  patchSupported?: boolean;
  // PROVISIONAL optional scanner fields (question 26). When absent, the UI
  // shows only what is known (e.g. a file/line map instead of functions).
  /** Enclosing function, component or test name; null = module scope. */
  symbol?: string | null;
  context?: ReferenceContext;
}

/**
 * What the scan covered. PROVISIONAL (question 27). Absent = coverage unknown,
 * which the UI reports as missing evidence rather than assuming completeness.
 */
export interface ScanCoverage {
  /** False if any part of the repository or references could not be checked. */
  complete: boolean;
  /** Paths deliberately or necessarily not scanned (generated code, vendored deps…). */
  skippedPaths?: string[];
  /** References the scanner found but could not resolve to this exact key. */
  unresolvedReferences?: number;
  /** Size of the Flagsmith evaluation window inspected, in days; null = no evaluation data. */
  evaluationWindowDays?: number | null;
  /** Flagsmith environments whose state/evaluations were checked. */
  environmentsChecked?: string[];
}

/** Read-only state of the flag in Flagsmith, as reported by the backend. */
export interface FlagsmithFlagState {
  /** Null when the backend could not determine it. */
  enabled: boolean | null;
  lastEvaluatedAt: IsoDateString | null;
  createdAt: IsoDateString | null;
  description?: string | null;
}

export interface FindingDetail extends FindingSummary {
  /** Why the flag was classified this way. */
  rationale: string;
  evidenceSummary: string;
  signals: EvidenceSignal[];
  references: CodeReference[];
  flagsmith: FlagsmithFlagState;
  /** Things the scanner could not check. Always shown in the UI. */
  limitations: string[];
  /** Most recent cleanup proposal for this finding, if one exists. */
  latestProposalId: string | null;
  /** PROVISIONAL (question 27). */
  scanCoverage?: ScanCoverage;
  // ---- Fields from Person A's backend (absent in demo data) ----
  /** The backend's own gate for generating a proposal. When present it overrides status-based gating. */
  proposalAvailable?: boolean;
  /** Reasons the backend withholds a cleanup, each citing evidence IDs. */
  blockers?: Blocker[];
  /** Evidence records the explanation and blockers cite, by stable ID. */
  evidenceRecords?: EvidenceRecord[];
  /** The backend's review brief, and how it was produced. */
  explanation?: Explanation;
  /** Per-environment Flagsmith configuration. */
  environments?: EnvironmentState[];
  /** What would change for each configured audience if one branch were kept. */
  branchComparison?: BranchComparison | null;
}

export interface EvidenceRecord {
  id: string;
  text: string;
}

export interface Blocker {
  code: string;
  text: string;
  citations: string[];
}

export interface Explanation {
  /**
   * "llm_grounded": a language model chose which evidence to cite and which checks to list;
   * every sentence is still quoted from evidence. "deterministic": fixed rules, no model.
   */
  mode: "llm_grounded" | "deterministic";
  /** Why the backend fell back to deterministic output, if it did. */
  note: string | null;
  summary: string;
  reasoning: { citation: string; text: string }[];
  reviewChecks: string[];
}

export interface EnvironmentState {
  name: string;
  enabled: boolean | null;
  segmentOverrides: number | null;
  identityOverrides: number | null;
  prerequisites: number | null;
  rules: { segment: string; enabled: boolean }[];
}

export interface BranchComparison {
  assumption: string;
  /** Evidence ID of the source site used for the comparison. */
  reference: string;
  hypotheticalKeepEnabled: boolean;
  cases: {
    environment: string;
    audience: string;
    citation: string;
    configuredExpression: string;
    proposedExpression: string;
    branchChanges: boolean;
  }[];
}
