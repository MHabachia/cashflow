/**
 * Beobachtet die Service-Worker-Registrierung auf neue, wartende Versionen.
 * Ohne globale Browser-Objekte, damit es sich als Unit-Test prüfen lässt.
 */

export interface WorkerLike extends EventTarget {
  readonly state: string;
}

export interface RegistrationLike<W extends WorkerLike> extends EventTarget {
  readonly waiting: W | null;
  readonly installing: W | null;
  update(): Promise<unknown>;
}

export interface VisibilityDocument extends EventTarget {
  readonly visibilityState: string;
}

export function watchRegistration<W extends WorkerLike>({
  getRegistration,
  isControlled,
  onWaiting,
  onError,
  doc,
}: {
  getRegistration: () => Promise<RegistrationLike<W> | undefined>;
  /** Ob die Seite gerade von einem Service Worker kontrolliert wird */
  isControlled: () => boolean;
  onWaiting: (worker: W) => void;
  onError: (message: string, error: unknown) => void;
  doc: VisibilityDocument;
}): () => void {
  let stopped = false;
  let detach: (() => void) | null = null;

  getRegistration().then(
    (reg) => {
      // Löst erst nach dem Aufräumen auf: nichts mehr anmelden (#79)
      if (!reg || stopped) return;

      // Bereits wartende Version (z. B. nach Neustart des Browsers)
      if (reg.waiting && isControlled()) onWaiting(reg.waiting);

      const onUpdateFound = () => {
        const installing = reg.installing;
        if (!installing) return;
        // Der installierende Worker ist kurzlebig; sein Listener hält nichts dauerhaft fest.
        // Er kann aber nach dem Aufräumen noch feuern, daher die Prüfung auf `stopped`.
        installing.addEventListener("statechange", () => {
          if (!stopped && installing.state === "installed" && isControlled()) {
            onWaiting(reg.waiting ?? installing);
          }
        });
      };

      // Beim Zurückkehren in die App nach Updates suchen
      const onVisible = () => {
        if (doc.visibilityState !== "visible") return;
        // Offline schlägt das erwartbar fehl; die nächste Rückkehr versucht es erneut.
        reg.update().catch((error) => onError("Suche nach App-Update fehlgeschlagen", error));
      };

      reg.addEventListener("updatefound", onUpdateFound);
      doc.addEventListener("visibilitychange", onVisible);
      detach = () => {
        reg.removeEventListener("updatefound", onUpdateFound);
        doc.removeEventListener("visibilitychange", onVisible);
      };
    },
    (error) => onError("Service-Worker-Registrierung nicht lesbar", error),
  );

  return () => {
    stopped = true;
    detach?.();
    detach = null;
  };
}
