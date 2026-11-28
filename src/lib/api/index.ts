/**
 * Entry point for all backend access. UI code imports from here only:
 *
 *   import { api } from "@/lib/api";
 *   const status = await api.getConnections();
 *
 * The implementation is chosen once, at build time, from
 * NEXT_PUBLIC_FLAGJANITOR_API_MODE ("mock" by default, or "live").
 */
import { apiBaseUrl, apiMode } from "./config";
import type { FlagJanitorApi } from "./contract";
import { createHttpClient } from "./http-client";
import { createMockClient, resetMockState } from "./mock-client";

export const api: FlagJanitorApi =
  apiMode === "live" ? createHttpClient(apiBaseUrl) : createMockClient();

/** Only defined in mock mode. Clears demo state for a fresh walkthrough. */
export const resetDemoData: (() => void) | undefined =
  apiMode === "mock" ? resetMockState : undefined;

export { ApiError, toApiError } from "./errors";
export type { ApiMode, FlagJanitorApi } from "./contract";
export { apiMode, apiBaseUrl } from "./config";
