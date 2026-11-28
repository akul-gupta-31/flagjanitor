import type { Metadata } from "next";
import { Suspense } from "react";
import { ImpactReportView } from "@/components/intelligence/impact-report";
import { Skeleton } from "@/components/ui/states";

export const metadata: Metadata = { title: "Cleanup impact report" };

export default function ImpactReportPage({ params }: PageProps<"/proposals/[proposalId]/report">) {
  return (
    <Suspense fallback={<Skeleton className="h-24 w-full" />}>
      <Param params={params} />
    </Suspense>
  );
}

async function Param({ params }: { params: Promise<{ proposalId: string }> }) {
  const { proposalId } = await params;
  return <ImpactReportView proposalId={decodeURIComponent(proposalId)} />;
}
