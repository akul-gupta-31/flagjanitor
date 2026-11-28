import type { Metadata } from "next";
import { Suspense } from "react";
import { FindingsHeader } from "@/components/findings/findings-header";
import { FindingsView } from "@/components/findings/findings-view";
import { Skeleton } from "@/components/ui/states";

export const metadata: Metadata = { title: "Findings" };

/** Filters live in the URL (read via useSearchParams), so the view sits inside Suspense. */
export default function FindingsPage() {
  return (
    <Suspense
      fallback={
        <>
          <FindingsHeader />
          <div className="space-y-4" aria-busy="true">
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-72 w-full" />
          </div>
        </>
      }
    >
      <FindingsView />
    </Suspense>
  );
}
