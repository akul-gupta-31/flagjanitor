import type { Metadata } from "next";
import { Suspense } from "react";
import { PrCreateView } from "@/components/pull-requests/pr-create-view";
import { Skeleton } from "@/components/ui/states";

export const metadata: Metadata = { title: "Create pull request" };

/** PR creation / result for one proposal. Param read inside Suspense (Cache Components). */
export default function ProposalPullRequestPage({ params }: PageProps<"/proposals/[proposalId]/pull-request">) {
  return (
    <Suspense fallback={<Skeleton className="h-24 w-full" />}>
      <Param params={params} />
    </Suspense>
  );
}

async function Param({ params }: { params: Promise<{ proposalId: string }> }) {
  const { proposalId } = await params;
  return <PrCreateView proposalId={decodeURIComponent(proposalId)} />;
}
