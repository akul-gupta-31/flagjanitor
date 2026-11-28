import type { IsoDateString } from "./common";

export type ConnectionState = "connected" | "not_connected" | "error";

export interface GitHubConnection {
  status: ConnectionState;
  /** "owner/repo". Null when not connected. */
  repoFullName: string | null;
  defaultBranch: string | null;
  /** Link to the repository on GitHub, for display only. */
  repoUrl: string | null;
  connectedAt: IsoDateString | null;
  /** Human-readable reason when status is "error". */
  error?: string;
}

export interface FlagsmithConnection {
  status: ConnectionState;
  projectName: string | null;
  environmentName: string | null;
  connectedAt: IsoDateString | null;
  error?: string;
}

/**
 * Display-only connection status. Never contains tokens or credentials:
 * those stay on the backend.
 */
export interface ConnectionStatus {
  github: GitHubConnection;
  flagsmith: FlagsmithConnection;
  /** What this deployment can actually do. Absent = everything in the UI is available (demo mode). */
  capabilities?: Capabilities;
  /** Person A's backend, when the dashboard is connected to it. */
  backend?: { mode: "demo" | "live"; repositoryId: string; modelConfigured: boolean };
}

export interface Capabilities {
  /** Whether "Request revision" can produce a new revision. Person A's backend has no revision endpoint. */
  proposalRevisions: boolean;
  /**
   * "available": GitHub write access is configured server-side.
   * "unconfigured": a live repository, but no GitHub write credentials on the dashboard server.
   * "fixture": the backend is scanning its offline fixture, which cannot be a PR base.
   * "no_github": the repository is a local checkout without a GitHub remote.
   */
  pullRequests: "available" | "unconfigured" | "fixture" | "no_github";
}
