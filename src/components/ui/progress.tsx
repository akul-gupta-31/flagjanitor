import { cn } from "@/lib/utils/cn";

/**
 * Progress bar. Pass `value` (0–100) only when the backend actually reports
 * progress; otherwise it renders an indeterminate bar rather than inventing
 * a percentage.
 */
export function ProgressBar({
  value,
  label,
  className,
}: {
  value: number | null;
  label: string;
  className?: string;
}) {
  const determinate = value !== null;
  const clamped = determinate ? Math.max(0, Math.min(100, value)) : 0;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={determinate ? 0 : undefined}
      aria-valuemax={determinate ? 100 : undefined}
      aria-valuenow={determinate ? clamped : undefined}
      className={cn("relative h-1.5 w-full overflow-hidden rounded-full bg-surface-hover", className)}
    >
      {determinate ? (
        <div
          className="h-full rounded-full bg-accent transition-[width] duration-500 ease-out"
          style={{ width: `${clamped}%` }}
        />
      ) : (
        <div className="animate-indeterminate absolute inset-y-0 w-1/3 rounded-full bg-accent" />
      )}
    </div>
  );
}
