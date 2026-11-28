"use client";

import { Menu as MenuIcon, ShieldCheck, X } from "lucide-react";
import { Suspense, useEffect, useRef, useState } from "react";
import { ContextList } from "./context-selectors";
import { Logo } from "./logo";
import { NavLinks, NavLinksFallback, SettingsLink, SettingsLinkFallback } from "./nav-links";

/** Top bar + slide-out navigation drawer for screens below the lg breakpoint. */
export function MobileNav() {
  const [open, setOpen] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const openRef = useRef<HTMLButtonElement>(null);
  const close = () => setOpen(false);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const trigger = openRef.current;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      trigger?.focus();
    };
  }, [open]);

  return (
    <>
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-line bg-surface px-4 lg:hidden">
        <button
          ref={openRef}
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open navigation"
          aria-expanded={open}
          className="-ml-1.5 rounded-md p-1.5 text-muted hover:bg-surface-hover hover:text-fg"
        >
          <MenuIcon className="size-5" />
        </button>
        <Logo />
      </header>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 bg-black/60" onClick={close} aria-hidden="true" />
          <div className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col border-r border-line bg-surface shadow-xl shadow-black/50">
            <div className="flex h-14 items-center justify-between border-b border-line px-4">
              <Logo />
              <button
                ref={closeRef}
                type="button"
                onClick={close}
                aria-label="Close navigation"
                className="rounded-md p-1.5 text-muted hover:bg-surface-hover hover:text-fg"
              >
                <X className="size-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-3 py-4">
              <Suspense fallback={<NavLinksFallback onNavigate={close} />}>
                <NavLinks onNavigate={close} />
              </Suspense>
              <div className="mt-5 border-t border-line pt-4">
                <Suspense fallback={<SettingsLinkFallback onNavigate={close} />}>
                  <SettingsLink onNavigate={close} />
                </Suspense>
              </div>
            </div>
            <div className="space-y-3 border-t border-line px-4 py-4">
              <ContextList />
              <p className="flex items-start gap-1.5 text-[11px] leading-snug text-subtle">
                <ShieldCheck className="mt-px size-3.5 shrink-0" aria-hidden="true" />
                Read-only analysis. Changes are only made through pull requests you approve.
              </p>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
