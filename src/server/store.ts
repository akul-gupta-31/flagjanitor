/**
 * Dashboard-side state that Person A's backend deliberately leaves to Person B:
 * which scan is current, the human review of each proposal (approve / reject,
 * included files), pull-request records and human activity events.
 *
 * In memory (like the backend's own scans, which expire after one hour). Kept on
 * globalThis so Next.js dev reloads don't wipe it. A restart clears it; the
 * limitation is documented. Server only.
 */
import type { ActivityEvent } from "@/types";
import type { ReviewState } from "./person-a/map";
import type { PaFinding, PaInspect, PaProposal, PaScan } from "./person-a/types";

export interface ProposalRecord {
  scanId: string;
  flagKey: string;
  repositoryId: string;
  proposal: PaProposal;
  review: ReviewState;
  /** In-flight PR creation, so concurrent retries share one attempt. */
  prInFlight?: Promise<unknown>;
}

export interface Store {
  latestScanId: string | null;
  scans: Map<string, PaScan>;
  findings: Map<string, PaFinding[]>;
  /** In-flight or settled inspections, keyed by findingId: one backend call (and model call) per finding. */
  inspections: Map<string, Promise<PaInspect>>;
  proposals: Map<string, ProposalRecord>;
  /** `${repositoryId}:${flagKey}` → most recent proposal ID. */
  latestProposal: Map<string, string>;
  /** Human and dashboard events (approvals, PR attempts…), newest last. */
  events: ActivityEvent[];
  /** Backend scan events, cached so history survives the backend's 1-hour expiry. */
  backendEvents: Map<string, ActivityEvent[]>;
}

const KEY = Symbol.for("flagjanitor.dashboard.store");
type G = typeof globalThis & { [KEY]?: Store };

export function newStore(): Store {
  return {
    latestScanId: null,
    scans: new Map(),
    findings: new Map(),
    inspections: new Map(),
    proposals: new Map(),
    latestProposal: new Map(),
    events: [],
    backendEvents: new Map(),
  };
}

export function store(): Store {
  const g = globalThis as G;
  return (g[KEY] ??= newStore());
}
