import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { byPriority } from "@/lib/findings/query";
import type { FindingSummary } from "@/types";
import { FindingsTable } from "@/components/findings/findings-table";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState, Skeleton } from "@/components/ui/states";

const detailHref = (f: FindingSummary) => `/findings/${encodeURIComponent(f.id)}`;

/** Dashboard panel: the flags most worth reviewing, in review-priority order. */
export function FlagsOverview({
  findings,
  limit = 6,
  hasCompletedScan,
}: {
  findings: FindingSummary[] | undefined;
  limit?: number;
  hasCompletedScan: boolean;
}) {
  const rows = findings ? [...findings].sort(byPriority).slice(0, limit) : [];
  return (
    <Card>
      <CardHeader
        title="Flags needing attention"
        description="Potentially stale and inconclusive flags first, riskiest cleanup first"
        actions={
          <Link
            href="/findings"
            aria-label="View all findings"
            className="flex items-center gap-1 text-xs font-medium text-accent hover:text-fg"
          >
            View all <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
        }
      />

      {!findings ? (
        hasCompletedScan ? (
          <div className="space-y-3 p-5" aria-busy="true">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-8 w-full" />)}
          </div>
        ) : (
          <EmptyState title="No flags to show yet" description="Flags appear here after a scan completes." />
        )
      ) : rows.length === 0 ? (
        <EmptyState title="No flags found" description="The latest scan did not report any feature flags." />
      ) : (
        <>
          <FindingsTable findings={rows} hrefFor={detailHref} label="Flags needing attention" />
          {findings.length > rows.length && (
            <p className="border-t border-line px-5 py-2.5 text-xs text-subtle">
              Showing {rows.length} of {findings.length} flags.{" "}
              <Link href="/findings" className="text-accent hover:text-fg">See all findings</Link>
            </p>
          )}
        </>
      )}
    </Card>
  );
}
