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

## Nachtrag 2026-11-30: Phase 2

`Modal` kann jetzt alles, was die übrigen Dialoge brauchen (#105):

- Höchstens 90 % der Fensterhöhe; Kopf und Fußleiste bleiben stehen, nur der Inhalt scrollt.
- `onSubmit` legt Inhalt und Fußleiste in ein gemeinsames `<form>`, damit Enter und `type="submit"` in der Fußleiste absenden.
- Größen `xs` bis `2xl`, `ModalIcon` für das Symbol im Kopf.
- `closeDisabled` sperrt auch Escape, nicht nur den Schließen-Button.

Umgestellt in Schritten: zuerst Saldenabgleich, Duplikat-Prüfung und Kartenausgleich (#105), dann die Dialoge in den großen Ansichten, die Formular-Dialoge und zuletzt die Schnellerfassung. Die Variante als Bottom-Sheet und eine Beschriftung nur per `aria-label` kommen erst mit der Schnellerfassung, weil nur sie das braucht.

Die Command-Bar (`src/components/layout/command-bar.tsx`) bleibt eine eigene Hülle: Sie ist eine Befehlspalette ohne sichtbaren Titel, oben ausgerichtet und mit eigener Escape-Logik.

## Nachtrag 2026-11-30: Phase 2 abgeschlossen

Mit der Schnellerfassung (#111) ist Phase 2 abgeschlossen; außer der Command-Bar bauen keine Dialoge mehr eine eigene Hülle. Dafür kann `Modal` zusätzlich:

- `variant="sheet"`: auf dem Handy unten angedockt (oben gerundet, höchstens 92 % der Höhe, Abstand zum Home-Indikator, Griff), ab `sm` wie ein normaler Dialog.
- `ariaLabel` und `header` statt `title`: Beschriftung nur per `aria-label`, eigener Kopfinhalt (in der Schnellerfassung der Umschalter Ausgabe/Einnahme). Die Typen erlauben nur eine der beiden Formen.

Umgestellt wurden außerdem die Dialoge in den großen Ansichten (#107) und die Formular-Dialoge (#109).

## Nachtrag 2026-11-30: Phase 3 und 4 abgeschlossen

Phase 3 lief bereichsweise (#113, #115, #117, #119, #121, #123, #127, #129, #131): Aktionsknöpfe nutzen `Button` bzw. `buttonClasses()`, Standardfelder `Field`. Bewusst eigenes Markup behalten Umschalter, Chips, Symbol-Knöpfe, Listenzeilen und Felder mit Symbol im Feld (Anmeldung, Profil). Felder ohne sichtbares Label haben ein `aria-label`.

Farben: `blue-*` ist durch Markenklassen ersetzt (`bg-brand`, `text-brand`, `border-brand`, `ring-brand`, `accent-brand`, Transparenzen wie `bg-brand/12`). `@theme` definiert dazu `--color-brand-hover` (85 % Akzentfarbe, Rest Schwarz; Hover und kräftiger Text) und `--color-brand-light` (78 %, Rest Weiß; Text im Dunkelmodus). Klassen, die vorher echt blau blieben (z. B. `text-blue-800` in Hinweisleisten, Textmarkierung), folgen jetzt ebenfalls der Akzentfarbe.

Phase 4 (#133): Die `!important`-Regeln in `globals.css`, die `blue-*` auf die Akzentfarbe umbogen, sind entfernt. Ein Unit-Test stellt sicher, dass in `src/` (tsx, ts, css) kein `blue-*` mehr vorkommt. Blau erscheint nur noch, wo es aus Daten kommt (Kategorie- und Akzentfarben, Avatar) oder die Akzentfarbe selbst Blau ist.
