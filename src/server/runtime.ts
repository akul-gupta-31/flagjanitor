/** Shared wiring for the /api route handlers. Server only. */
import { redactSecrets } from "@/lib/utils/redact";
import { serverConfig } from "./config";
import { ServiceError } from "./errors";
import { createPersonAClient } from "./person-a/client";
import { createService, type DashboardService } from "./service";
import { store } from "./store";

let cached: DashboardService | null = null;

export function service(): DashboardService {
  if (!cached) {
    const config = serverConfig();
    cached = createService({ client: createPersonAClient({ baseUrl: config.backendUrl, token: config.backendToken }), config, store: store() });
  }
  return cached;
}

const json = (status: number, data: unknown) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });

/** Runs a service call and returns JSON, or {error:{code,message}} with the right status. */
export async function respond<T>(fn: (svc: DashboardService) => Promise<T> | T, okStatus = 200): Promise<Response> {
  try {
    return json(okStatus, await fn(service()));
  } catch (e) {
    if (e instanceof ServiceError) return json(e.status, { error: { code: e.code, message: redactSecrets(e.message) } });
    console.error("[flagjanitor] unexpected API error", e instanceof Error ? e.name : typeof e);
    return json(500, { error: { code: "internal_error", message: "Unexpected server error." } });
  }
}

/** Parses a JSON request body; malformed input becomes a 400. */
export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new ServiceError(400, "invalid_json", "Send a JSON request body.");
  }
}

/** Decodes a route param once; a stray "%" is kept as-is instead of throwing. */
export function param(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}
