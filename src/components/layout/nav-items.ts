import {
  Flag,
  GitPullRequest,
  History,
  LayoutDashboard,
  ListChecks,
  Settings,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Other path prefixes that belong to this section. */
  alsoMatches?: string[];
}

export interface NavGroup {
  label: string | null;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  { label: null, items: [{ href: "/", label: "Dashboard", icon: LayoutDashboard }] },
  {
    label: "Cleanup",
    items: [
      { href: "/findings", label: "Findings", icon: ListChecks, alsoMatches: ["/proposals"] },
      { href: "/flags", label: "Feature Flags", icon: Flag },
      { href: "/pull-requests", label: "Pull Requests", icon: GitPullRequest },
    ],
  },
  { label: "Audit", items: [{ href: "/activity", label: "Activity", icon: History }] },
];

/** Pinned to the bottom of the sidebar. */
export const SETTINGS_ITEM: NavItem = { href: "/settings", label: "Settings", icon: Settings };

const under = (prefix: string, pathname: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);

export function isNavItemActive(href: string, pathname: string | null, alsoMatches: string[] = []): boolean {
  if (!pathname) return false;
  if (href === "/") return pathname === "/";
  return under(href, pathname) || alsoMatches.some((p) => under(p, pathname));
}
