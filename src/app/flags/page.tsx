import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { FlagsView } from "@/components/flags/flags-view";

export const metadata: Metadata = { title: "Feature Flags" };

export default function FeatureFlagsPage() {
  return (
    <>
      <PageHeader
        title="Feature Flags"
        description="The flags covered by your latest scan. Open Findings for each flag's evidence, risk and cleanup decision."
      />
      <FlagsView />
    </>
  );
}
