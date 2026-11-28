"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, Compass, Maximize2, Minus, X } from "lucide-react";
import { useSyncExternalStore } from "react";
import { api, apiMode } from "@/lib/api";
import { useApiQuery } from "@/lib/hooks/use-api-query";
import { useLatestFindings } from "@/lib/hooks/use-latest-findings";
import { pickGateScenarios } from "@/lib/intelligence/safety-gate";
import { endTour, goToStep, setMinimised, startTour, subscribeTour, tourServerSnapshot, tourSnapshot } from "@/lib/tour/tour-store";
import { findingHref, proposalHref } from "@/lib/utils/labels";
import { cn } from "@/lib/utils/cn";
import { Badge } from "@/components/ui/badge";

interface Step {
  title: string;
  kind: "Explanatory" | "Try it";
  body: string;
  /** Where the step happens; null when there is no such screen yet. */
  href: string;
  hint?: string;
}

function buildSteps(ctx: { flagKey: string | null; findingId: string | null; proposalId: string | null; hasScan: boolean; backend: boolean }): Step[] {
  const f = ctx.findingId ? findingHref(ctx.findingId) : "/";
  const tab = (t: string) => (ctx.findingId ? `${f}?tab=${t}` : "/");
  const flag = ctx.flagKey ? `\`${ctx.flagKey}\`` : "a cleanup candidate";
  const needScan = !ctx.hasScan ? " Run a scan from the dashboard first." : "";
  const p = ctx.proposalId ? proposalHref(ctx.proposalId) : null;
  return [
    {
      title: "Understand the problem",
      kind: "Explanatory",
      body: "Flags are easy to add and risky to remove: is a disabled flag dead, or someone's incident fallback? The Safety Gate on the dashboard shows three real decisions: a cleanup that can go to review, one that is withheld, and one with too little evidence.",
      href: "/",
    },
    {
      title: "Investigate the dependencies",
      kind: "Try it",
      body: `This is the Dependency Detective for ${flag}: every direct reference the scanner found, from flag to file to function or line.${needScan}`,
      href: tab("detective"),
      hint: ctx.backend
        ? "Click a file node, then a line node, to see the backend's evidence and why it matters."
        : "Click route.ts, then GET, to see the exact lines and why they matter.",
    },
    {
      title: "Weigh the evidence",
      kind: "Explanatory",
      body: "Evidence is split into supporting, contradicting and missing. Scanner facts are kept apart from the written explanation, which is labelled with how it was produced.",
      href: tab("evidence"),
    },
    {
      title: "Assess what could break",
      kind: "Explanatory",
      body: "Each risk factor is rated Low, Medium, High or Unknown. Anything the scan couldn't establish is Unknown, never Low, and low risk is not the same as safe to remove.",
      href: tab("risk"),
    },
    {
      title: "Review the cleanup",
      kind: "Try it",
      body: p
        ? "This proposal's diff is shown file by file. Nothing has been applied to the repository."
        : `On the finding, click “Generate cleanup proposal”. The tour never does it for you. You then review the diff file by file.${needScan}`,
      href: p ?? f,
    },
    {
      title: "Stay in control",
      kind: "Try it",
      body: ctx.backend
        ? "Untick files to exclude them, then approve. The pull request page prepares the PR text but explains when it can't be opened (the backend fixture is not a GitHub commit)."
        : "Untick a file to exclude it, approve, then confirm the pull request listing exactly the approved files. In demo mode the PR is simulated and nothing is sent to GitHub.",
      href: p ?? f,
      hint: "Approvals and pull requests always need your explicit click and confirmation.",
    },
    {
      title: "Measure the impact",
      kind: "Explanatory",
      body: "The impact report shows proposed → approved → PR created → merged. Merged is only shown when GitHub reports it: a created PR is not a merged one. The Activity log records who did what.",
      href: p ? `${p}/report` : "/activity",
      hint: p ? "Then open Activity in the sidebar." : "Create a proposal first to see its impact report.",
    },
  ];
}

/** Optional, step-by-step walkthrough of the real screens. Mounted once in the app shell. */
export function GuidedTour() {
  const tour = useSyncExternalStore(subscribeTour, tourSnapshot, tourServerSnapshot);
  if (!tour.active) return null;
  return <TourPanel step={tour.step} minimised={tour.minimised} />;
}

function TourPanel({ step, minimised }: { step: number; minimised: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const latest = useLatestFindings();
  const candidate = latest.kind === "ready" ? pickGateScenarios(latest.data.findings).candidate : null;
  const detail = useApiQuery(candidate ? `finding:${candidate.id}` : null, () => api.getFinding(candidate!.id));
  const backend = apiMode === "live";
  const steps = buildSteps({
    flagKey: candidate?.flagKey ?? null,
    findingId: candidate?.id ?? null,
    proposalId: detail.data?.latestProposalId ?? null,
    hasScan: latest.kind === "ready",
    backend,
  });
  const i = Math.min(Math.max(step, 0), steps.length - 1);
  // Targets depend on the latest findings and the candidate's proposal: don't navigate on a guess.
  const loading = latest.kind === "loading" || (candidate !== null && detail.data === undefined && !detail.error);
  const s = steps[i];
  const here = (() => {
    const [path, query] = s.href.split("?");
    if (decodeURIComponent(pathname) !== decodeURIComponent(path)) return false;
    const tab = new URLSearchParams(query ?? "").get("tab");
    return (search.get("tab") ?? null) === tab || (!tab && !search.get("tab"));
  })();
  const go = (n: number) => {
    if (loading) return;
    goToStep(n);
    router.push(steps[n].href);
  };

  if (minimised) {
    return (
      <div className="flex items-center gap-2 border-b border-accent/30 bg-accent-muted/30 px-4 py-1.5 text-xs lg:px-8" data-testid="tour-minimised">
        <Compass className="size-3.5 text-accent" aria-hidden="true" />
        <span className="mr-auto text-muted">Guided tour · step {i + 1} of {steps.length}: <span className="text-fg">{s.title}</span></span>
        <button type="button" onClick={() => setMinimised(false)} className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium text-accent hover:text-fg">
          <Maximize2 className="size-3" aria-hidden="true" /> Show
        </button>
        <button type="button" aria-label="Exit tour" onClick={endTour} className="rounded p-1 text-subtle hover:text-fg"><X className="size-3.5" /></button>
      </div>
    );
  }

  // Docked above the page content (not floating), so it never covers what the step points at.
  return (
    <section
      aria-labelledby="tour-title"
      data-testid="guided-tour"
      data-step={i + 1}
      data-target={s.href}
      data-findings={latest.kind}
      className="max-h-[42vh] shrink-0 overflow-y-auto border-b border-accent/30 bg-surface px-4 py-3 lg:px-8"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <Compass className="size-4 text-accent" aria-hidden="true" />
        <p className="text-xs font-medium text-muted">
          Guided tour · <span className="text-fg">step {i + 1} of {steps.length}</span>
        </p>
        <ol className="flex w-24 gap-0.5" aria-label="Progress">
          {steps.map((st, n) => (
            <li key={st.title} className={cn("h-1 flex-1 rounded-full", n < i ? "bg-accent/60" : n === i ? "bg-accent" : "bg-line-strong")}>
              <span className="sr-only">{st.title}{n === i ? " (current)" : n < i ? " (done)" : ""}</span>
            </li>
          ))}
        </ol>
        <Badge tone={backend ? "accent" : "stale"}>{backend ? "Backend data" : "Demo data"}</Badge>
        <span className="flex-1" />
        <button type="button" onClick={() => go(i - 1)} disabled={i === 0 || loading} className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium text-muted hover:text-fg disabled:opacity-40">
          <ChevronLeft className="size-3.5" aria-hidden="true" /> Previous
        </button>
        <button type="button" onClick={endTour} className="h-7 rounded-md px-2 text-xs font-medium text-subtle hover:text-fg">Skip tour</button>
        {i < steps.length - 1 ? (
          <button type="button" onClick={() => go(i + 1)} disabled={loading} className="inline-flex h-7 items-center gap-1 rounded-md bg-accent-strong px-3 text-xs font-semibold text-white hover:bg-accent disabled:opacity-50">
            Next <ChevronRight className="size-3.5" aria-hidden="true" />
          </button>
        ) : (
          <button type="button" onClick={endTour} className="inline-flex h-7 items-center rounded-md bg-accent-strong px-3 text-xs font-semibold text-white hover:bg-accent">Finish</button>
        )}
        <button type="button" aria-label="Minimise tour" onClick={() => setMinimised(true)} className="rounded p-1 text-subtle hover:text-fg"><Minus className="size-3.5" /></button>
        <button type="button" aria-label="Exit tour" onClick={endTour} className="rounded p-1 text-subtle hover:text-fg"><X className="size-3.5" /></button>
      </div>
      <div className="mt-1.5 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <h2 id="tour-title" className="text-sm font-semibold text-fg">{s.title}</h2>
        <Badge tone={s.kind === "Try it" ? "accent" : "neutral"}>{s.kind}</Badge>
        <p className="basis-full text-sm leading-relaxed text-muted">
          {s.body.replace(/`([^`]+)`/g, "$1")}
          {s.hint && <span className="text-subtle"> {s.hint}</span>}
          {loading && <span className="text-subtle"> Loading the latest findings…</span>}
          {!here && !loading && (
            <>
              {" "}
              <Link href={s.href} className="inline-flex items-center gap-0.5 font-medium text-accent hover:text-fg" data-testid="tour-go">
                Show me this screen <ChevronRight className="size-3.5" aria-hidden="true" />
              </Link>
            </>
          )}
        </p>
      </div>
    </section>
  );
}

/** Dashboard entry point. Starting the tour only opens the panel; it changes no data. */
export function TourButton() {
  const tour = useSyncExternalStore(subscribeTour, tourSnapshot, tourServerSnapshot);
  return (
    <button
      type="button"
      onClick={() => (tour.active ? setMinimised(false) : startTour())}
      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-accent/40 bg-accent-muted px-3 text-xs font-semibold text-accent hover:text-fg"
      data-testid="tour-start"
    >
      <Compass className="size-3.5" aria-hidden="true" />
      {tour.active ? "Continue the guided tour" : "Take the guided tour"}
    </button>
  );
}
