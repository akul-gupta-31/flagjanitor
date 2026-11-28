import Link from "next/link";
import { FlagOff } from "lucide-react";

export function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2.5" aria-label="FlagJanitor home">
      <span className="flex size-7 items-center justify-center rounded-md border border-accent/30 bg-accent-muted">
        <FlagOff className="size-4 text-accent" aria-hidden="true" />
      </span>
      <span className="text-sm font-semibold tracking-tight text-fg">
        FlagJanitor
      </span>
    </Link>
  );
}
