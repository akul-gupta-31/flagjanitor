"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight } from "lucide-react";
import type { MouseEvent } from "react";
import type { FindingsSort } from "@/lib/findings/query";
import { formatDateTime, formatRelativeTime } from "@/lib/utils/format";
import { cn } from "@/lib/utils/cn";
import type { FindingSummary } from "@/types";
import { ConfidenceMeter, RiskBadge, StatusBadge } from "./badges";

type SortableColumn = "confidence" | "references";

interface SortControl {
  value: FindingsSort;
  onChange: (sort: FindingsSort) => void;
}

/** Header button cycling: unsorted → descending → ascending → back to priority. */
function SortHeader({ column, label, sort, align = "left" }: {
  column: SortableColumn;
  label: string;
  sort: SortControl;
  align?: "left" | "right";
}) {
  const desc = `${column}-desc` as FindingsSort;
  const asc = `${column}-asc` as FindingsSort;
  const state = sort.value === desc ? "descending" : sort.value === asc ? "ascending" : "none";
  const next = state === "none" ? desc : state === "descending" ? asc : "priority";
  const Icon = state === "descending" ? ArrowDown : state === "ascending" ? ArrowUp : ArrowUpDown;
  return (
    <th scope="col" aria-sort={state} className={cn("px-3 py-2.5 font-medium", align === "right" && "text-right")}>
      <button
        type="button"
        onClick={() => sort.onChange(next)}
        className={cn(
          "inline-flex items-center gap-1 rounded uppercase hover:text-fg",
          state !== "none" && "text-accent",
        )}
      >
        {label}
        <Icon className="size-3" aria-hidden="true" />
        <span className="sr-only">
          {state === "none" ? ", not sorted" : `, sorted ${state}`}
        </span>
      </button>
    </th>
  );
}

/**
 * Findings table shared by the Findings page and the dashboard overview.
 * Switches between a table (card ≥ 56rem) and stacked rows based on its own width (container
 * query), so it fits beside the sidebar and on phones.
 */
export function FindingsTable({
  findings,
  hrefFor,
  sort,
  detectedAt,
  now,
  label,
}: {
  /** Already filtered and sorted. */
  findings: FindingSummary[];
  hrefFor: (finding: FindingSummary) => string;
  /** When given, Confidence and References headers become sort controls. */
  sort?: SortControl;
  /** Completion time of the scan these findings come from ("last detected"). */
  detectedAt?: string | null;
  now?: number | null;
  label: string;
}) {
  const router = useRouter();
  const showDetected = detectedAt !== undefined;

  // Whole-row click for pointer users; the key and "View details" links remain
  // the keyboard and screen-reader path.
  const onRowClick = (e: MouseEvent, href: string) => {
    if ((e.target as HTMLElement).closest("a, button")) return;
    router.push(href);
  };

  const detected = detectedAt ? (
    <time dateTime={detectedAt} title={formatDateTime(detectedAt)}>
      {formatRelativeTime(detectedAt, now ?? undefined)}
    </time>
  ) : (
    <span className="text-subtle">Unavailable</span>
  );

  return (
    <div className="@container">
      <div className="hidden overflow-x-auto @4xl:block">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">{label}</caption>
          <thead>
            <tr className="border-b border-line text-[11px] tracking-wider text-subtle uppercase">
              <th scope="col" className="px-5 py-2.5 font-medium">Flag key</th>
              <th scope="col" className="px-3 py-2.5 font-medium">Classification</th>
              {sort ? (
                <SortHeader column="confidence" label="Confidence" sort={sort} />
              ) : (
                <th scope="col" className="px-3 py-2.5 font-medium">Confidence</th>
              )}
              {sort ? (
                <SortHeader column="references" label="References" sort={sort} align="right" />
              ) : (
                <th scope="col" className="px-3 py-2.5 text-right font-medium">References</th>
              )}
              <th scope="col" className="px-3 py-2.5 font-medium">Cleanup risk</th>
              {showDetected && <th scope="col" className="px-3 py-2.5 font-medium">Last detected</th>}
              <th scope="col" className="px-5 py-2.5 text-right font-medium"><span className="sr-only">Action</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {findings.map((f) => {
              const href = hrefFor(f);
              return (
                <tr key={f.id} onClick={(e) => onRowClick(e, href)} className="cursor-pointer transition-colors hover:bg-surface-raised">
                  <td className="px-5 py-3">
                    <Link href={href} className="font-mono text-[13px] font-medium text-fg hover:text-accent">
                      {f.flagKey}
                    </Link>
                  </td>
                  <td className="px-3 py-3"><StatusBadge status={f.status} /></td>
                  <td className="px-3 py-3"><ConfidenceMeter confidence={f.confidence} /></td>
                  <td className="px-3 py-3 text-right text-muted tabular-nums">{f.referenceCount}</td>
                  <td className="px-3 py-3"><RiskBadge risk={f.cleanupRisk} /></td>
                  {showDetected && <td className="px-3 py-3 text-xs whitespace-nowrap text-muted">{detected}</td>}
                  <td className="px-5 py-3 text-right">
                    <Link
                      href={href}
                      aria-label={`View details for ${f.flagKey}`}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium whitespace-nowrap text-accent hover:bg-accent-muted hover:text-fg"
                    >
                      View details <ChevronRight className="size-3.5" aria-hidden="true" />
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <ul className="divide-y divide-line @4xl:hidden" aria-label={label}>
        {findings.map((f) => (
          <li key={f.id}>
            <Link
              href={hrefFor(f)}
              aria-label={`View details for ${f.flagKey}`}
              className="flex items-center gap-3 px-5 py-3 hover:bg-surface-raised"
            >
              <div className="min-w-0 flex-1 space-y-1.5">
                <p className="truncate font-mono text-[13px] font-medium text-fg">{f.flagKey}</p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  <StatusBadge status={f.status} />
                  <RiskBadge risk={f.cleanupRisk} />
                  <ConfidenceMeter confidence={f.confidence} />
                  <span className="text-xs text-subtle tabular-nums">
                    {f.referenceCount} ref{f.referenceCount === 1 ? "" : "s"}
                  </span>
                </div>
              </div>
              <ChevronRight className="size-4 shrink-0 text-subtle" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
