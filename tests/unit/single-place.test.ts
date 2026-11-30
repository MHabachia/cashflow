import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

/**
 * #101: Jede Funktion hat genau einen Hauptort.
 * Import → Umsätze, Auto-Regeln → Kategorien › Auto-Regeln. Die Werkzeuge verlinken nur.
 */

const read = (file: string) => fs.readFileSync(file, "utf8");

describe("Funktionen an einem Ort", () => {
  it("die Werkzeuge enthalten weder Import-Dialog noch Regel-Verwaltung, sondern verlinken dorthin", () => {
    const tools = read("src/components/tools/tools-hub-view.tsx");
    assert.doesNotMatch(tools, /StatementImportModal/);
    assert.doesNotMatch(tools, /category-rule-actions/);
    assert.match(tools, /href: "\/transactions\?import=1"/);
    assert.match(tools, /href: "\/categories\?tab=rules"/);
  });

  it("der Regel-Tab bietet die bisher nur in den Werkzeugen vorhandenen Funktionen", () => {
    const categories = read("src/components/categories/categories-presets-view.tsx");
    assert.match(categories, /deleteAllCategoryRulesAction\(\)/);
    assert.match(categories, /applyCategoryRulesAction\(\{ overwriteExisting \}\)/);
    assert.match(categories, /handleApplyRules\(true\)/);
    assert.match(categories, /<Menu\b[\s\S]*?label="Weitere Aktionen für Auto-Regeln"/);
  });

  it("die Umsatzansicht hat keinen zweiten, toten Import-Weg mehr", () => {
    const view = read("src/components/transactions/transactions-view.tsx");
    assert.doesNotMatch(view, /handleFileUpload|pdfInputRef|csvInputRef/);
    assert.doesNotMatch(view, /importStatementFileAction/);
  });
});

describe("Texte ohne Formel-Reste (#102)", () => {
  it("die Werkzeuge zeigen keine LaTeX-Ausdrücke wie $\\pm 3$", () => {
    const tools = read("src/components/tools/tools-hub-view.tsx");
    assert.doesNotMatch(tools, /\$\\[a-z]+/);
  });
});
