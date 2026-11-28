import { ShieldCheck } from "lucide-react";
import { Suspense, type ReactNode } from "react";
import { ContextSelectors } from "./context-selectors";
import { Logo } from "./logo";
import { MobileNav } from "./mobile-nav";
import { BackendSourceBanner, DataSourceChip } from "./backend-source-banner";
import { MockModeBanner } from "./mock-mode-banner";
import { GuidedTour } from "@/components/tour/guided-tour";
import { NavLinks, NavLinksFallback, SettingsLink, SettingsLinkFallback } from "./nav-links";

/**
 * Application frame.
 *
 * Desktop: persistent sidebar (logo + grouped nav + settings) and a top bar
 * carrying the organization / repository / Flagsmith context.
 * Mobile: compact top bar with a slide-out drawer.
 *
 * The shell is fixed-height; only the content area scrolls, so the demo
 * banner and navigation are always visible. The frame uses overflow-clip
 * (not overflow-hidden): hidden boxes are still programmatically scrollable,
 * so anchor jumps (#file-3) would scroll the whole frame. Nav links read the pathname,
 * which suspends on dynamic routes under Cache Components, hence Suspense.
 */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-dvh flex-col overflow-clip">
      <a
        href="#main-content"
        className="sr-only z-50 rounded-md bg-accent-strong px-3 py-2 text-sm font-medium text-white focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <MockModeBanner />
      <BackendSourceBanner />

      <div className="flex min-h-0 flex-1">
        {/* Desktop sidebar */}
        <aside className="hidden w-60 shrink-0 flex-col border-r border-line bg-surface lg:flex">
          <div className="flex h-14 shrink-0 items-center border-b border-line px-4">
            <Logo />
          </div>
          <nav aria-label="Main" className="relative flex-1 overflow-y-auto px-3 py-4">
            <Suspense fallback={<NavLinksFallback />}>
              <NavLinks />
            </Suspense>
          </nav>
          <div className="shrink-0 space-y-3 border-t border-line px-3 py-3">
            <Suspense fallback={<SettingsLinkFallback />}>
              <SettingsLink />
            </Suspense>
            <p className="flex items-start gap-1.5 px-2.5 text-[11px] leading-snug text-subtle">
              <ShieldCheck className="mt-px size-3.5 shrink-0" aria-hidden="true" />
              Read-only analysis. Changes are only made through pull requests you approve.
            </p>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          {/* Desktop top bar */}
          <header className="hidden h-14 shrink-0 items-center justify-between gap-4 border-b border-line bg-surface/60 px-6 lg:flex">
            <ContextSelectors />
            <DataSourceChip />
          </header>

          <MobileNav />
          <Suspense fallback={null}>
            <GuidedTour />
          </Suspense>

          <div className="relative min-h-0 flex-1 overflow-y-auto">
            <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-7xl px-4 py-6 outline-none sm:px-6 lg:px-8">{children}</main>
          </div>
        </div>
      </div>
    </div>
  );
}
