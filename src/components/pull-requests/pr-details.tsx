import { ExternalLink, GitBranch, GitPullRequest, ShieldAlert } from "lucide-react";
import type { ReactNode } from "react";
import { apiMode } from "@/lib/api";
import { formatDateTime } from "@/lib/utils/format";
import type { CleanupProposal, PullRequestInfo } from "@/types";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { DiffStat } from "@/components/proposals/file-diff";

const STATUS_TONE: Record<PullRequestInfo["status"], BadgeTone> = {
  open: "active",
  draft: "neutral",
  merged: "accent",
  closed: "danger",
};

/** Only http(s) URLs from the backend are rendered as links (never javascript: etc.). */
export function safeExternalUrl(url: string | undefined | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
  } catch {
    return null;
  }
}

const missing = <span className="text-subtle">Not provided by the backend</span>;

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-1 py-2.5 sm:grid-cols-[10rem_1fr] sm:gap-4">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="min-w-0 text-sm text-fg">{children}</dd>
    </div>
  );
}

/**
 * The created pull request, exactly as returned by the backend. Optional
 * fields the backend didn't supply are labelled, never inferred.
 */
export function PrDetails({ pr, proposal }: { pr: PullRequestInfo; proposal: CleanupProposal }) {
  const url = safeExternalUrl(pr.url);
  const approved = proposal.includedFiles ?? [];
  const mismatch =
    pr.files !== undefined &&
    (pr.files.length !== approved.length || pr.files.some((f) => !approved.includes(f)));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <GitPullRequest className="size-5 text-active" aria-hidden="true" />
        <p className="text-lg font-semibold text-fg">
          #{pr.number} {pr.title ?? <span className="font-normal text-muted">(title not returned)</span>}
        </p>
        <Badge tone={STATUS_TONE[pr.status]}>{pr.status[0].toUpperCase() + pr.status.slice(1)}</Badge>
        {apiMode === "mock" && <Badge tone="stale">Demo PR, not created on GitHub</Badge>}
      </div>

      {mismatch && (
        <p role="alert" className="flex items-start gap-2 rounded-md border border-danger/40 bg-danger-muted px-3 py-2 text-sm text-fg">
          <ShieldAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden="true" />
          The backend reports files in this pull request that differ from the approved files. Review it on GitHub before doing anything else.
        </p>
      )}

      <dl className="divide-y divide-line">
        <Row label="Repository">{pr.repoFullName ? <span className="font-mono">{pr.repoFullName}</span> : missing}</Row>
        <Row label="Branches">
          <span className="flex flex-wrap items-center gap-2 font-mono text-[13px]">
            <GitBranch className="size-3.5 text-subtle" aria-hidden="true" />
            {pr.baseBranch ?? <span className="font-sans text-subtle">base not provided</span>}
            <span className="text-subtle" aria-label="receives changes from">←</span>
            {pr.branch}
          </span>
        </Row>
        <Row label="Created">{pr.createdAt ? <time dateTime={pr.createdAt}>{formatDateTime(pr.createdAt)}</time> : missing}</Row>
        <Row label="Changes">
          {pr.additions !== undefined && pr.deletions !== undefined ? (
            <DiffStat additions={pr.additions} deletions={pr.deletions} />
          ) : (
            missing
          )}
        </Row>
        <Row label={pr.files ? `Files (${pr.files.length})` : `Approved files (${approved.length})`}>
          {!pr.files && <p className="mb-1 text-xs text-subtle">The backend did not return the PR&apos;s file list; these are the approved files.</p>}
          <ul className="space-y-0.5">
            {(pr.files ?? approved).map((f) => (
              <li key={f} className="truncate font-mono text-[13px]" title={f}>{f}</li>
            ))}
          </ul>
        </Row>
      </dl>

      {url ? (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 rounded-md bg-accent-strong px-4 py-2 text-sm font-medium text-white hover:bg-accent"
        >
          {apiMode === "mock" ? "Open demo link" : "Open on GitHub"}
          <ExternalLink className="size-4" aria-hidden="true" />
        </a>
      ) : (
        <p className="text-sm text-stale">The backend returned no valid link for this pull request.</p>
      )}
      {apiMode === "mock" && url && (
        <p className="text-xs text-subtle">
          Demo mode: this links to the reserved <span className="font-mono">github.example</span> domain. No pull request exists on GitHub.
        </p>
      )}
      <p className="text-xs text-subtle">Creating a pull request does not merge it. Review and merging happen on GitHub.</p>
    </div>
  );
}
