/**
 * Entscheidet, ob ein `controllerchange` des Service Workers die Seite neu lädt.
 * Ohne Browser-Abhängigkeiten, damit es sich als Unit-Test prüfen lässt.
 */
export function createControllerChangeHandler({
  initiallyControlled,
  reload,
}: {
  /** Ob beim Laden der Seite schon ein Service Worker sie kontrollierte */
  initiallyControlled: boolean;
  reload: () => void;
}): () => void {
  let controlled = initiallyControlled;
  let reloading = false;
  return () => {
    // Erstes Einrichten: Wegen clientsClaim übernimmt der Service Worker die
    // offene Seite. Sie ist bereits aktuell; Neuladen würde Eingaben verwerfen.
    if (!controlled) {
      controlled = true;
      return;
    }
    if (reloading) return;
    reloading = true;
    reload();
  };
}
