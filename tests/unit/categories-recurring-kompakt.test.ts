import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

/**
 * Kategorien und Fixkosten nach ADR 0005 (Gestaltung „Kompakt“):
 * Panels statt eigener Abschnitte/Section, Fortschrittsbalken in Akzentfarbe (bg-brand),
 * keine Deko-Icons in den Zeilen, aria-label an den Budget-Betragsfeldern.
 */

const read = (file: string) => fs.readFileSync(file, "utf8");

describe("Kategorien und Fixkosten Kompakt (ADR 0005)", () => {
  it("nutzt Panel statt Section im Fixkosten-Kalender und bei den Abo-Vorschlägen", () => {
    const calendar = read("src/components/recurring/fixed-cost-calendar.tsx");
    assert.match(calendar, /<Panel\b/);
    assert.doesNotMatch(calendar, /components\/ui\/finance/);

    const suggestions = read("src/components/recurring/subscription-suggestions.tsx");
    assert.match(suggestions, /<Panel title="Erkannte Abos und Verträge" flush>/);
  });

  it("fasst Feste Einnahmen und Fixkosten in Panels mit bg-brand-Tracker und ohne Zeilen-Icons", () => {
    const source = read("src/components/recurring/fixed-costs-view.tsx");
    assert.match(source, /<Panel[\s\S]*?title="Feste Einnahmen"[\s\S]*?flush/);
    assert.match(source, /<Panel[\s\S]*?title="Fixkosten"[\s\S]*?flush/);
    assert.match(source, /className="bg-brand h-full rounded-full"/);
    assert.doesNotMatch(source, /CategoryIcon/);
  });

  it("nutzt Panels in allen 4 Tabs der Kategorien-Ansicht und setzt aria-label an den Budget-Feldern", () => {
    const source = read("src/components/categories/categories-presets-view.tsx");
    for (const title of ["Vorlagen", "Kategorien", "Monatslimits", "Regeln"]) {
      assert.match(source, new RegExp(`<Panel title="${title}" flush>`), `Panel „${title}“ fehlt`);
    }
    assert.match(source, /aria-label="Monatsbudget für alle Kategorien in Euro"/);
    assert.match(source, /aria-label=\{`Monatsbudget für \$\{c\.name\} in Euro`\}/);
  });
});
