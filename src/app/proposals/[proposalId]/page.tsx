import type { Metadata } from "next";
import { Suspense } from "react";
import { ProposalView } from "@/components/proposals/proposal-view";
import { Skeleton } from "@/components/ui/states";

export const metadata: Metadata = { title: "Cleanup proposal" };

/** Proposal review. The param is request-time data, read inside Suspense (Cache Components). */
export default function ProposalPage({ params }: PageProps<"/proposals/[proposalId]">) {
  return (
    <Suspense fallback={<Skeleton className="h-24 w-full" />}>
      <ProposalParam params={params} />
    </Suspense>
  );
}

async function ProposalParam({ params }: { params: Promise<{ proposalId: string }> }) {
  const { proposalId } = await params;
  return <ProposalView proposalId={decodeURIComponent(proposalId)} />;
}
