import { Suspense } from "react";
import { FindingDetail } from "@/components/findings/finding-detail";
import { Skeleton } from "@/components/ui/states";

/**
 * Evidence detail for one finding. Both the path param and the `back` search
 * param are request-time data, so they are read inside Suspense as Cache
 * Components requires.
 */
export default function FindingPage({ params }: PageProps<"/findings/[findingId]">) {
  return (
    <Suspense fallback={<Skeleton className="h-24 w-full" />}>
      <FindingParam params={params} />
    </Suspense>
  );
}

async function FindingParam({ params }: { params: Promise<{ findingId: string }> }) {
  const { findingId } = await params;
  return <FindingDetail findingId={decodeURIComponent(findingId)} />;
}
