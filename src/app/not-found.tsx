import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";

export default function NotFound() {
  return (
    <EmptyState
      title="Page not found"
      description="The page you are looking for does not exist or has moved."
      action={
        <ButtonLink href="/" variant="secondary" size="sm">
          Back to dashboard
        </ButtonLink>
      }
    />
  );
}
