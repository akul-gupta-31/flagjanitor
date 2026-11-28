"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils/cn";
import { NAV_GROUPS, SETTINGS_ITEM, isNavItemActive, type NavItem } from "./nav-items";

interface NavProps {
  /** Called after a link is chosen (used to close the mobile drawer). */
  onNavigate?: () => void;
}

/** Grouped navigation with active-route highlighting. Reads the URL, so render inside <Suspense>. */
export function NavLinks(props: NavProps) {
  const pathname = usePathname();
  return <NavList {...props} pathname={pathname} />;
}

/** Same links without active state: the Suspense fallback during prerendering. */
export function NavLinksFallback(props: NavProps) {
  return <NavList {...props} pathname={null} />;
}

/** Settings link (pinned to the bottom of the sidebar). */
export function SettingsLink(props: NavProps) {
  const pathname = usePathname();
  return <NavLink item={SETTINGS_ITEM} active={isNavItemActive(SETTINGS_ITEM.href, pathname)} {...props} />;
}

export function SettingsLinkFallback(props: NavProps) {
  return <NavLink item={SETTINGS_ITEM} active={false} {...props} />;
}

function NavList({ pathname, onNavigate }: NavProps & { pathname: string | null }) {
  return (
    <div className="space-y-5">
      {NAV_GROUPS.map((group, i) => (
        <div key={group.label ?? i}>
          {group.label && (
            <p className="mb-1.5 px-2.5 text-[11px] font-medium tracking-wider text-subtle uppercase">
              {group.label}
            </p>
          )}
          <ul className="space-y-0.5">
            {group.items.map((item) => (
              <li key={item.href}>
                <NavLink item={item} active={isNavItemActive(item.href, pathname, item.alsoMatches)} onNavigate={onNavigate} />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function NavLink({ item, active, onNavigate }: NavProps & { item: NavItem; active: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm font-medium transition-colors",
        active
          ? "bg-accent-muted/60 text-fg before:absolute before:inset-y-1.5 before:left-0 before:w-0.5 before:rounded-full before:bg-accent"
          : "text-muted hover:bg-surface-hover hover:text-fg",
      )}
    >
      <Icon className={cn("size-4 shrink-0", active ? "text-accent" : "text-subtle")} aria-hidden="true" />
      {item.label}
    </Link>
  );
}
