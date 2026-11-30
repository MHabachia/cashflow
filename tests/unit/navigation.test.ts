import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { MOBILE_TRANSACTIONS, MORE_ITEMS, NAV, badgeText, isNavActive, visibleFor } from "../../src/components/layout/nav-items";
import { elements } from "./helpers/jsx-source";

/** Navigation nach ADR 0005: untere Leiste auf dem Handy, Seitenleiste am Desktop. */

describe("isNavActive", () => {
  it("Übersicht nur auf der Startseite", () => {
    assert.equal(isNavActive(NAV.overview, "/"), true);
    assert.equal(isNavActive(NAV.overview, "/transactions"), false);
  });

  it("Unterseiten zählen, ähnliche Präfixe nicht", () => {
    assert.equal(isNavActive(NAV.accounts, "/banking"), true);
    assert.equal(isNavActive(NAV.accounts, "/banking/123"), true);
    assert.equal(isNavActive(NAV.reports, "/reportsx"), false);
  });

  it("Umsätze auf dem Handy auch bei Fixkosten und Prüfen aktiv", () => {
    for (const path of ["/transactions", "/recurring", "/inbox"]) {
      assert.equal(isNavActive(MOBILE_TRANSACTIONS, path), true, path);
    }
    assert.equal(isNavActive(NAV.transactions, "/inbox"), false);
  });
});

describe("Sichtbarkeit und Zähler", () => {
  it("Admin-Einträge nur für Admins", () => {
    const forUser = visibleFor(MORE_ITEMS, "user").map((i) => i.href);
    assert.ok(!forUser.includes("/admin") && !forUser.includes("/info"));
    const forAdmin = visibleFor(MORE_ITEMS, "admin").map((i) => i.href);
    assert.ok(forAdmin.includes("/admin") && forAdmin.includes("/info"));
  });

  it("kürzt den Zähler ab 100", () => {
    assert.equal(badgeText(4), "4");
    assert.equal(badgeText(99), "99");
    assert.equal(badgeText(100), "99+");
  });
});

describe("Navigation im Quelltext", () => {
  const bottom = fs.readFileSync("src/components/layout/bottom-nav.tsx", "utf8");
  const side = fs.readFileSync("src/components/layout/side-nav.tsx", "utf8");

  it("untere Leiste und Seitenleiste sind benannte nav-Bereiche mit aria-current", () => {
    for (const source of [bottom, side]) {
      assert.match(source, /<nav[^>]*aria-label="Hauptnavigation"/);
      assert.match(source, /aria-current=\{active \? "page" : undefined\}/);
    }
  });

  it("„+“ sitzt in der Leiste und hat einen Namen, einen schwebenden Knopf gibt es nicht mehr", () => {
    const plus = elements(bottom, "button").find(({ openTag }) => openTag.includes("setQuickOpen(true)"));
    assert.ok(plus, "„+“-Knopf fehlt");
    assert.ok(plus.openTag.includes('aria-label="Buchung erfassen"'));
    assert.doesNotMatch(bottom, /\bfixed right-/, "schwebender Knopf ist zurück");
    assert.doesNotMatch(fs.readFileSync("src/app/globals.css", "utf8"), /bottom-fab/);
  });
});
