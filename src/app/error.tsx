"use client";

import { useEffect } from "react";
import { ErrorState } from "@/components/ui/states";

export default function RouteError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const normalised =
    error instanceof Error ? error : new Error("An unexpected error occurred.");

  return (
    <ErrorState
      title="This page failed to load"
      error={normalised}
      onRetry={retry}
      className="mt-6"
    />
  );
}
