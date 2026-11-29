"use client";

import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { createControllerChangeHandler } from "./controller-change";
import { watchRegistration } from "./registration-watch";

/**
 * Zeigt einen Hinweis, sobald eine neue App-Version installiert ist.
 * Der neue Service Worker übernimmt erst nach Klick auf „Aktualisieren“,
 * damit laufende Eingaben nicht durch ein automatisches Neuladen verloren gehen.
 */
export function SwUpdateNotifier() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);

  useEffect(() => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;

    const onControllerChange = createControllerChangeHandler({
      initiallyControlled: navigator.serviceWorker.controller !== null,
      reload: () => window.location.reload(),
    });
    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

    const stopWatching = watchRegistration({
      getRegistration: () => navigator.serviceWorker.getRegistration(),
      isControlled: () => navigator.serviceWorker.controller !== null,
      onWaiting: setWaiting,
      onError: (message, error) => console.warn(`[PWA] ${message}:`, error),
      doc: document,
    });

    return () => {
      stopWatching();
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
    };
  }, []);

  if (!waiting) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="bg-blue-500/10 border border-blue-500/25 text-blue-800 dark:text-blue-300 px-4 py-2.5 rounded-2xl text-xs font-medium flex items-center justify-between gap-2"
    >
      <span>Eine neue Version der App ist verfügbar.</span>
      <button
        type="button"
        onClick={() => waiting.postMessage({ type: "SKIP_WAITING" })}
        className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold"
      >
        <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
        Aktualisieren
      </button>
    </div>
  );
}
