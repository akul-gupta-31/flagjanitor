/**
 * Shared primitive types.
 *
 * PROVISIONAL: every type under src/types mirrors the draft API contract in
 * docs/API_CONTRACT.md. Field names may change once the contract with the
 * backend (Person A) is agreed.
 */

/** ISO-8601 timestamp string, e.g. "2026-11-27T14:03:00Z". */
export type IsoDateString = string;

/** Used for both confidence and cleanup risk. */
export type Level = "high" | "medium" | "low";

/**
 * Cleanup risk. Person A's backend reports "unknown" when it cannot assess the
 * risk (e.g. inconclusive findings). It must never be shown as "low".
 */
export type RiskLevel = Level | "unknown";

/** Standard error envelope returned by the backend. */
export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
  };
}
