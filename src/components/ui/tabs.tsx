"use client";

import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { nextTabIndex } from "@/lib/tabs-keyboard";
import { cn } from "@/lib/utils";

export interface TabItem<T extends string> {
  id: T;
  label: ReactNode;
  icon?: ReactNode;
}

const tabId = (base: string, id: string) => `${base}-tab-${id}`;
const panelId = (base: string) => `${base}-panel`;

/**
 * Tab-Leiste mit role="tablist"/"tab", aria-selected und Pfeiltasten.
 * Nur der aktive Tab ist per Tab-Taste erreichbar; Pfeiltasten wechseln
 * und aktivieren den Nachbarn. Den Inhalt in <TabPanel> mit derselben
 * `id` rendern.
 *
 *   const tabsId = useId();
 *   <Tabs id={tabsId} label="Bereiche" tabs={…} value={tab} onChange={setTab} />
 *   <TabPanel tabsId={tabsId} value={tab}>…</TabPanel>
 */
export function Tabs<T extends string>({
  id,
  label,
  tabs,
  value,
  onChange,
  className,
}: {
  id: string;
  /** Name der Tab-Leiste für Screenreader */
  label: string;
  tabs: TabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Container-Klassen, z. B. Hintergrund und Spaltenzahl */
  className?: string;
}) {
  const buttonsRef = useRef<(HTMLButtonElement | null)[]>([]);

  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next = nextTabIndex(index, e.key, tabs.length);
    if (next === null) return;
    e.preventDefault();
    onChange(tabs[next].id);
    buttonsRef.current[next]?.focus();
  }

  return (
    <div role="tablist" aria-label={label} className={cn("rounded-lg p-1.5 grid gap-1.5", className)}>
      {tabs.map((tab, index) => {
        const selected = tab.id === value;
        return (
          <button
            key={tab.id}
            ref={(el) => {
              buttonsRef.current[index] = el;
            }}
            type="button"
            role="tab"
            id={tabId(id, tab.id)}
            aria-selected={selected}
            aria-controls={panelId(id)}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(tab.id)}
            onKeyDown={(e) => onKeyDown(e, index)}
            className={cn(
              "py-2.5 px-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer",
              selected ? "bg-brand text-white" : "text-zinc-600 dark:text-zinc-400"
            )}
          >
            {tab.icon}
            <span className="truncate">{tab.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Inhalt des aktiven Tabs, verknüpft mit seiner Tab-Schaltfläche. */
export function TabPanel({ tabsId, value, children }: { tabsId: string; value: string; children: ReactNode }) {
  return (
    <div role="tabpanel" id={panelId(tabsId)} aria-labelledby={tabId(tabsId, value)}>
      {children}
    </div>
  );
}
