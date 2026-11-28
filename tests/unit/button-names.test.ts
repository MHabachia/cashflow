import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { elements, lineOf, tsxFiles } from "./helpers/jsx-source";

/**
 * Prüft den Quelltext: Buttons, die nur ein Symbol zeigen, brauchen einen
 * Namen für Screenreader; Schließen-Buttons (X) zusätzlich eine
 * Trefferfläche von mindestens 44 × 44 px (WCAG 2.5.5).
 */

const files = tsxFiles("src/components", "src/app");
const hasName = (openTag: string) => /\s(aria-label|aria-labelledby|title)=/.test(openTag);
const where = (file: string, source: string, index: number) => `${path.relative(process.cwd(), file)}:${lineOf(source, index)}`;

describe("Buttons haben einen Namen", () => {
  it("Buttons nur mit Symbol haben aria-label oder title", () => {
    const missing = files.flatMap((file) => {
      const source = fs.readFileSync(file, "utf8");
      return elements(source, "button")
        .filter(({ openTag, inner }) => {
          const content = inner.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").trim();
          // genau ein selbstschließendes Komponenten-Element, z. B. <Trash2 className="…" />
          return /^<[A-Z]\w*\b[^<]*\/>$/.test(content) && !hasName(openTag);
        })
        .map(({ index }) => where(file, source, index));
    });
    assert.deepEqual(missing, []);
  });

  it("Schließen-Buttons (X) haben einen Namen und mindestens 44 × 44 px", () => {
    const problems = files.flatMap((file) => {
      const source = fs.readFileSync(file, "utf8");
      return elements(source, "button")
        .filter(({ inner }) => /<X\b/.test(inner))
        .filter(({ openTag }) => !hasName(openTag) || !/\bmin-w-11\b/.test(openTag) || !/\bmin-h-11\b/.test(openTag))
        .map(({ index }) => where(file, source, index));
    });
    assert.deepEqual(problems, []);
  });
});
