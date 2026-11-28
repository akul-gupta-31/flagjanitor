import type { ApiMode } from "./contract";

/**
 * Public runtime configuration.
 *
 * Only non-secret values belong here. NEXT_PUBLIC_* variables are inlined
 * into the browser bundle at build time, so GitHub/Flagsmith tokens must
 * NEVER be configured through them. Credentials live on the backend only.
 *
 * Note: Next.js only inlines direct `process.env.NEXT_PUBLIC_X` references,
 * so each variable is read explicitly.
 */
const rawMode = process.env.NEXT_PUBLIC_FLAGJANITOR_API_MODE;
const rawBaseUrl = process.env.NEXT_PUBLIC_FLAGJANITOR_API_URL;

/** Mock mode is the default until the backend is available. */
export const apiMode: ApiMode = rawMode === "live" ? "live" : "mock";

/**
 * Base URL of the dashboard API. Defaults to "/api": the dashboard's own server
 * routes, which call Person A's backend server-side (its token never reaches the
 * browser). An absolute URL is still accepted for the local test stubs.
 */
export const apiBaseUrl: string = (rawBaseUrl || "/api").replace(/\/+$/, "");

export const requestTimeoutMs = 30_000;
