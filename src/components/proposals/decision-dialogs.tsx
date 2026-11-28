"use client";

import { useId, useState } from "react";
import { api, apiMode, toApiError, type ApiError } from "@/lib/api";
import type { CleanupProposal } from "@/types";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ErrorState } from "@/components/ui/states";

/** Shared request state for a dialog action. */
function useAction<T>(run: () => Promise<T>, onDone: (result: T) => void) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const submit = () => {
    if (pending) return;
    setPending(true);
    setError(null);
    run()
      .then(onDone, (err: unknown) => setError(toApiError(err)))
      .finally(() => setPending(false));
  };
  return { pending, error, submit, reset: () => setError(null) };
}

function FileList({ title, paths, empty }: { title: string; paths: string[]; empty: string }) {
  return (
    <div>
      <p className="mb-1 text-xs font-medium text-muted">{title}</p>
      {paths.length === 0 ? (
        <p className="text-xs text-subtle">{empty}</p>
      ) : (
        <ul className="space-y-0.5 rounded-md border border-line bg-canvas px-3 py-2">
          {paths.map((p) => (
            <li key={p} className="truncate font-mono text-xs text-fg" title={p}>{p}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ApproveDialog({
  open,
  onClose,
  proposal,
  included,
  excluded,
  onApproved,
}: {
  open: boolean;
  onClose: () => void;
  proposal: CleanupProposal;
  included: string[];
  excluded: string[];
  onApproved: (p: CleanupProposal) => void;
}) {
  const action = useAction(
    () => api.decideProposal(proposal.id, { decision: "approve", includedFiles: included }),
    onApproved,
  );
  const close = () => {
    action.reset();
    onClose();
  };
  return (
    <Dialog
      open={open}
      onClose={close}
      busy={action.pending}
      title="Approve this cleanup proposal?"
      description={
        <>
          You are approving <strong className="text-fg">{included.length}</strong> of {proposal.files.length} file
          changes for <span className="font-mono text-fg">{proposal.flagKey}</span>.
        </>
      }
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={action.pending}>Cancel</Button>
          <Button variant="primary" onClick={action.submit} loading={action.pending} disabled={included.length === 0}>
            Approve {included.length} file{included.length === 1 ? "" : "s"}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <FileList title="Included in the cleanup" paths={included} empty="No files included." />
        {excluded.length > 0 && <FileList title="Excluded (will not be part of the cleanup)" paths={excluded} empty="" />}
        <ul className="list-disc space-y-1 pl-5 text-xs text-muted">
          <li>Approval records your decision only. No repository file is changed.</li>
          <li>The flag is not archived or changed in Flagsmith.</li>
          <li>No pull request is created. Opening one is a separate, explicit step.</li>
        </ul>
        {action.error && <ErrorState title="Approval failed" error={action.error} />}
      </div>
    </Dialog>
  );
}

export function RejectDialog({
  open,
  onClose,
  proposal,
  onRejected,
}: {
  open: boolean;
  onClose: () => void;
  proposal: CleanupProposal;
  onRejected: (p: CleanupProposal) => void;
}) {
  const [reason, setReason] = useState("");
  const id = useId();
  const action = useAction(
    () => api.decideProposal(proposal.id, { decision: "reject", reason: reason.trim() || undefined }),
    onRejected,
  );
  const close = () => {
    action.reset();
    onClose();
  };
  return (
    <Dialog
      open={open}
      onClose={close}
      busy={action.pending}
      tone="danger"
      title="Reject this cleanup proposal?"
      description={
        <>
          The proposal for <span className="font-mono text-fg">{proposal.flagKey}</span> will be marked as rejected.
          Nothing in the repository or Flagsmith changes.
        </>
      }
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={action.pending}>Cancel</Button>
          <Button variant="danger" onClick={action.submit} loading={action.pending}>Reject proposal</Button>
        </>
      }
    >
      <div className="space-y-3">
        <div>
          <label htmlFor={id} className="mb-1 block text-xs font-medium text-muted">
            Reason <span className="text-subtle">(optional, recorded in the activity log)</span>
          </label>
          <textarea
            id={id}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={500}
            rows={3}
            placeholder="e.g. Still used by the mobile app"
            className="w-full rounded-md border border-line-strong bg-canvas px-3 py-2 text-sm text-fg placeholder:text-subtle focus-visible:border-accent"
          />
        </div>
        {action.error && <ErrorState title="Rejection failed" error={action.error} />}
      </div>
    </Dialog>
  );
}

const MIN_NOTE = 5;

export function RevisionDialog({
  open,
  onClose,
  proposal,
  excluded,
  includedCount,
  onRevised,
}: {
  open: boolean;
  onClose: () => void;
  proposal: CleanupProposal;
  excluded: string[];
  includedCount: number;
  onRevised: (p: CleanupProposal) => void;
}) {
  const [note, setNote] = useState("");
  const id = useId();
  const tooShort = note.trim().length < MIN_NOTE;
  const action = useAction(
    () => api.requestRevision(proposal.id, { note: note.trim(), excludedFiles: excluded }),
    onRevised,
  );
  const close = () => {
    action.reset();
    onClose();
  };
  return (
    <Dialog
      open={open}
      onClose={close}
      busy={action.pending}
      title="Request a revised proposal"
      description="Describe what should change. Your note and any excluded files are sent to the backend, which produces a new revision for you to review."
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={action.pending}>Cancel</Button>
          <Button
            variant="primary"
            onClick={action.submit}
            loading={action.pending}
            disabled={tooShort || includedCount === 0}
          >
            Send revision request
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div>
          <label htmlFor={id} className="mb-1 block text-xs font-medium text-muted">Revision instructions (required)</label>
          <textarea
            id={id}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={1000}
            rows={4}
            placeholder="e.g. Keep the SearchBox placeholder change out of this cleanup"
            className="w-full rounded-md border border-line-strong bg-canvas px-3 py-2 text-sm text-fg placeholder:text-subtle focus-visible:border-accent"
          />
          {tooShort && note.length > 0 && <p className="mt-1 text-xs text-stale">Please write at least {MIN_NOTE} characters.</p>}
        </div>
        <FileList
          title="Files you excluded (sent with the request)"
          paths={excluded}
          empty="None. All files remain in scope."
        />
        {includedCount === 0 && (
          <p className="text-xs text-stale">At least one file must stay included for a revision.</p>
        )}
        <p className="text-xs text-subtle">
          {apiMode === "mock"
            ? "Demo mode: the mock backend cannot rewrite code. The new revision will only drop the excluded files and record your note."
            : "Only the backend can regenerate code. Check the new revision to see whether your request was applied."}
        </p>
        {action.error && <ErrorState title="Revision request failed" error={action.error} />}
      </div>
    </Dialog>
  );
}
