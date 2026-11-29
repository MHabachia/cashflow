# ADR 0004: Eigener UI-Baukasten auf Tailwind

- Status: angenommen
- Datum: 2026-11-29

## Kontext

Die Oberfläche soll für Nutzer einfach und einheitlich bleiben. Im Code gab es dafür keine gemeinsamen Bausteine:

- **Modals:** 18 eigene Modal-Hüllen (`fixed inset-0`) in 14 Komponenten. Alle nutzen `useDialogA11y`, bauen Overlay, Kopf und Schließen-Button aber jedes Mal neu.
- **Buttons und Felder:** über 200 Primär-Buttons und 135 Eingabefelder mit Klassen von Hand, in mehreren leicht abweichenden Varianten.
- **Tabs:** ohne `role="tab"`, `aria-selected` und Pfeiltasten.
- **Fehler in Formularen:** erscheinen nur als Toast und sind nicht mit dem Feld verknüpft (`aria-invalid`, `aria-describedby`).
- **Markenfarbe:** `globals.css` überschreibt `blue-*`-Klassen mit `!important`, damit sie greift.

## Alternativen

1. **Radix UI (Primitives):** ausgereifte Barrierefreiheit für Dialog, Tabs und Menüs. Dafür mehrere neue Pakete mit eigenem Update-Rhythmus, und die Fokusführung ist mit `useDialogA11y` bereits gelöst.
2. **shadcn/ui:** fertige Vorlagen, bringt aber Radix und `class-variance-authority` mit sowie einen eigenen Stil, der an die bestehende Optik angepasst werden müsste.
3. **Eigene Komponenten auf Tailwind:** keine neuen Abhängigkeiten, Optik aus den häufigsten vorhandenen Varianten übernommen. Die Barrierefreiheit müssen wir selbst pflegen.

## Entscheidung

Option 3. In `src/components/ui/` liegen:

- `Button` und `buttonClasses()`: Varianten `primary` (Markenfarbe über `bg-brand`), `secondary`, `danger` und `ghost`, Größen `sm` und `md`, Zustand `loading` mit `aria-busy`.
- `Field` mit `Input`, `Select` und `Textarea`: Label, Hinweis und Fehler sind automatisch mit der Eingabe verknüpft. `FieldError` dient Feldern mit eigenem Aufbau.
- `Modal`: Overlay, Kopf und Fußleiste, die Fokusführung kommt aus `useDialogA11y`.
- `Tabs` und `TabPanel`: ARIA-Muster „Tabs“ mit Pfeiltasten, Pos1 und Ende (Logik in `src/lib/tabs-keyboard.ts`).
- `Menu`: Menü-Button „⋯“ für seltene Aktionen nach dem ARIA-Muster „Menu Button“ (Pfeiltasten, Escape, Klick außerhalb schließt; Logik in `src/lib/menu-keyboard.ts`). Zuerst eingesetzt in den Kontozeilen der Banking-Seite (#95).

Neue und geänderte Oberflächen nutzen diese Bausteine. Bestehende Stellen werden schrittweise umgestellt:

- **Phase 1:** Bestätigungsdialog, Tabs in Kategorien und Admin-Bereich, Betragsfeld der Schnellerfassung.
- **Phase 2:** die übrigen Modals.
- **Phase 3:** Buttons und Felder in den großen Ansichten.
- **Phase 4:** Wenn keine `blue-*`-Klassen mehr für Aktionen genutzt werden, die `!important`-Regeln in `globals.css` entfernen.

## Folgen

- Einheitliche Optik und ARIA-Attribute an einer Stelle; Reviews können „Baustein statt Klassen von Hand“ verlangen.
- Bis zum Abschluss der Umstellung existieren alte und neue Varianten nebeneinander.
- Quelltext-Tests (`tests/unit/ui-kit.test.ts`) sichern die ARIA-Verknüpfungen der Bausteine.
