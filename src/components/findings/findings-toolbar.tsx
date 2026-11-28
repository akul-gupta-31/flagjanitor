"use client";

import { Search, X } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import {
  RISKS,
  SORTS,
  SORT_LABEL,
  STATUSES,
  isFiltered,
  type FindingsQuery,
  type FindingsSort,
} from "@/lib/findings/query";
import { FLAG_STATUS, LEVEL_LABEL } from "@/lib/utils/labels";
import type { FlagStatus, RiskLevel } from "@/types";
import { Button } from "@/components/ui/button";

function Field({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-[11px] font-medium tracking-wider text-subtle uppercase">
        {label}
      </label>
      {children(id)}
    </div>
  );
}

const selectClass =
  "h-9 w-full rounded-md border border-line-strong bg-surface-raised px-2.5 text-sm text-fg hover:border-subtle focus-visible:border-accent";

export function FindingsToolbar({
  query,
  onChange,
  onClear,
  counts,
}: {
  query: FindingsQuery;
  onChange: (patch: Partial<FindingsQuery>) => void;
  onClear: () => void;
  /** Flags per classification in the unfiltered list, shown in the options. */
  counts: Record<FlagStatus, number>;
}) {
  // The input keeps its own text while typing; when the URL value changes from
  // elsewhere (Clear filters, back navigation) it is re-synced during render.
  const [draft, setDraft] = useState(query.q);
  const [syncedQ, setSyncedQ] = useState(query.q);
  if (query.q !== syncedQ) {
    setSyncedQ(query.q);
    setDraft(query.q);
  }

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))_auto] lg:items-end">
      <Field label="Search">
        {(id) => (
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-subtle" aria-hidden="true" />
            <input
              id={id}
              type="search"
              value={draft}
              placeholder="Search by flag key"
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => {
                setDraft(e.target.value);
                setSyncedQ(e.target.value.trim());
                onChange({ q: e.target.value.trim() });
              }}
              className="h-9 w-full rounded-md border border-line-strong bg-surface-raised pr-8 pl-8 font-mono text-sm text-fg placeholder:font-sans placeholder:text-subtle hover:border-subtle focus-visible:border-accent [&::-webkit-search-cancel-button]:hidden"
            />
            {draft && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setDraft("");
                  setSyncedQ("");
                  onChange({ q: "" });
                }}
                className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded p-1 text-subtle hover:bg-surface-hover hover:text-fg"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>
        )}
      </Field>

      <Field label="Classification">
        {(id) => (
          <select
            id={id}
            value={query.status ?? ""}
            onChange={(e) => onChange({ status: (e.target.value || null) as FlagStatus | null })}
            className={selectClass}
          >
            <option value="">All classifications</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {FLAG_STATUS[s].label} ({counts[s]})
              </option>
            ))}
          </select>
        )}
      </Field>

      <Field label="Cleanup risk">
        {(id) => (
          <select
            id={id}
            value={query.risk ?? ""}
            onChange={(e) => onChange({ risk: (e.target.value || null) as RiskLevel | null })}
            className={selectClass}
          >
            <option value="">Any risk</option>
            {RISKS.map((l) => (
              <option key={l} value={l}>
                {l === "unknown" ? "Unknown" : LEVEL_LABEL[l]} risk
              </option>
            ))}
          </select>
        )}
      </Field>

      <Field label="Sort by">
        {(id) => (
          <select
            id={id}
            value={query.sort}
            onChange={(e) => onChange({ sort: e.target.value as FindingsSort })}
            className={selectClass}
          >
            {SORTS.map((s) => (
              <option key={s} value={s}>
                {SORT_LABEL[s]}
              </option>
            ))}
          </select>
        )}
      </Field>

      <Button
        variant="ghost"
        icon={<X className="size-4" />}
        onClick={onClear}
        disabled={!isFiltered(query) && query.sort === "priority"}
        className="sm:col-span-2 lg:col-span-1"
      >
        Clear filters
      </Button>
    </div>
  );
}
