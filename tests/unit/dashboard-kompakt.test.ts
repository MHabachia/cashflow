import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { cn } from "../../src/lib/utils";

/** Dashboard nach ADR 0005: feste Anordnung in Panels, Sparziele unter Konten. */

const read = (file: string) => fs.readFileSync(file, "utf8");
const dashboard = read("src/app/(app)/page.tsx");

describe("Dashboard Kompakt", () => {
  it("nutzt Panels für Zu erledigen, Budgets, Letzte Buchungen und Konten", () => {
    for (const title of ["Zu erledigen", "Budgets", "Letzte Buchungen", "Konten"]) {
      assert.match(dashboard, new RegExp(`<Panel[^>]*title="${title}"`), `Panel „${title}“ fehlt`);
    }
  });

  it("hat kein anpassbares Widget-System und keine Diagramme mehr", () => {
    assert.ok(!fs.existsSync("src/components/dashboard/dashboard-widget-system.tsx"));
    assert.doesNotMatch(dashboard, /<DashboardWidget|CustomizeDashboardButton|MonthlyBarChart|ForecastNetWorthWidget|SavingsGoalsSection/);
  });

  it("räumt die gespeicherte Widget-Auswahl auf", () => {
    assert.match(dashboard, /<ForgetDashboardWidgets \/>/);
    assert.match(read("src/components/dashboard/forget-dashboard-widgets.tsx"), /localStorage\.removeItem\(LEGACY_WIDGETS_KEY\)/);
  });

  it("zeigt die Sparziele auf der Konten-Seite", () => {
    assert.match(read("src/app/(app)/banking/page.tsx"), /<SavingsGoalsSection goals=\{userSavingsGoals\} \/>/);
  });
});

describe("cn kennt das Token text-figure", () => {
  it("behält text-figure neben einer Textfarbe und ersetzt andere Schriftgrößen", () => {
    assert.equal(cn("text-sm text-zinc-900", "text-figure text-brand"), "text-figure text-brand");
  });
});
