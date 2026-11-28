/**
 * Server-to-server client for Person A's backend (HTTP contract v1).
 *
 * - Runs only on the Next.js server: the backend rejects browser-origin requests
 *   and the bearer token must never reach the browser.
 * - Errors keep the backend's own code and message ({error:{code,message,details}}).
 * - There is no fallback to demo data: if the backend fails, the caller gets the error.
 */
import { ServiceError } from "../errors";
import type { PaConnections, PaEvent, PaInspect, PaNamed, PaProposal, PaScan, PaFinding, PaValidation } from "./types";

type Fetch = typeof fetch;

export interface PersonAClient {
  connections(): Promise<PaConnections>;
  projects(mode: "demo" | "live"): Promise<PaNamed[]>;
  environments(mode: "demo" | "live"): Promise<PaNamed[]>;
  startScan(mode: "demo" | "live", repository: string): Promise<PaScan>;
  scan(scanId: string): Promise<PaScan>;
  findings(scanId: string): Promise<PaFinding[]>;
  inspect(scanId: string, flagKey: string): Promise<PaInspect>;
  propose(scanId: string, flagKey: string): Promise<PaProposal>;
  validate(scanId: string, proposalId: string): Promise<PaValidation>;
  events(scanId: string): Promise<PaEvent[]>;
}

const enc = encodeURIComponent;

export function createPersonAClient(opts: { baseUrl: string; token: string | null; fetcher?: Fetch }): PersonAClient {
  const fetcher = opts.fetcher ?? fetch;

  async function call<T>(path: string, init: { method?: "GET" | "POST"; body?: unknown; timeoutMs?: number } = {}): Promise<T> {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
    if (init.body !== undefined) headers["Content-Type"] = "application/json";
    let res: Response;
    try {
      res = await fetcher(`${opts.baseUrl}/v1${path}`, {
        method: init.method ?? "GET",
        headers,
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(init.timeoutMs ?? 30_000),
      });
    } catch (err) {
      const timedOut = err instanceof DOMException && err.name === "TimeoutError";
      throw new ServiceError(
        timedOut ? 504 : 502,
        timedOut ? "backend_timeout" : "backend_unreachable",
        timedOut
          ? "Person A's backend did not answer in time."
          : `Person A's backend is not reachable at ${opts.baseUrl}. Start it with "npm start" in person-a-backend.`,
      );
    }
    const text = await res.text();
    let data: unknown = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      throw new ServiceError(502, "backend_invalid_json", "Person A's backend returned a response that is not JSON.");
    }
    if (!res.ok) {
      const e = (data as { error?: { code?: unknown; message?: unknown; details?: unknown } } | null)?.error;
      if (e && typeof e.code === "string" && typeof e.message === "string") {
        throw new ServiceError(res.status, e.code, e.message, e.details);
      }
      throw new ServiceError(res.status, "backend_http_error", `Person A's backend returned HTTP ${res.status}.`);
    }
    if (data === null) throw new ServiceError(502, "backend_empty", "Person A's backend returned an empty response.");
    return data as T;
  }

  return {
    connections: () => call<PaConnections>("/connections"),
    projects: async (mode) => (await call<{ projects: PaNamed[] }>(`/projects?mode=${mode}`)).projects,
    environments: async (mode) => (await call<{ environments: PaNamed[] }>(`/environments?mode=${mode}`)).environments,
    // Scans run synchronously on the backend; a live repository can take a while.
    startScan: (mode, repository) => call<PaScan>("/scans", { method: "POST", body: { mode, repository }, timeoutMs: 120_000 }),
    scan: (scanId) => call<PaScan>(`/scans/${enc(scanId)}`),
    findings: async (scanId) => (await call<{ findings: PaFinding[] }>(`/scans/${enc(scanId)}/findings`)).findings,
    // May call the configured model (12 s budget on the backend).
    inspect: (scanId, flagKey) => call<PaInspect>(`/scans/${enc(scanId)}/findings/${enc(flagKey)}`, { timeoutMs: 45_000 }),
    propose: (scanId, flagKey) => call<PaProposal>(`/scans/${enc(scanId)}/findings/${enc(flagKey)}/proposal`, { method: "POST", timeoutMs: 45_000 }),
    validate: (scanId, proposalId) => call<PaValidation>(`/scans/${enc(scanId)}/proposals/${enc(proposalId)}/validate`, { method: "POST", timeoutMs: 120_000 }),
    events: async (scanId) => (await call<{ events: PaEvent[] }>(`/scans/${enc(scanId)}/events`)).events,
  };
}
