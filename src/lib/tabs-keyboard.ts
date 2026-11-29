/**
 * Tastatursteuerung für Tabs nach dem WAI-ARIA-Muster „Tabs“:
 * Pfeil links/rechts wechselt zum vorigen/nächsten Tab (mit Umlauf),
 * Pos1/Ende springt zum ersten/letzten. Andere Tasten: null.
 */
export function nextTabIndex(current: number, key: string, count: number): number | null {
  if (count <= 0) return null;
  switch (key) {
    case "ArrowRight":
      return (current + 1) % count;
    case "ArrowLeft":
      return (current - 1 + count) % count;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}
