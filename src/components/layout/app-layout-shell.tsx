import React from "react";

/**
 * Seitengerüst (ADR 0005): Kopfzeile oben, am Desktop die Seitenleiste links
 * neben dem Inhalt, auf dem Handy die untere Leiste.
 */
export function AppLayoutShell({
  header,
  commandBar,
  sideNav,
  bottomNav,
  announcement,
  pwaStatusBar,
  children,
}: {
  header: React.ReactNode;
  commandBar: React.ReactNode;
  sideNav: React.ReactNode;
  bottomNav: React.ReactNode;
  announcement?: React.ReactNode;
  pwaStatusBar: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    // Unten Platz für die Leiste (h-16) und den Home-Indikator
    <div className="min-h-dvh flex flex-col bg-zinc-50 dark:bg-zinc-950 pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-10">
      {header}
      {commandBar}
      <div className="flex-1 w-full mx-auto max-w-2xl lg:max-w-7xl lg:flex lg:gap-8 lg:px-4">
        <aside className="hidden lg:block w-56 shrink-0 py-4 lg:sticky lg:top-14 lg:self-start lg:h-[calc(100dvh-3.5rem)]">
          {sideNav}
        </aside>
        <main className="flex-1 min-w-0 px-4 lg:px-0 py-4 space-y-4">
          {announcement}
          {pwaStatusBar}
          {children}
        </main>
      </div>
      {bottomNav}
    </div>
  );
}
