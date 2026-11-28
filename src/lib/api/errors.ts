/** Normalised error thrown by every API client implementation. */
export class ApiError extends Error {
  readonly code: string;
  /** HTTP status, or 0 for network/timeout/config errors. */
  readonly status: number;

  constructor(code: string, message: string, status = 0) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
  }
}

export function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  if (err instanceof DOMException && err.name === "TimeoutError") {
    return new ApiError("timeout", "The request timed out. Please try again.");
  }
  if (err instanceof DOMException && err.name === "AbortError") {
    return new ApiError("aborted", "The request was cancelled.");
  }
  if (err instanceof TypeError) {
    // fetch() throws TypeError for network failures (offline, CORS, DNS).
    return new ApiError(
      "network_error",
      "Could not reach the FlagJanitor backend. Check that it is running.",
    );
  }
  const message = err instanceof Error ? err.message : "Unexpected error.";
  return new ApiError("unknown_error", message);
}
