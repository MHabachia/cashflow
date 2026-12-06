import Link from "next/link";
import { ListOrdered, Repeat } from "lucide-react";
import { cn } from "@/lib/utils";

const TABS = [
  { key: "transactions", href: "/transactions", label: "Umsätze", icon: ListOrdered },
  { key: "recurring", href: "/recurring", label: "Fixkosten", icon: Repeat },
] as const;

/**
 * Umschalter zwischen Umsätzen und Fixkosten. Steht auf beiden Seiten ganz
 * oben, damit er nicht je nach Seite an eine andere Stelle springt.
 */
export function TransactionsSubnav({ active }: { active: (typeof TABS)[number]["key"] }) {
  return (
    <nav
      aria-label="Umsätze und Fixkosten"
      className="flex items-center gap-1 p-1 bg-zinc-100 dark:bg-zinc-800/80 rounded-lg w-fit"
    >
      {TABS.map((tab) => {
        const Icon = tab.icon;
        const isActive = tab.key === active;
        return (
          <Link
            key={tab.key}
            href={tab.href}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition",
              isActive
                ? "bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
                : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
            )}
          >
            <Icon className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{tab.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
