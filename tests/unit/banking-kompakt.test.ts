import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

/**
 * Konten und Sparziele nach ADR 0005 (Gestaltung „Kompakt“):
 * Salden-Leiste im Rahmen, Panels je Bank und für Sparziele,
 * Fortschrittsbalken in Akzentfarbe (bg-brand), keine Deko-Icons in den Zeilen.
 */

const read = (file: string) => fs.readFileSync(file, "utf8");

describe("Konten und Sparziele Kompakt (ADR 0005)", () => {
  it("fasst verbundene Banken und den Leerzustand auf /banking in Panels", () => {
    const source = read("src/components/banking/banking-hub-view.tsx");
    assert.match(source, /<Panel[\s\S]*?title=\{bank\.institutionName\}[\s\S]*?flush/);
    assert.match(source, /<Panel title="Noch keine Konten">/);
  });

  it("benennt die Gruppe manueller Konten ohne „&“ als „Manuelle Konten“", () => {
    const source = read("src/app/(app)/banking/page.tsx");
    assert.match(source, /institutionName: "Manuelle Konten"/);
  });

  it("fasst Sparziele in ein Panel mit Fortschrittsbalken in Akzentfarbe (bg-brand) und ohne Zeilen-Icon", () => {
    const source = read("src/components/savings/savings-goals-section.tsx");
    assert.match(source, /<Panel[\s\S]*?title="Sparziele"/);
    assert.match(source, /className="h-full rounded-full bg-brand"/);
    assert.doesNotMatch(source, /ICON_MAP/);
  });
});
