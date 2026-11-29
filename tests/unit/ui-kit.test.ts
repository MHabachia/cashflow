import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { nextTabIndex } from "../../src/lib/tabs-keyboard";
import { elements } from "./helpers/jsx-source";

/**
 * UI-Baukasten (src/components/ui): Tastatursteuerung der Tabs als Logik,
 * ARIA-Verknüpfungen der Komponenten über den Quelltext (wie button-names).
 */

const read = (file: string) => fs.readFileSync(file, "utf8");

describe("Tabs: Pfeiltasten", () => {
  it("wechselt mit Pfeil rechts/links und läuft an den Enden um", () => {
    assert.equal(nextTabIndex(0, "ArrowRight", 3), 1);
    assert.equal(nextTabIndex(2, "ArrowRight", 3), 0);
    assert.equal(nextTabIndex(1, "ArrowLeft", 3), 0);
    assert.equal(nextTabIndex(0, "ArrowLeft", 3), 2);
  });

  it("springt mit Pos1/Ende zum ersten/letzten Tab", () => {
    assert.equal(nextTabIndex(2, "Home", 4), 0);
    assert.equal(nextTabIndex(0, "End", 4), 3);
  });

  it("ignoriert andere Tasten und leere Leisten", () => {
    assert.equal(nextTabIndex(0, "Enter", 3), null);
    assert.equal(nextTabIndex(0, "ArrowDown", 3), null);
    assert.equal(nextTabIndex(0, "ArrowRight", 0), null);
  });
});

describe("UI-Baukasten: ARIA im Quelltext", () => {
  it("Tabs setzt tablist, tab, aria-selected, aria-controls und nur den aktiven Tab in die Tab-Reihenfolge", () => {
    const source = read("src/components/ui/tabs.tsx");
    assert.match(source, /role="tablist"[^>]*aria-label=\{label\}/);
    const [tab] = elements(source, "button");
    assert.ok(tab, "Tab-Button fehlt");
    for (const attr of ['role="tab"', "aria-selected={selected}", "aria-controls=", "tabIndex={selected ? 0 : -1}"]) {
      assert.ok(tab.openTag.includes(attr), `Tab-Button ohne ${attr}`);
    }
    assert.match(source, /role="tabpanel"[^>]*aria-labelledby=/);
  });

  it("Modal ist ein Dialog mit Titel-Verknüpfung über useDialogA11y", () => {
    const source = read("src/components/ui/modal.tsx");
    assert.match(source, /useDialogA11y\(\{ open, onClose \}\)/);
    assert.match(source, /\{\.\.\.dialogProps\}/);
    assert.match(source, /<h3 id=\{titleId\}/);
  });

  it("Field verknüpft Hinweis und Fehler mit der Eingabe", () => {
    const source = read("src/components/ui/field.tsx");
    for (const tag of ["input", "select", "textarea"]) {
      const [control] = elements(source, tag);
      assert.ok(control, `<${tag}> fehlt`);
      for (const attr of ["id={controlId}", "aria-describedby={describedBy}", "aria-invalid={invalid}"]) {
        assert.ok(control.openTag.includes(attr), `<${tag}> ohne ${attr}`);
      }
    }
  });

  it("Button sperrt sich während loading und meldet aria-busy", () => {
    const source = read("src/components/ui/button.tsx");
    const [button] = elements(source, "button");
    assert.ok(button.openTag.includes("disabled={disabled || loading}"));
    assert.ok(button.openTag.includes("aria-busy={loading || undefined}"));
  });

  it("Kategorien und Admin nutzen die Tabs-Komponente statt eigener Tab-Buttons", () => {
    for (const file of [
      "src/components/categories/categories-presets-view.tsx",
      "src/components/admin/admin-dashboard-view.tsx",
    ]) {
      const source = read(file);
      assert.match(source, /<Tabs\b/, `${file} ohne <Tabs>`);
      assert.match(source, /<TabPanel\b/, `${file} ohne <TabPanel>`);
      assert.doesNotMatch(source, /onClick=\{\(\) => setActiveTab\(/, `${file} hat noch eigene Tab-Buttons`);
    }
  });
});
