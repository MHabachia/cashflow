import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { CATEGORIES_TABS, parseCategoriesTab } from "../../src/lib/categories-tabs";
import { tsxFiles } from "./helpers/jsx-source";

/** #97: Links mit ?tab= bzw. ?import=1 landen im richtigen Bereich. */

describe("parseCategoriesTab", () => {
  it("übernimmt gültige Tabs", () => {
    for (const tab of CATEGORIES_TABS) assert.equal(parseCategoriesTab(tab), tab);
  });

  it("fällt bei fehlenden, unbekannten oder mehrfachen Werten auf Vorlagen bzw. den ersten Wert zurück", () => {
    assert.equal(parseCategoriesTab(undefined), "presets");
    assert.equal(parseCategoriesTab(""), "presets");
    assert.equal(parseCategoriesTab("import"), "presets");
    assert.equal(parseCategoriesTab("toString"), "presets");
    assert.equal(parseCategoriesTab(["rules", "budgets"]), "rules");
  });
});

describe("Links im Quelltext", () => {
  const sources = [...tsxFiles("src/components", "src/app"), "src/app/manifest.ts"].map((file) => ({
    file: path.relative(process.cwd(), file),
    source: fs.readFileSync(file, "utf8"),
  }));

  it("verlinken nur gültige Tabs der Kategorien-Seite", () => {
    const invalid = sources.flatMap(({ file, source }) =>
      [...source.matchAll(/\/categories\?tab=([\w-]+)/g)]
        .filter((m) => !(CATEGORIES_TABS as readonly string[]).includes(m[1]))
        .map((m) => `${file}: ${m[0]}`)
    );
    assert.deepEqual(invalid, []);
  });

  it("nutzen ?import=1 statt des alten ?tab=import", () => {
    const old = sources.filter(({ source }) => source.includes("/transactions?tab=import")).map(({ file }) => file);
    assert.deepEqual(old, []);
  });

  it("Kategorien-Seite und Umsatzansicht werten die Parameter aus", () => {
    const page = fs.readFileSync("src/app/(app)/categories/page.tsx", "utf8");
    assert.match(page, /parseCategoriesTab\(\(await searchParams\)\?\.tab\)/);
    assert.match(page, /initialTab=\{initialTab\}/);
    const view = fs.readFileSync("src/components/transactions/transactions-view.tsx", "utf8");
    assert.match(view, /searchParams\.get\("import"\) !== "1"/);
  });
});
