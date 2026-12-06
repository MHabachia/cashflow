# ADR 0005: Gestaltung „Kompakt“

- Status: abgeschlossen (2026-11-30)
- Datum: 2026-11-30

## Kontext

Nach dem UI-Baukasten (ADR 0004) sind Knöpfe, Felder und Dialoge einheitlich, die Oberfläche wirkt aber überladen: Unter fast jeder Überschrift steht ein Erklärsatz, fast jede Überschrift und Karte hat ein Symbol (rund 265 Symbole), Karten stecken in Karten, Hinweisleisten stapeln sich, Überschriften klingen nach Werbung („nahtlos abgleichen“, „Branding & Globale App-Konfiguration“) und Meldungen enden mit „!“. Fast alles ist gleich klein und gleich fett, die Zahlen heben sich nicht ab.

Es wurden zwei Richtungen für das Dashboard als Entwurf verglichen (Design-Leinwand „Cashflow Dashboard Entwürfe“):

1. **Ruhig:** eine große Zahl, viel Weißraum, kaum Rahmen, Navigation oben.
2. **Kompakt:** Kennzahlen-Leiste, Tabellen und Listen in gerahmten Panels, Seitenleiste am Desktop, untere Leiste mit „+“ auf dem Handy.

## Entscheidung

Richtung **Kompakt**. Sie zeigt bei vielen Buchungen mehr auf einen Blick und passt zur Nutzung als installierte App auf dem Handy.

Regeln:

- **Schrift:** Systemschrift (auf dem iPhone SF Pro, wirkt dort wie eine native App; kein Download beim Build). Größen 12 px (Nebeninfo), 14 px (Text, Tabellen), 20 px (Kennzahlen), 28 px (die eine große Zahl, Klasse `text-figure`). Gewichte 400, 500, 600, 700 für die große Zahl. Beträge immer mit `tabular-nums`.
- **Abstände:** 4-px-Schritte. Innerhalb eines Panels 12–16 px, zwischen Panels 16–20 px.
- **Panels:** Baustein `Panel` (`src/components/ui/panel.tsx`): weißer bzw. dunkler Grund, 1 px Rahmen (`zinc-200`, dunkel `zinc-800`), Ecken 6 px, Kopfzeile mit Titel links und höchstens einer Aktion rechts. Keine Karte in einer Karte; keine Schatten.
- **Farbe:** Akzentfarbe nur für Aktionen, Auswahl und Fortschritt. Grün für Zuflüsse, Rot für Überschreitungen und negative Salden, sonst Grautöne.
- **Symbole:** nur in der Navigation und bei Symbol-Knöpfen (mit `aria-label`), nicht vor Überschriften oder in Kennzahlen.
- **Texte:** nach `docs/schreibstil.md`.
- **Navigation:** Handy mit unterer Leiste (Übersicht, Umsätze, „+“, Konten, Mehr), Desktop mit Seitenleiste.
- **Dashboard:** feste Anordnung (Kennzahlen, Zu prüfen, Budgets, Letzte Buchungen, Konten), nicht mehr anpassbar. Prognose, Verlauf und Kategorien gehören zu Berichte, Sparziele zu Konten.
- **Dunkelmodus** bleibt; jede Farbe hat eine dunkle Entsprechung.

## Alternativen

- **Ruhig:** wirkt aufgeräumter, zeigt aber weniger und braucht bei vielen Buchungen mehr Scrollen.
- **Schrift Inter** (über `next/font`): wie in den Entwürfen, aber ein Download beim Build und auf dem iPhone weniger nativ.
- **Anpassbares Dashboard behalten:** mehr Aufwand und mehr Unruhe; die meisten Widgets haben eine eigene Fachseite.

## Folgen

- Die Umstellung erfolgt schrittweise: Grundlage, Navigation, Dashboard, Texte, übrige Seiten. Bis dahin stehen alte und neue Gestaltung nebeneinander.
- `Section` (`src/components/ui/finance.tsx`) wird durch `Panel` ersetzt und danach entfernt.
- E2E-Tests, die sich auf entfallende Texte oder Bedienelemente beziehen, werden an die neue Oberfläche angepasst, ohne Abläufe aus der Prüfung zu nehmen.
