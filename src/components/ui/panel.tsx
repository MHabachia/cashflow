import Link from "next/link";
import { useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Gerahmter Bereich mit Kopfzeile (ADR 0005): Titel links, höchstens eine
 * Aktion rechts, darunter der Inhalt. Keine Panels in Panels, keine Schatten.
 *
 * `flush` lässt den Innenabstand weg, damit Tabellen und Listen bis an den
 * Rahmen reichen und ihre Zeilen selbst einrücken.
 */
export function Panel({
  title,
  action,
  flush = false,
  className,
  children,
}: {
  title: ReactNode;
  /** Link rechts in der Kopfzeile, z. B. „Alle anzeigen“ */
  action?: { href: string; label: string } | ReactNode;
  flush?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const titleId = useId();

  return (
    <section
      aria-labelledby={titleId}
      className={cn(
        "rounded-md border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900",
        className
      )}
    >
      <div className="flex min-h-11 items-center justify-between gap-3 border-b border-zinc-200 px-4 dark:border-zinc-800">
        <h2 id={titleId} className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          {title}
        </h2>
        {isLinkAction(action) ? (
          <Link
            href={action.href}
            className="shrink-0 py-2.5 text-xs font-medium text-brand hover:underline dark:text-brand-light"
          >
            {action.label}
          </Link>
        ) : (
          action
        )}
      </div>
      <div className={cn(!flush && "p-4")}>{children}</div>
    </section>
  );
}

function isLinkAction(action: unknown): action is { href: string; label: string } {
  return (
    typeof action === "object" &&
    action !== null &&
    "href" in action &&
    "label" in action &&
    typeof (action as { href: unknown }).href === "string"
  );
}
