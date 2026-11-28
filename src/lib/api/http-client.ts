/**
 * Real backend client. Talks to Person A's REST API.
 *
 * PROVISIONAL: paths follow the draft in docs/API_CONTRACT.md and are kept
 * in one place (`paths`) so they are easy to change once agreed.
 *
 * This file must never import from src/lib/mock-data.
 */
import type {
  ActivityQuery,
  ApiErrorBody,
  CleanupProposal,
  ConnectionStatus,
  CreatePullRequestRequest,
  ProposalDecisionRequest,
  PullRequestInfo,
  RevisionRequest,
  ScanRun,
} from "@/types";
import type { FlagJanitorApi } from "./contract";
import { ApiError, toApiError } from "./errors";
import { requestTimeoutMs } from "./config";
import { normalizeActivity, normalizeFinding, normalizeFindings } from "./normalize";

const enc = encodeURIComponent;

/** All endpoint paths in one place. Relative to the configured base URL. */
const paths = {
  connections: () => `/connections`,
  scans: () => `/scans`,
  scan: (scanId: string) => `/scans/${enc(scanId)}`,
  latestScan: () => `/scans/latest`,
  findings: (scanId: string) => `/scans/${enc(scanId)}/findings`,
  finding: (findingId: string) => `/findings/${enc(findingId)}`,
  findingProposals: (findingId: string) =>
    `/findings/${enc(findingId)}/proposals`,
  proposal: (proposalId: string) => `/proposals/${enc(proposalId)}`,
  decision: (proposalId: string) => `/proposals/${enc(proposalId)}/decision`,
  revision: (proposalId: string) => `/proposals/${enc(proposalId)}/revision`,
  pullRequest: (proposalId: string) =>
    `/proposals/${enc(proposalId)}/pull-request`,
  activity: () => `/activity`,
};

function isErrorBody(value: unknown): value is ApiErrorBody {
  return (
    typeof value === "object" &&
    value !== null &&
    "error" in value &&
    typeof (value as ApiErrorBody).error?.message === "string"
  );
}

/** User-facing text for an HTTP error the backend sent without an error body. */
export function statusMessage(status: number): string {
  if (status === 401) return "The backend rejected the request: you are not signed in or the session expired (HTTP 401).";
  if (status === 403) return "The backend refused access to this resource (HTTP 403). Check the repository or project permissions.";
  if (status === 404) return "The backend could not find this resource (HTTP 404).";
  if (status === 409) return "The request conflicts with the current state (HTTP 409). Reload to see the latest state.";
  if (status === 429) return "Too many requests (HTTP 429). Wait a minute, then retry.";
  if (status >= 500) return `The backend had an internal error (HTTP ${status}). Retry, or check the backend logs.`;
  return `Request failed with status ${status}.`;
}

export function createHttpClient(baseUrl: string): FlagJanitorApi {
  async function request<T>(
    path: string,
    init: { method?: "GET" | "POST"; body?: unknown; timeoutMs?: number } = {},
  ): Promise<T> {
    if (!baseUrl) {
      throw new ApiError(
        "config_error",
        "Live mode is enabled but NEXT_PUBLIC_FLAGJANITOR_API_URL is not set.",
      );
    }

    let response: Response;
    try {
      response = await fetch(`${baseUrl}${path}`, {
        method: init.method ?? "GET",
        headers: {
          Accept: "application/json",
          ...(init.body !== undefined
            ? { "Content-Type": "application/json" }
            : {}),
        },
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
        // Session cookies only (if the backend uses them). No tokens are
        // ever attached from the frontend.
        credentials: "include",
        cache: "no-store",
        signal: AbortSignal.timeout(init.timeoutMs ?? requestTimeoutMs),
      });
    } catch (err) {
      throw toApiError(err);
    }

    const text = await response.text();
    let data: unknown = null;
    let parsed = true;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        parsed = false;
      }
    }

    if (response.ok && !parsed) {
      throw new ApiError(
        "invalid_response",
        "The backend returned a response that is not valid JSON.",
        response.status,
      );
    }

    if (response.ok && !text) {
      // Every endpoint returns a body; an empty 200 must not be read as "no data".
      throw new ApiError(
        "invalid_response",
        "The backend returned an empty response.",
        response.status,
      );
    }

    if (!response.ok) {
      if (isErrorBody(data)) {
        throw new ApiError(data.error.code, data.error.message, response.status);
      }
      throw new ApiError(
        "http_error",
        statusMessage(response.status),
        response.status,
      );
    }

    return data as T;
  }

  return {
    mode: "live",

    getConnections: () => request<ConnectionStatus>(paths.connections()),

    // Scans may run synchronously on the backend (Person A's does): allow longer than the default.
    startScan: () => request<ScanRun>(paths.scans(), { method: "POST", timeoutMs: 130_000 }),
    getScan: (scanId) => request<ScanRun>(paths.scan(scanId)),
    getLatestScan: async () => {
      try {
        return await request<ScanRun>(paths.latestScan());
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) return null;
        throw err;
      }
    },
    getFindings: async (scanId) => normalizeFindings(await request<unknown>(paths.findings(scanId))),
    // May wait for a model-written brief on the backend.
    getFinding: async (findingId) => normalizeFinding(await request<unknown>(paths.finding(findingId), { timeoutMs: 60_000 })),

    generateProposal: (findingId) =>
      request<CleanupProposal>(paths.findingProposals(findingId), { method: "POST", timeoutMs: 60_000 }),
    getProposal: (proposalId) =>
      request<CleanupProposal>(paths.proposal(proposalId)),
    decideProposal: (proposalId, body: ProposalDecisionRequest) =>
      request<CleanupProposal>(paths.decision(proposalId), {
        method: "POST",
        body,
      }),
    requestRevision: (proposalId, body: RevisionRequest) =>
      request<CleanupProposal>(paths.revision(proposalId), {
        method: "POST",
        body,
      }),

    createPullRequest: (proposalId, body: CreatePullRequestRequest) =>
      request<PullRequestInfo>(paths.pullRequest(proposalId), { method: "POST", body, timeoutMs: 180_000 }),

    getActivity: (query: ActivityQuery = {}) => {
      const params = new URLSearchParams();
      if (query.limit !== undefined) params.set("limit", String(query.limit));
      if (query.before) params.set("before", query.before);
      const qs = params.toString();
      return request<unknown>(`${paths.activity()}${qs ? `?${qs}` : ""}`).then(normalizeActivity);
    },
  };
}
