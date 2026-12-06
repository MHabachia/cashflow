"use client";

import type { PaymentMethod } from "@/lib/db/schema";
import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { MoreHorizontal, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { Modal } from "@/components/ui/modal";
import {
  QuickAddModal,
  type CategoryItem,
  type VariablePresetItem,
  type BankAccountItem,
} from "@/components/transactions/quick-add-modal";
import {
  MOBILE_TRANSACTIONS,
  MORE_ITEMS,
  NAV,
  badgeText,
  isNavActive,
  visibleFor,
  type NavItem,
} from "./nav-items";

/**
 * Untere Leiste auf dem Handy (ADR 0005): Übersicht, Umsätze, „+“, Konten, Mehr.
 * Das „+“ sitzt in der Leiste und verdeckt nichts. Die Schnellerfassung gehört
 * hierher, weil die Leiste auf jeder App-Seite eingebunden ist; am Desktop
 * öffnet die Seitenleiste sie per Event.
 */
export function BottomNav({
  categories,
  presets,
  bankAccounts,
  defaultPaymentMethod = "card",
  inboxCount = 0,
  userRole = "user",
}: {
  categories: CategoryItem[];
  presets: VariablePresetItem[];
  bankAccounts?: BankAccountItem[];
  defaultPaymentMethod?: PaymentMethod;
  inboxCount?: number;
  userRole?: string;
}) {
  const pathname = usePathname();
  const [quickOpen, setQuickOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  // Andere Komponenten öffnen die Schnellerfassung per CustomEvent
  useEffect(() => {
    const handler = () => setQuickOpen(true);
    window.addEventListener("open-quick-add", handler);
    return () => window.removeEventListener("open-quick-add", handler);
  }, []);

  const moreItems = visibleFor(MORE_ITEMS, userRole);
  const moreActive = moreItems.some((item) => isNavActive(item, pathname));

  return (
    <>
      <nav
        aria-label="Hauptnavigation"
        className="fixed bottom-0 inset-x-0 z-40 border-t border-zinc-200 bg-white pb-safe dark:border-zinc-800 dark:bg-zinc-950 lg:hidden"
      >
        <div className="mx-auto grid h-16 max-w-md grid-cols-5 items-center px-2">
          <BarLink item={NAV.overview} active={isNavActive(NAV.overview, pathname)} />
          <BarLink
            item={MOBILE_TRANSACTIONS}
            active={isNavActive(MOBILE_TRANSACTIONS, pathname)}
            badge={inboxCount > 0 ? inboxCount : undefined}
          />
          <button
            type="button"
            onClick={() => setQuickOpen(true)}
            aria-label="Buchung erfassen"
            className="mx-auto flex h-12 w-12 cursor-pointer items-center justify-center rounded-full bg-brand text-white transition hover:opacity-90"
          >
            <Plus className="h-6 w-6" aria-hidden="true" />
          </button>
          <BarLink item={NAV.accounts} active={isNavActive(NAV.accounts, pathname)} />
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={moreOpen}
            className={cn(
              "flex min-h-12 cursor-pointer flex-col items-center justify-center gap-1 text-xs",
              moreActive
                ? "font-semibold text-brand dark:text-brand-light"
                : "text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
            )}
          >
            <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
            <span className="leading-none">Mehr</span>
          </button>
        </div>
      </nav>

      <Modal open={moreOpen} onClose={() => setMoreOpen(false)} title="Mehr" variant="sheet" size="sm">
        <ul className="-mx-2 flex flex-col">
          {moreItems.map((item) => {
            const Icon = item.icon;
            const active = isNavActive(item, pathname);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={() => setMoreOpen(false)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex min-h-12 items-center gap-3 rounded-md px-2 text-sm",
                    active
                      ? "font-semibold text-brand dark:text-brand-light"
                      : "text-zinc-800 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800"
                  )}
                >
                  <Icon className="h-5 w-5 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </Modal>

      <QuickAddModal
        open={quickOpen}
        onClose={() => setQuickOpen(false)}
        categories={categories}
        presets={presets}
        bankAccounts={bankAccounts}
        defaultPaymentMethod={defaultPaymentMethod}
      />
    </>
  );
}

function BarLink({ item, active, badge }: { item: NavItem; active: boolean; badge?: number }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      aria-label={badge ? `${item.label}, ${badge} zu prüfen` : undefined}
      className={cn(
        "relative flex min-h-12 flex-col items-center justify-center gap-1 text-xs",
        active
          ? "font-semibold text-brand dark:text-brand-light"
          : "text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
      )}
    >
      <Icon className={cn("h-5 w-5", active && "stroke-[2.5]")} aria-hidden="true" />
      <span className="leading-none">{item.label}</span>
      {badge !== undefined && (
        <span
          aria-hidden="true"
          className="absolute left-1/2 top-1 ml-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-semibold leading-none text-white"
        >
          {badgeText(badge)}
        </span>
      )}
    </Link>
  );
}
