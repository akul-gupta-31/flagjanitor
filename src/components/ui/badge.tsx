import type { ReactNode } from "react";
import { cn } from "@/lib/utils/cn";

export type BadgeTone =
  | "neutral"
  | "accent"
  | "active"
  | "stale"
  | "inconclusive"
  | "danger";

const tones: Record<BadgeTone, string> = {
  neutral: "border-line-strong bg-surface-raised text-muted",
  accent: "border-accent/30 bg-accent-muted text-accent",
  active: "border-active/30 bg-active-muted text-active",
  stale: "border-stale/30 bg-stale-muted text-stale",
  inconclusive: "border-inconclusive/30 bg-inconclusive-muted text-inconclusive",
  danger: "border-danger/30 bg-danger-muted text-danger",
};

const dotColors: Record<BadgeTone, string> = {
  neutral: "bg-subtle",
  accent: "bg-accent",
  active: "bg-active",
  stale: "bg-stale",
  inconclusive: "bg-inconclusive",
  danger: "bg-danger",
};

export function Badge({
  tone = "neutral",
  icon,
  className,
  children,
}: {
  tone?: BadgeTone;
  icon?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-xs font-medium whitespace-nowrap",
        tones[tone],
        className,
      )}
    >
      {icon}
      {children}
    </span>
  );
}

/** Small coloured dot for compact status indicators. */
export function StatusDot({ tone }: { tone: BadgeTone }) {
  return (
    <span
      aria-hidden="true"
      className={cn("inline-block size-2 shrink-0 rounded-full", dotColors[tone])}
    />
  );
}
