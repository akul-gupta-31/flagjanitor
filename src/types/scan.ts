import type { IsoDateString } from "./common";
import type { FindingSummary } from "./finding";

export type ScanState = "queued" | "running" | "completed" | "failed";

export interface ScanRun {
  scanId: string;
  status: ScanState;
  startedAt: IsoDateString;
  completedAt: IsoDateString | null;
  /** 0–100 when the backend can report it, otherwise null. */
  progress: number | null;
  /** Short description of the current step, e.g. "Resolving references". */
  currentStep: string | null;
  /** Commit SHA that was scanned, when known. */
  commitSha: string | null;
  error?: string;
  /**
   * Where the scanned data came from (Person A's backend only):
   * "fixture" = the backend's offline sample repository and invented Flagsmith records,
   * "live" = a configured repository and the real Flagsmith project.
   */
  dataSource?: "fixture" | "live";
  /** Scan details reported by Person A's backend. */
  details?: ScanDetails;
}

export interface ScanDetails {
  projectName: string;
  environments: string[];
  repository: { id: string; github: string | null; ref: string; revision: string; sourceRoot: string };
  coverage: {
    scannedFiles: number;
    ignoredFiles: number;
    gaps: string[];
    dynamicSites: { file: string; line: number; column: number; prefix: string }[];
    textOnlyFiles: string[];
  };
  elapsedMs: number;
  proposalCandidates: number;
}

export interface ScanSummary {
  totalFlags: number;
  likelyActive: number;
  potentiallyStale: number;
  inconclusive: number;
}

export interface FindingsResponse {
  scan: ScanRun;
  summary: ScanSummary;
  findings: FindingSummary[];
}
