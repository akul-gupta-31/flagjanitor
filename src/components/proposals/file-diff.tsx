"use client";

import { ChevronDown, ChevronRight, FileCode2, FileX2, TriangleAlert } from "lucide-react";
import { useId, useState } from "react";
import type { DiffHunk, DiffLine, FileDiff as FileDiffModel } from "@/lib/diff/diff";
import { supportsHighlight, tokenize, type TokenKind } from "@/lib/diff/highlight";
import { cn } from "@/lib/utils/cn";
import type { ProposedFileChange } from "@/types";
import { Badge } from "@/components/ui/badge";

const TOKEN_CLASS: Record<TokenKind, string> = {
  plain: "",
  keyword: "text-[#c4b5fd]",
  string: "text-[#fcd9a8]",
  comment: "text-subtle italic",
  number: "text-accent",
};

const ROW: Record<DiffLine["kind"], { row: string; gutter: string; marker: string; sign: string; sr: string }> = {
  add: { row: "bg-diff-add/70", gutter: "bg-diff-add text-diff-add-fg/70", marker: "text-diff-add-fg", sign: "+", sr: "Added line" },
  del: { row: "bg-diff-del/70", gutter: "bg-diff-del text-diff-del-fg/70", marker: "text-diff-del-fg", sign: "−", sr: "Removed line" },
  context: { row: "", gutter: "text-subtle", marker: "text-subtle", sign: " ", sr: "Unchanged line" },
};

function Code({ text, highlight }: { text: string; highlight: boolean }) {
  if (!highlight || text === "") return <>{text || " "}</>;
  return (
    <>
      {tokenize(text).map((t, i) => (
        <span key={i} className={TOKEN_CLASS[t.kind]}>{t.text}</span>
      ))}
    </>
  );
}

export function DiffStat({ additions, deletions }: { additions: number; deletions: number }) {
  return (
    <span className="inline-flex items-center gap-2 font-mono text-xs tabular-nums">
      <span className="text-diff-add-fg">+{additions}</span>
      <span className="text-diff-del-fg">−{deletions}</span>
    </span>
  );
}

/** One file of a proposal: header with include control, the reason, and the diff body. */
export function FileDiff({
  change,
  diff,
  anchorId,
  included,
  onIncludedChange,
}: {
  change: ProposedFileChange;
  diff: FileDiffModel;
  anchorId: string;
  included: boolean;
  /** Omit for a read-only view (decided proposals). */
  onIncludedChange?: (included: boolean) => void;
}) {
  const [expanded, setExpanded] = useState(true);
  const bodyId = useId();
  const checkboxId = useId();
  const highlight = supportsHighlight(change.path);
  const deleted = change.changeType === "deleted";

  return (
    <section
      id={anchorId}
      aria-label={`Changes to ${change.path}`}
      data-included={included}
      className={cn(
        "scroll-mt-4 overflow-hidden rounded-lg border bg-surface",
        included ? "border-line" : "border-dashed border-line-strong",
      )}
    >
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line bg-surface-raised px-3 py-2">
        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          aria-expanded={expanded}
          aria-controls={bodyId}
          aria-label={expanded ? `Collapse ${change.path}` : `Expand ${change.path}`}
          className="rounded p-0.5 text-subtle hover:bg-surface-hover hover:text-fg"
        >
          {expanded ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
        </button>
        {deleted ? (
          <FileX2 className="size-4 shrink-0 text-diff-del-fg" aria-hidden="true" />
        ) : (
          <FileCode2 className="size-4 shrink-0 text-subtle" aria-hidden="true" />
        )}
        <h3 className={cn("min-w-0 flex-1 truncate font-mono text-[13px]", included ? "text-fg" : "text-muted line-through decoration-subtle")} title={change.path}>
          {change.path}
        </h3>
        <Badge tone={deleted ? "danger" : "neutral"}>{deleted ? "File deleted" : "Modified"}</Badge>
        {diff.kind === "ok" && <DiffStat additions={diff.additions} deletions={diff.deletions} />}
        {onIncludedChange ? (
          <label htmlFor={checkboxId} className="flex cursor-pointer items-center gap-1.5 rounded-md border border-line-strong px-2 py-1 text-xs text-fg hover:bg-surface-hover">
            <input
              id={checkboxId}
              type="checkbox"
              checked={included}
              onChange={(e) => onIncludedChange(e.target.checked)}
              className="size-3.5 accent-accent-strong"
            />
            Include
          </label>
        ) : (
          <Badge tone={included ? "accent" : "neutral"}>{included ? "Included" : "Excluded"}</Badge>
        )}
      </header>

      <p className="border-b border-line px-4 py-2.5 text-sm text-muted">
        <span className="font-medium text-fg">Reason: </span>
        {change.explanation || <span className="text-subtle">No reason was given for this change.</span>}
      </p>

      {!included && (
        <p className="border-b border-line bg-surface-raised px-4 py-2 text-xs text-muted">
          Excluded. This file will not be part of the approved cleanup.
        </p>
      )}

      <div id={bodyId} hidden={!expanded} className={cn(!included && "opacity-60")}>
        {diff.kind === "missing" && (
          <p className="px-4 py-4 text-sm text-muted">
            The backend did not supply a diff or file contents for this change, so there is nothing to show.
          </p>
        )}

        {diff.kind === "unparseable" && (
          <div className="space-y-2 px-4 py-3">
            <p className="flex items-start gap-1.5 text-xs text-stale">
              <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />
              This diff could not be parsed ({diff.reason}). It is shown exactly as received.
            </p>
            <pre className="overflow-x-auto rounded-md border border-line bg-canvas p-3 font-mono text-xs text-fg">{diff.raw}</pre>
          </div>
        )}

        {diff.kind === "ok" && (
          <>
            {diff.source === "before-after" && (
              <p className="border-b border-line px-4 py-1.5 text-xs text-subtle">
                Computed from the before/after file contents supplied by the backend.
              </p>
            )}
            <div className="overflow-x-auto">
              <table className="w-full border-collapse font-mono text-[12.5px] leading-5">
                <tbody>
                  {diff.hunks.map((hunk, h) => (
                    <HunkRows key={h} hunk={hunk} highlight={highlight} />
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

function HunkRows({ hunk, highlight }: { hunk: DiffHunk; highlight: boolean }) {
  return (
    <>
      <tr className="bg-accent-muted/30">
        <td colSpan={4} className="px-3 py-1 text-xs text-subtle">
          {hunk.header}
          {hunk.section && <span className="ml-2 text-muted">{hunk.section}</span>}
        </td>
      </tr>
      {hunk.lines.map((line, i) => {
        const s = ROW[line.kind];
        return (
          <tr key={i} className={s.row}>
            <td className={cn("w-12 min-w-12 px-2 text-right align-top select-none tabular-nums", s.gutter)}>{line.oldNo ?? ""}</td>
            <td className={cn("w-12 min-w-12 border-r border-line px-2 text-right align-top select-none tabular-nums", s.gutter)}>{line.newNo ?? ""}</td>
            <td className={cn("w-5 pl-2 align-top select-none", s.marker)} aria-hidden="true">{s.sign}</td>
            <td className="pr-4 align-top whitespace-pre text-fg">
              <span className="sr-only">{s.sr}: </span>
              <Code text={line.text} highlight={highlight} />
              {line.noNewlineAtEnd && <span className="ml-2 text-subtle italic">(no newline at end of file)</span>}
            </td>
          </tr>
        );
      })}
    </>
  );
}
