import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { elements, lineOf, tsxFiles } from "./helpers/jsx-source";

/**
 * #91: Vor der Hydrierung darf ein Auth-Formular nicht nativ absenden.
 * Sonst blockiert die CSP auf /login das Absenden ohne Meldung, und auf den
 * anderen Seiten lädt die Seite neu und die Felder sind leer.
 */

const AUTH_PAGES = ["login", "register", "forgot-password", "reset-password"].map((name) =>
  path.join("src", "app", "(auth)", name, "page.tsx")
);

describe("Auth-Formulare vor der Hydrierung", () => {
  it("keine javascript:-Action in Formularen (React blockiert sie, die CSP meldet einen Fehler)", () => {
    const found = tsxFiles("src/components", "src/app").flatMap((file) => {
      const source = fs.readFileSync(file, "utf8");
      return elements(source, "form")
        .filter(({ openTag }) => /\saction=["'{]\s*["'`]?javascript:/.test(openTag))
        .map(({ index }) => `${path.relative(process.cwd(), file)}:${lineOf(source, index)}`);
    });
    assert.deepEqual(found, []);
  });

  it("jeder Absende-Button der Auth-Seiten ist bis zur Hydrierung gesperrt", () => {
    for (const file of AUTH_PAGES) {
      const source = fs.readFileSync(file, "utf8");
      assert.match(source, /const hydrated = useHydrated\(\);/, `${file} nutzt useHydrated nicht`);
      // Native <button> und der Baustein <Button> (UI-Baukasten, Phase 3d)
      const submits = [...elements(source, "button"), ...elements(source, "Button")].filter(({ openTag }) =>
        /type="submit"/.test(openTag)
      );
      assert.ok(submits.length > 0, `${file} ohne Absende-Button`);
      for (const { openTag, index } of submits) {
        assert.match(
          openTag,
          /disabled=\{[^}]*!hydrated[^}]*\}/,
          `${file}:${lineOf(source, index)} Absende-Button ohne !hydrated`
        );
      }
    }
  });
});
