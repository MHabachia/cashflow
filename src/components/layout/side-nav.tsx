"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { NAV, SIDE_FOOTER, SIDE_MAIN, badgeText, isNavActive, visibleFor, type NavItem } from "./nav-items";

/**
 * Seitenleiste am Desktop (ADR 0005). Auf dem Handy übernimmt die untere Leiste.
 * „Buchung erfassen“ öffnet die Schnellerfassung der unteren Leiste per Event.
 */
export function SideNav({ inboxCount = 0, userRole = "user" }: { inboxCount?: number; userRole?: string }) {
  const pathname = usePathname();

  return (
    <div className="flex h-full flex-col gap-4">
      <Button
        onClick={() => window.dispatchEvent(new CustomEvent("open-quick-add"))}
        className="w-full justify-start py-2.5"
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
        Buchung erfassen
      </Button>

      <nav aria-label="Hauptnavigation" className="flex flex-col gap-0.5">
        {SIDE_MAIN.map((item) => (
          <SideLink
            key={item.href}
            item={item}
            active={isNavActive(item, pathname)}
            badge={item.href === NAV.inbox.href && inboxCount > 0 ? inboxCount : undefined}
          />
        ))}
      </nav>

      <nav aria-label="Konto und Verwaltung" className="mt-auto flex flex-col gap-0.5 border-t border-zinc-200 pt-3 dark:border-zinc-800">
        {visibleFor(SIDE_FOOTER, userRole).map((item) => (
          <SideLink key={item.href} item={item} active={isNavActive(item, pathname)} />
        ))}
      </nav>
    </div>
  );
}

function SideLink({ item, active, badge }: { item: NavItem; active: boolean; badge?: number }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      aria-label={badge ? `${item.label}, ${badge} offen` : undefined}
      className={cn(
        "flex min-h-9 items-center gap-2.5 rounded-md px-2.5 text-sm",
        active
          ? "bg-zinc-100 font-semibold text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100"
          : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
      )}
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="flex-1">{item.label}</span>
      {badge !== undefined && (
        <span
          aria-hidden="true"
          className="flex h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1.5 text-xs font-semibold text-white"
        >
          {badgeText(badge)}
        </span>
      )}
    </Link>
  );
}
