import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { PrListView } from "@/components/pull-requests/pr-list-view";

export const metadata: Metadata = { title: "Pull Requests" };

export default function PullRequestsPage() {
  return (
    <>
      <PageHeader
        title="Pull Requests"
        description="Cleanup pull requests opened from proposals you approved. FlagJanitor never merges them."
      />
      <PrListView />
    </>
  );
}
