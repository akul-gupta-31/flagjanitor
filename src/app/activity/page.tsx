import type { Metadata } from "next";
import { Suspense } from "react";
import { ActivityView } from "@/components/activity/activity-view";
import { PageHeader } from "@/components/layout/page-header";
import { Skeleton } from "@/components/ui/states";

export const metadata: Metadata = { title: "Activity" };

export default function ActivityPage() {
  return (
    <>
      <PageHeader
        title="Activity"
        description="Audit log of connections, scans, proposals, decisions and pull requests, newest first."
      />
      {/* The type filter lives in the URL (useSearchParams), so the view sits inside Suspense. */}
      <Suspense fallback={<Skeleton className="h-72 w-full" />}>
        <ActivityView />
      </Suspense>
    </>
  );
}
