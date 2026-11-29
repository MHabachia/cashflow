"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * false auf dem Server und während der Hydrierung, danach true.
 *
 * Formulare mit onSubmit funktionieren erst nach der Hydrierung. Vorher
 * würde der Browser nativ absenden: auf /login blockiert die CSP das ohne
 * Meldung, auf anderen Seiten lädt die Seite neu und die Felder sind leer
 * (#91). Absende-Buttons daher mit `disabled={!hydrated}` sperren; bei
 * gesperrtem Standard-Button sendet auch Enter nichts ab.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false
  );
}
