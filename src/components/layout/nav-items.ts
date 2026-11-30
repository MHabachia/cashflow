import {
  BarChart3,
  CalendarClock,
  Inbox,
  Info,
  Landmark,
  LayoutDashboard,
  ListOrdered,
  Settings,
  Shield,
  Tag,
  Wrench,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Weitere Pfade, unter denen der Eintrag als aktiv gilt */
  alsoActiveOn?: string[];
  adminOnly?: boolean;
}

/** Ob ein Navigationseintrag zur aktuellen Seite gehört. */
export function isNavActive(item: Pick<NavItem, "href" | "alsoActiveOn">, pathname: string): boolean {
  if (item.href === "/") return pathname === "/";
  return [item.href, ...(item.alsoActiveOn ?? [])].some(
    (base) => pathname === base || pathname.startsWith(`${base}/`)
  );
}

export const NAV = {
  overview: { href: "/", label: "Übersicht", icon: LayoutDashboard },
  transactions: { href: "/transactions", label: "Umsätze", icon: ListOrdered },
  inbox: { href: "/inbox", label: "Prüfen", icon: Inbox },
  recurring: { href: "/recurring", label: "Fixkosten", icon: CalendarClock },
  accounts: { href: "/banking", label: "Konten", icon: Landmark },
  categories: { href: "/categories", label: "Kategorien", icon: Tag },
  reports: { href: "/reports", label: "Berichte", icon: BarChart3 },
  tools: { href: "/tools", label: "Werkzeuge", icon: Wrench },
  settings: { href: "/settings", label: "Einstellungen", icon: Settings },
  admin: { href: "/admin", label: "Admin", icon: Shield, adminOnly: true },
  info: { href: "/info", label: "System-Info", icon: Info, adminOnly: true },
} satisfies Record<string, NavItem>;

/** Handy: Umsätze gilt auch für Fixkosten und Prüfen als aktiv, beide liegen unter „Mehr“ bzw. im Zähler. */
export const MOBILE_TRANSACTIONS: NavItem = {
  ...NAV.transactions,
  alsoActiveOn: [NAV.recurring.href, NAV.inbox.href],
};

/** Einträge im Blatt „Mehr“ auf dem Handy */
export const MORE_ITEMS: NavItem[] = [
  NAV.categories,
  NAV.recurring,
  NAV.reports,
  NAV.tools,
  NAV.settings,
  NAV.admin,
  NAV.info,
];

/** Desktop-Seitenleiste: oben die Arbeitsbereiche, unten Einstellungen und Admin */
export const SIDE_MAIN: NavItem[] = [
  NAV.overview,
  NAV.transactions,
  NAV.inbox,
  NAV.recurring,
  NAV.accounts,
  NAV.categories,
  NAV.reports,
  NAV.tools,
];
export const SIDE_FOOTER: NavItem[] = [NAV.settings, NAV.admin];

export function visibleFor(items: NavItem[], userRole: string): NavItem[] {
  return items.filter((item) => !item.adminOnly || userRole === "admin");
}

/** Zähler für Badges: ab 100 gekürzt */
export function badgeText(count: number): string {
  return count > 99 ? "99+" : String(count);
}
