/**
 * Tastatursteuerung für Menüs nach dem WAI-ARIA-Muster „Menu Button“:
 * Pfeil runter/hoch wechselt zum nächsten/vorigen Eintrag (mit Umlauf),
 * Pos1/Ende springt zum ersten/letzten. Andere Tasten: null.
 * `count` ist die Zahl der auswählbaren (nicht gesperrten) Einträge.
 */
export function nextMenuIndex(current: number, key: string, count: number): number | null {
  if (count <= 0) return null;
  switch (key) {
    case "ArrowDown":
      return (current + 1) % count;
    case "ArrowUp":
      return (current - 1 + count) % count;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}
