/**
 * Server-only configuration for the dashboard's backend-for-frontend layer.
 *
 * These variables are read on the Next.js server and are NEVER exposed to the
 * browser (no NEXT_PUBLIC_ prefix, and nothing under src/server is imported by
 * client code; ESLint enforces that).
 */
function loopbackOrHttps(raw: string, name: string): string {
  const url = new URL(raw);
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) {
    throw new Error(`${name} must use HTTPS, or HTTP on loopback.`);
  }
  return url.toString().replace(/\/+$/, "");
}

export interface ServerConfig {
  /** Person A's backend base URL, without /v1. */
  backendUrl: string;
  /** Bearer token shared with Person A's backend (FLAGJANITOR_API_TOKEN). Optional on loopback. */
  backendToken: string | null;
  /** Which backend mode to scan: "demo" = offline fixture, "live" = configured repository + Flagsmith. Null = choose automatically. */
  backendMode: "demo" | "live" | null;
  /** Repository alias to scan (from the backend's GET /v1/connections). Null = choose automatically. */
  backendRepository: string | null;
  /** GitHub token with contents + pull-request write access, for creating PRs. Null = PR creation unavailable. */
  githubWriteToken: string | null;
  /** GitHub API base. Overridable only for tests (HTTPS or loopback). */
  githubApi: string;
}

export function serverConfig(env: Record<string, string | undefined> = process.env): ServerConfig {
  const mode = env.FLAGJANITOR_BACKEND_MODE;
  return {
    backendUrl: loopbackOrHttps(env.FLAGJANITOR_BACKEND_URL || "http://127.0.0.1:4317", "FLAGJANITOR_BACKEND_URL"),
    backendToken: env.FLAGJANITOR_API_TOKEN || null,
    backendMode: mode === "demo" || mode === "live" ? mode : null,
    backendRepository: env.FLAGJANITOR_BACKEND_REPOSITORY || null,
    githubWriteToken: env.GITHUB_WRITE_TOKEN || null,
    githubApi: loopbackOrHttps(env.FLAGJANITOR_GITHUB_API || "https://api.github.com", "FLAGJANITOR_GITHUB_API"),
  };
}
