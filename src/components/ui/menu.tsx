"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { MoreHorizontal } from "lucide-react";
import { nextMenuIndex } from "@/lib/menu-keyboard";
import { cn } from "@/lib/utils";

export type MenuEntry =
  | {
      label: string;
      icon?: ReactNode;
      onSelect: () => void;
      /** Rot, z. B. für Löschen */
      tone?: "danger";
      disabled?: boolean;
    }
  | { separator: true };

const isSeparator = (entry: MenuEntry): entry is { separator: true } => "separator" in entry;

/**
 * Menü-Button „⋯“ für seltene Aktionen (WAI-ARIA-Muster „Menu Button“).
 *
 * - Auslöser 44 × 44 px mit aria-haspopup, aria-expanded und `label` als Namen
 * - Beim Öffnen liegt der Fokus auf dem ersten Eintrag; Pfeil hoch/runter,
 *   Pos1 und Ende wechseln, Escape schließt und fokussiert den Auslöser
 * - Klick außerhalb oder Tab schließt das Menü
 *
 * Nach der Auswahl geht der Fokus zurück auf den Auslöser, bevor die Aktion
 * läuft. Öffnet die Aktion einen Dialog, kehrt der Fokus danach dorthin zurück.
 */
export function Menu({
  label,
  items,
  className,
}: {
  /** Name des Auslösers für Screenreader, z. B. „Weitere Aktionen für Girokonto“ */
  label: string;
  items: MenuEntry[];
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // Auswählbare Einträge in Anzeigereihenfolge (Index in `items`)
  const enabled = items.flatMap((entry, index) => (!isSeparator(entry) && !entry.disabled ? [index] : []));
  // Für den Effekt beim Öffnen: aktuelle Einträge lesen, ohne bei jeder
  // neuen items-Liste (neues Array pro Render) erneut zu fokussieren
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  useEffect(() => {
    if (!open) return;
    itemRefs.current[enabledRef.current[0]]?.focus();

    function onPointerDown(e: PointerEvent) {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  function close(returnFocus: boolean) {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  }

  function onMenuKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close(true);
      return;
    }
    if (e.key === "Tab") {
      setOpen(false);
      return;
    }
    const current = enabled.findIndex((index) => itemRefs.current[index] === document.activeElement);
    const next = nextMenuIndex(current === -1 ? 0 : current, e.key, enabled.length);
    if (next === null) return;
    e.preventDefault();
    itemRefs.current[enabled[next]]?.focus();
  }

  function onTriggerKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    if (e.key === "ArrowDown" && !open) {
      e.preventDefault();
      setOpen(true);
    }
  }

  return (
    <div ref={containerRef} className={cn("relative", className)}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={onTriggerKeyDown}
        className="inline-flex items-center justify-center min-w-11 min-h-11 rounded-lg text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-800 transition cursor-pointer"
      >
        <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={label}
          onKeyDown={onMenuKeyDown}
          className="absolute right-0 top-full mt-1 z-30 min-w-52 py-1 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-lg"
        >
          {items.map((entry, index) =>
            isSeparator(entry) ? (
              <div key={`sep-${index}`} role="separator" className="my-1 border-t border-zinc-100 dark:border-zinc-800" />
            ) : (
              <button
                key={entry.label}
                ref={(el) => {
                  itemRefs.current[index] = el;
                }}
                type="button"
                role="menuitem"
                tabIndex={-1}
                disabled={entry.disabled}
                onClick={() => {
                  close(true);
                  entry.onSelect();
                }}
                className={cn(
                  "w-full min-h-11 px-4 py-2 text-sm text-left flex items-center gap-2.5 transition cursor-pointer",
                  "hover:bg-zinc-50 dark:hover:bg-zinc-800/70 focus:bg-zinc-50 dark:focus:bg-zinc-800/70 focus:outline-none",
                  "disabled:opacity-50 disabled:cursor-not-allowed",
                  entry.tone === "danger" ? "text-red-600 dark:text-red-400" : "text-zinc-700 dark:text-zinc-300"
                )}
              >
                {entry.icon}
                <span>{entry.label}</span>
              </button>
            )
          )}
        </div>
      )}
    </div>
  );
}
