/**
 * Human guidance for pull-request creation errors.
 *
 * Error codes are PROVISIONAL (API_CONTRACT.md error table + question 18).
 * Unknown codes fall back to the HTTP status. Backend messages are shown, but
 * first passed through `redactSecrets` so a token can never reach the screen
 * even if a backend accidentally echoes one.
 */
import type { ApiError } from "@/lib/api";
import { redactSecrets } from "@/lib/utils/redact";

export interface PrErrorInfo {
  title: string;
  message: string;
  /** What the developer can do about it. */
  hint: string;
  /** Whether trying again (unchanged) might succeed. */
  retryable: boolean;
  /** The PR may already exist: reload the proposal instead of retrying. */
  checkExisting?: boolean;
}

/** Re-exported for existing imports; implementation lives in utils/redact. */
export { redactSecrets };

export function describePrError(error: ApiError): PrErrorInfo {
  const message = redactSecrets(error.message);
  const byCode: Record<string, Omit<PrErrorInfo, "message">> = {
    not_approved: {
      title: "This proposal is not approved",
      hint: "Only approved proposals can become pull requests. Go back to the proposal to review and approve it.",
      retryable: false,
    },
    no_approved_files: {
      title: "No approved files",
      hint: "The approval contains no files. Request a revision or approve again with at least one file.",
      retryable: false,
    },
    already_exists: {
      title: "A pull request already exists",
      hint: "Showing the existing pull request instead of creating another.",
      retryable: false,
      checkExisting: true,
    },
    github_auth_expired: {
      title: "GitHub credentials have expired",
      hint: "Reconnect GitHub on the FlagJanitor backend, then try again.",
      retryable: true,
    },
    github_forbidden: {
      title: "Insufficient GitHub permissions",
      hint: "The connected GitHub account or app cannot push branches or open pull requests in this repository.",
      retryable: false,
    },
    repo_not_found: {
      title: "Repository not found",
      hint: "The repository may have been renamed, deleted, or made inaccessible to the connected account.",
      retryable: false,
    },
    invalid_base_branch: {
      title: "Invalid base branch",
      hint: "The target branch does not exist or is protected against this operation.",
      retryable: false,
    },
    rate_limited: {
      title: "GitHub rate limit reached",
      hint: "Wait a few minutes before trying again.",
      retryable: true,
    },
    github_error: {
      title: "GitHub returned an error",
      hint: "This is usually temporary. Try again.",
      retryable: true,
    },
    validation_error: {
      title: "Some details need fixing",
      hint: "Check the pull request title and description.",
      retryable: false,
    },
    network_error: {
      title: "Could not reach the FlagJanitor backend",
      hint: "Check that the backend is running, then try again.",
      retryable: true,
    },
    fixture_revision: {
      title: "Not a GitHub commit",
      hint: "Proposals from Person A’s offline fixture can be reviewed and approved, but only a scan of a live GitHub repository can become a pull request. Nothing was sent to GitHub.",
      retryable: false,
    },
    no_github_repository: {
      title: "No GitHub repository",
      hint: "The scanned repository is a local checkout. Configure the backend to scan the GitHub repository to open pull requests.",
      retryable: false,
    },
    github_unconfigured: {
      title: "GitHub write access is not configured",
      hint: "Set GITHUB_WRITE_TOKEN on the dashboard server (never in NEXT_PUBLIC_ variables), restart it, and try again.",
      retryable: false,
    },
    stale_proposal: {
      title: "The evidence changed",
      hint: "The code or Flagsmith configuration changed since this proposal was made. Run a new scan and review the new diff.",
      retryable: false,
    },
    content_mismatch: {
      title: "Content check failed",
      hint: "GitHub stored different bytes from the reviewed file, so nothing was committed. Run a new scan.",
      retryable: false,
    },
    scan_expired: {
      title: "The backend scan expired",
      hint: "Person A’s backend keeps scans for one hour. Run a new scan and review the proposal again.",
      retryable: false,
    },
    backend_unreachable: {
      title: "Could not reach Person A’s backend",
      hint: "Start it with npm start in person-a-backend, then try again.",
      retryable: true,
    },
    backend_timeout: {
      title: "Person A’s backend did not answer in time",
      hint: "The pull request may or may not have been created. Reload to check before trying again.",
      retryable: true,
      checkExisting: true,
    },
    timeout: {
      title: "The request timed out",
      hint: "The pull request may or may not have been created. Reload to check before trying again.",
      retryable: true,
      checkExisting: true,
    },
  };

  const known = byCode[error.code];
  if (known) return { ...known, message };

  // Fall back on HTTP status for codes the UI doesn't know yet.
  const byStatus: Record<number, string> = {
    401: "github_auth_expired",
    403: "github_forbidden",
    404: "repo_not_found",
    429: "rate_limited",
    502: "github_error",
    503: "github_error",
  };
  const mapped = byStatus[error.status];
  if (mapped) return { ...byCode[mapped], message };

  return {
    title: "The pull request could not be created",
    message,
    hint: "Try again. If it keeps failing, check the backend logs.",
    retryable: true,
  };
}
