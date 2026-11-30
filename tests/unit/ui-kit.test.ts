import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { nextTabIndex } from "../../src/lib/tabs-keyboard";
import { nextMenuIndex } from "../../src/lib/menu-keyboard";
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
    assert.match(source, /useDialogA11y\(\{ open, onClose: /);
    assert.match(source, /\{\.\.\.dialogProps\}/);
    assert.match(source, /<h3 id=\{titleId\}/);
  });

  it("Modal sperrt mit closeDisabled Schließen-Button und Escape", () => {
    const source = read("src/components/ui/modal.tsx");
    // Ohne onClose reagiert useDialogA11y nicht auf Escape
    assert.match(source, /useDialogA11y\(\{ open, onClose: closeDisabled \? undefined : onClose \}\)/);
    const close = elements(source, "button").find(({ openTag }) => openTag.includes('aria-label="Schließen"'));
    assert.ok(close, "Schließen-Button fehlt");
    assert.ok(close.openTag.includes("disabled={closeDisabled}"), "Schließen-Button ohne disabled={closeDisabled}");
  });

  it("Modal legt mit onSubmit Inhalt und Fußleiste in ein gemeinsames Formular", () => {
    const source = read("src/components/ui/modal.tsx");
    const [form] = elements(source, "form");
    assert.ok(form, "<form> fehlt");
    assert.ok(form.openTag.includes("onSubmit={onSubmit}"));
    assert.equal(form.inner.trim(), "{body}", "Formular umschließt nicht Inhalt und Fußleiste");
    assert.match(source, /const body = \([\s\S]*?\{children &&[\s\S]*?\{footer &&[\s\S]*?\);/);
  });

  it("Modal hat eine Bottom-Sheet-Variante für das Handy", () => {
    const source = read("src/components/ui/modal.tsx");
    assert.match(source, /variant\?: "dialog" \| "sheet"/);
    assert.match(source, /items-end sm:items-center/, "Sheet nicht unten angedockt");
    assert.match(source, /rounded-t-3xl/);
    assert.match(source, /max-h-\[92dvh\]/);
    assert.match(source, /env\(safe-area-inset-bottom\)/, "Sheet ohne Abstand zum Home-Indikator");
  });

  it("Modal ohne sichtbaren Titel heißt per aria-label statt aria-labelledby", () => {
    const source = read("src/components/ui/modal.tsx");
    assert.match(source, /\{ "aria-labelledby": undefined, "aria-label": props\.ariaLabel \}/);
    // labelProps muss nach dialogProps stehen, sonst gewinnt aria-labelledby aus dem Hook
    assert.match(source, /\{\.\.\.dialogProps\}\s*\{\.\.\.labelProps\}/);
  });

  it("Schnellerfassung ist ein Bottom-Sheet mit Namen und räumt beim Schließen auf", () => {
    const source = read("src/components/transactions/quick-add-modal.tsx");
    assert.match(source, /variant="sheet"/);
    assert.match(source, /ariaLabel=\{editTransaction \? "Buchung bearbeiten" : "Buchung erfassen"\}/);
    // Escape und Schließen-Button laufen über denselben Weg, der ein neues Belegfoto wieder löscht
    assert.match(source, /onClose=\{handleCancelModal\}/);
  });

  it("Umgestellte Dialoge nutzen Modal statt eigener Hülle (Phase 2)", () => {
    for (const file of [
      "src/components/banking/balance-reconciliation-modal.tsx",
      "src/components/banking/account-transfer-modal.tsx",
      "src/components/tools/duplicate-finder-modal.tsx",
      "src/components/savings/savings-goals-section.tsx",
      "src/components/transactions/transactions-view.tsx",
      "src/components/banking/banking-hub-view.tsx",
      "src/components/dashboard/dashboard-widget-system.tsx",
      "src/components/categories/categories-presets-view.tsx",
      "src/components/banking/manual-account-modal.tsx",
      "src/components/transactions/statement-import-modal.tsx",
      "src/components/transactions/split-modal.tsx",
      "src/components/recurring/create-recurring-modal.tsx",
      "src/components/transactions/quick-add-modal.tsx",
    ]) {
      const source = read(file);
      assert.match(source, /<Modal\b/, `${file} ohne <Modal>`);
      assert.doesNotMatch(source, /fixed inset-0/, `${file} baut noch eine eigene Overlay-Hülle`);
      assert.doesNotMatch(source, /useDialogA11y/, `${file} nutzt useDialogA11y noch direkt`);
    }
  });

  it("Umgestellte Bereiche nutzen Markenklassen statt blue-* (Phase 3)", () => {
    // blue-* wird nur über !important-Regeln in globals.css zur Markenfarbe; Phase 4 entfernt diese
    for (const file of [
      "src/components/transactions/transactions-view.tsx",
      "src/components/transactions/quick-add-modal.tsx",
      "src/components/transactions/split-modal.tsx",
      "src/components/transactions/statement-import-modal.tsx",
      "src/components/inbox/inbox-view.tsx",
      "src/components/recurring/fixed-costs-view.tsx",
      "src/components/recurring/subscription-suggestions.tsx",
      "src/components/recurring/create-recurring-modal.tsx",
      "src/components/banking/banking-hub-view.tsx",
      "src/components/banking/manual-account-modal.tsx",
      "src/components/banking/account-transfer-modal.tsx",
      "src/components/banking/balance-reconciliation-modal.tsx",
      "src/app/(app)/page.tsx",
      "src/components/dashboard/dashboard-widget-system.tsx",
      "src/components/savings/savings-goals-section.tsx",
      "src/components/tools/tools-hub-view.tsx",
      "src/components/reports/annual-report-view.tsx",
      "src/components/reports/multi-month-forecast.tsx",
      "src/app/(app)/info/page.tsx",
      "src/components/categories/categories-presets-view.tsx",
      "src/components/admin/admin-dashboard-view.tsx",
      "src/components/settings/notification-card.tsx",
      "src/components/settings/passkey-card.tsx",
      "src/components/settings/password-change-card.tsx",
      "src/components/settings/recovery-codes-card.tsx",
      "src/components/settings/two-factor-card.tsx",
      "src/components/settings/user-profile-editor.tsx",
      "src/app/(auth)/login/page.tsx",
      "src/app/(auth)/register/page.tsx",
      "src/app/(auth)/forgot-password/page.tsx",
      "src/app/(auth)/reset-password/page.tsx",
      "src/components/auth/new-password-fields.tsx",
      "src/app/~offline/page.tsx",
    ]) {
      const source = read(file);
      const hits = source.match(/\bblue-\d+/g) ?? [];
      assert.equal(hits.length, 0, `${file} enthält noch ${hits.join(", ")}`);
    }
  });

  it("Markenfarben für Hover und Dark-Mode sind im Theme definiert", () => {
    const css = read("src/app/globals.css");
    assert.match(css, /--color-brand-hover: color-mix\(in srgb, var\(--brand-primary\) 85%, black\);/);
    assert.match(css, /--color-brand-light: color-mix\(in srgb, var\(--brand-primary\) 78%, white\);/);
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

describe("Menu: Pfeiltasten", () => {
  it("wechselt mit Pfeil runter/hoch und läuft an den Enden um", () => {
    assert.equal(nextMenuIndex(0, "ArrowDown", 3), 1);
    assert.equal(nextMenuIndex(2, "ArrowDown", 3), 0);
    assert.equal(nextMenuIndex(0, "ArrowUp", 3), 2);
  });

  it("springt mit Pos1/Ende und ignoriert andere Tasten", () => {
    assert.equal(nextMenuIndex(2, "Home", 3), 0);
    assert.equal(nextMenuIndex(0, "End", 3), 2);
    assert.equal(nextMenuIndex(0, "ArrowRight", 3), null);
    assert.equal(nextMenuIndex(0, "ArrowDown", 0), null);
  });
});

describe("Menu und Banking: ARIA im Quelltext", () => {
  it("Menu-Auslöser hat Namen, aria-haspopup und aria-expanded; Einträge sind menuitem", () => {
    const source = read("src/components/ui/menu.tsx");
    const [trigger, item] = elements(source, "button");
    for (const attr of ["aria-label={label}", 'aria-haspopup="menu"', "aria-expanded={open}", "min-w-11", "min-h-11"]) {
      assert.ok(trigger.openTag.includes(attr), `Auslöser ohne ${attr}`);
    }
    assert.ok(item.openTag.includes('role="menuitem"'), "Eintrag ohne role=menuitem");
    assert.match(source, /role="menu"/);
  });

  it("Kontozeilen der Banking-Seite nutzen das Menü und keine Symbol-Buttons ohne aria-label", () => {
    const source = read("src/components/banking/banking-hub-view.tsx");
    assert.match(source, /<Menu\b[\s\S]*?label=\{`Weitere Aktionen für \$\{account\.accountName\}`\}/);
    const iconOnly = elements(source, "button").filter(({ openTag, inner }) => {
      const content = inner.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").trim();
      return /^<[A-Z]\w*\b[\s\S]*\/>$/.test(content) && !openTag.includes("aria-label");
    });
    assert.deepEqual(
      iconOnly.map(({ index }) => source.slice(0, index).split("\n").length),
      [],
      "Symbol-Buttons ohne aria-label"
    );
  });
});
