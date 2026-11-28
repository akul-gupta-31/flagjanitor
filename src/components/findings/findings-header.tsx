import { PageHeader } from "@/components/layout/page-header";

/** Findings page header. Also rendered in the Suspense fallback so the title never shifts in. */
export function FindingsHeader() {
  return (
    <PageHeader
      title={
        <>
          <span className="text-muted">Feature Flags /</span> Findings
        </>
      }
      description="FlagJanitor reviews every feature flag found in the latest scan and highlights possible cleanup opportunities. Classifications are evidence-based suggestions for you to review, never instructions to delete."
    />
  );
}
