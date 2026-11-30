import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

/**
 * Umsätze und Umsätze prüfen nach ADR 0005 (Gestaltung „Kompakt“):
 * Panels mit 1-px-Rahmen, Tabelle ab sm, kompakte Liste auf dem Handy,
 * keine Kategorie-Deko-Icons in den Umsatzzeilen.
 */

const read = (file: string) => fs.readFileSync(file, "utf8");

describe("Umsätze Kompakt (ADR 0005)", () => {
  it("fasst die Buchungsliste in ein Panel mit Tabelle ab sm und Handy-Liste", () => {
    const source = read("src/components/transactions/transactions-view.tsx");
    assert.match(source, /<Panel[^>]*title="Buchungen"[^>]*flush/);
    assert.match(source, /<table className="w-full text-sm">/);
    for (const col of ["Datum", "Beschreibung", "Kategorie", "Betrag"]) {
      assert.match(source, new RegExp(`<th[^>]*>${col}</th>`), `Tabellenspalte „${col}“ fehlt`);
    }
  });

  it("zeigt keine Kategorie-Symbole (CategoryIcon) und kein Ordner-Emoji mehr in den Umsatzzeilen", () => {
    const source = read("src/components/transactions/transactions-view.tsx");
    assert.doesNotMatch(source, /CategoryIcon/);
    assert.doesNotMatch(source, /📁/);
  });

  it("fasst offene Umsätze in inbox-view.tsx in ein Panel ohne Deko-Symbol im Leerzustand", () => {
    const source = read("src/components/inbox/inbox-view.tsx");
    assert.match(source, /<Panel[^>]*title="Offene Umsätze"[^>]*flush/);
    assert.doesNotMatch(source, /<Inbox\b/);
  });
});
