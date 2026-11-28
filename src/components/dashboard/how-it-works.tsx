import { ChevronRight, GitPullRequest, Network, Scale, Search, TriangleAlert } from "lucide-react";
import { TourButton } from "@/components/tour/guided-tour";

const STEPS = [
  { icon: Search, label: "Understand", detail: "your flags" },
  { icon: Network, label: "Investigate", detail: "code dependencies" },
  { icon: Scale, label: "Review", detail: "the evidence" },
  { icon: TriangleAlert, label: "Assess", detail: "what could break" },
  { icon: GitPullRequest, label: "Prepare", detail: "a PR you approve" },
];

/** What FlagJanitor does, in one line, at the top of the dashboard. */
export function HowItWorks() {
  return (
    <section aria-label="How FlagJanitor works" className="rounded-lg border border-line bg-surface px-4 py-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
      <ol className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-2 text-xs">
        {STEPS.map(({ icon: Icon, label, detail }, i) => (
          <li key={label} className="flex items-center gap-1.5">
            {i > 0 && <ChevronRight className="size-3.5 text-subtle" aria-hidden="true" />}
            <Icon className="size-3.5 text-accent" aria-hidden="true" />
            <span className="font-medium text-fg">{label}</span>
            <span className="text-muted">{detail}</span>
          </li>
        ))}
      </ol>
      <TourButton />
      </div>
      <p className="mt-1.5 text-[11px] text-subtle">
        Open any flag for its Dependency Detective, Evidence, Risk preview and Timeline. Nothing is deleted, archived,
        committed or merged automatically. Every change goes through your review.
      </p>
    </section>
  );
}
