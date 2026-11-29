import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
const testDbPath = path.resolve("./data/test-budget-rollover.db");
process.env.DATABASE_PATH = testDbPath;

// Dynamisch laden: Das Modul öffnet die Datenbank, die before() erst noch neu anlegt
let budgetAvailability: typeof import("../../src/lib/budget-rollover").budgetAvailability;
let budgetSpentCents: typeof import("../../src/lib/budget-rollover").budgetSpentCents;
let previousMonth: typeof import("../../src/lib/budget-rollover").previousMonth;

before(async () => {
  for (const suffix of ["", "-wal", "-shm"]) {
    if (fs.existsSync(testDbPath + suffix)) fs.unlinkSync(testDbPath + suffix);
  }
  ({ budgetAvailability, budgetSpentCents, previousMonth } = await import("../../src/lib/budget-rollover"));
});

describe("Budget-Übertrag: Rechnung", () => {
  it("ohne Übertrag gilt das Limit", () => {
    assert.deepEqual(budgetAvailability(30000, false, 10000), { availableCents: 30000, carryOverCents: 0 });
  });

  it("ein Rest erhöht, eine Überziehung verringert das verfügbare Budget", () => {
    assert.deepEqual(budgetAvailability(30000, true, 25000), { availableCents: 35000, carryOverCents: 5000 });
    assert.deepEqual(budgetAvailability(30000, true, 38000), { availableCents: 22000, carryOverCents: -8000 });
    assert.deepEqual(budgetAvailability(30000, true, 0), { availableCents: 60000, carryOverCents: 30000 });
  });

  it("sinkt nicht unter 0", () => {
    assert.deepEqual(budgetAvailability(30000, true, 70000), { availableCents: 0, carryOverCents: -40000 });
  });

  it("zählt Gesamt- und Kategoriebudget und ignoriert Gutschriften-Überschüsse", () => {
    const totals = { fixedCents: 50000, variableCents: 20000, byCategory: { food: 15000, refund: -3000 } };
    assert.equal(budgetSpentCents(totals, null), 70000);
    assert.equal(budgetSpentCents(totals, "food"), 15000);
    assert.equal(budgetSpentCents(totals, "refund"), 0);
    assert.equal(budgetSpentCents(totals, "unbekannt"), 0);
  });

  it("Vormonat auch über den Jahreswechsel", () => {
    assert.equal(previousMonth("2026-03"), "2026-02");
    assert.equal(previousMonth("2026-01"), "2025-12");
  });
});

describe("Budget-Übertrag: Speichern und Hinweise", async () => {
  const userId = "rollover-user";
  let db: typeof import("../../src/lib/db/index").db;
  let s: typeof import("../../src/lib/db/schema");
  let eq: typeof import("drizzle-orm").eq;
  let actions: typeof import("../../src/actions/budget-actions");
  const budgetFor = (categoryId: string) =>
    db.select().from(s.budgets).where(eq(s.budgets.categoryId, categoryId)).get()!;

  before(async () => {
    const m = await import("../../src/lib/db/index");
    m.ensureDatabaseTables();
    db = m.db;
    s = await import("../../src/lib/db/schema");
    ({ eq } = await import("drizzle-orm"));
    actions = await import("../../src/actions/budget-actions");
    process.env.TEST_USER_ID = userId;
    const now = new Date();
    db.insert(s.user).values({ id: userId, name: "R", email: "rollover@kosten.local", createdAt: now, updatedAt: now }).run();
    db.insert(s.categories).values([
      { id: "ro-food", userId, name: "Lebensmittel", type: "expense", createdAt: now },
      { id: "ro-fun", userId, name: "Freizeit", type: "expense", createdAt: now },
    ]).run();
  });

  it("speichert den Schalter und behält ihn, wenn er fehlt", async () => {
    assert.equal((await actions.saveBudgetAction({ categoryId: "ro-food", amountCents: 30000, rollover: true })).success, true);
    assert.equal(budgetFor("ro-food").rollover, true);
    await actions.saveBudgetAction({ categoryId: "ro-food", amountCents: 32000 });
    assert.equal(budgetFor("ro-food").amountCents, 32000);
    assert.equal(budgetFor("ro-food").rollover, true, "bleibt ohne Angabe erhalten");
    await actions.saveBudgetAction({ categoryId: "ro-food", amountCents: 30000, rollover: false });
    assert.equal(budgetFor("ro-food").rollover, false);
    await actions.saveBudgetAction({ categoryId: "ro-fun", amountCents: 10000 });
    assert.equal(budgetFor("ro-fun").rollover, false, "neue Budgets ohne Übertrag");
  });

  it("Hinweise rechnen mit dem verfügbaren Budget", async () => {
    const { runNotificationChecks } = await import("../../src/lib/notifications");
    const created = new Date();
    db.insert(s.pushSubscriptions)
      .values({ id: "ro-sub", userId, endpoint: "https://push.example/ro", p256dh: "x", auth: "y", createdAt: created })
      .run();
    // Lebensmittel 300 € mit Übertrag: Oktober nur 100 € → November 500 € verfügbar
    // Freizeit 100 € ohne Übertrag
    await actions.saveBudgetAction({ categoryId: "ro-food", amountCents: 30000, rollover: true });
    const tx = (id: string, categoryId: string, amountCents: number, date: string) => ({
      id, userId, categoryId, type: "expense" as const, costType: "variable" as const, amountCents, date,
      description: id, createdAt: created, updatedAt: created,
    });
    db.insert(s.transactions).values([
      tx("ro-oct", "ro-food", 10000, "2026-10-12"),
      tx("ro-nov", "ro-food", 35000, "2026-11-10"), // 350 € von 500 € = 70 %: kein Hinweis
      tx("ro-fun-nov", "ro-fun", 9000, "2026-11-11"), // 90 € von 100 € = 90 %: Hinweis
    ]).run();

    const titles: string[] = [];
    const sender = async (_sub: { endpoint: string }, payload: Record<string, unknown>) => {
      titles.push(`${payload.title} | ${payload.body}`);
      return "sent" as const;
    };
    await runNotificationChecks({ now: new Date("2026-11-20T09:00:00Z"), sender });
    const budgetTitles = titles.filter((t) => t.startsWith("Budget"));
    assert.equal(budgetTitles.some((t) => t.includes("Lebensmittel")), false, "70 % mit Übertrag");
    assert.ok(budgetTitles.some((t) => t.startsWith("Budget fast aufgebraucht: Freizeit")));

    // Mit hohen Oktober-Ausgaben kehrt sich der Übertrag um: 300 − (700 − 300) = 0 verfügbar
    db.insert(s.transactions).values(tx("ro-oct-big", "ro-food", 60000, "2026-10-20")).run();
    await runNotificationChecks({ now: new Date("2026-11-21T09:00:00Z"), sender });
    assert.ok(
      titles.some((t) => t.startsWith("Budget überschritten: Lebensmittel") && t.includes("von 0,00")),
      titles.join("\n")
    );
  });
});

describe("Migration 14: Übertrag an Budgets", () => {
  it("ergänzt die Spalte mit Standard aus und lässt sich erneut ausführen", async () => {
    const Database = (await import("better-sqlite3")).default;
    const os = await import("node:os");
    const { MIGRATIONS, runMigrations } = await import("../../src/lib/db/migrations");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cashflow-m14-"));
    const conn = new Database(path.join(dir, "m14.db"));
    try {
      runMigrations(conn, MIGRATIONS.filter((m) => m.id < 14));
      conn.exec(`INSERT INTO user (id, name, email, created_at, updated_at) VALUES ('a', 'A', 'a@x', 1, 1);
        INSERT INTO budgets (id, user_id, category_id, amount_cents, created_at, updated_at) VALUES ('b', 'a', NULL, 1000, 1, 1);`);
      assert.deepEqual(runMigrations(conn, MIGRATIONS.filter((m) => m.id <= 14)), [14]);
      assert.deepEqual(conn.prepare("SELECT rollover FROM budgets WHERE id = 'b'").get(), { rollover: 0 });
      assert.doesNotThrow(() => MIGRATIONS.find((m) => m.id === 14)!.up(conn));
    } finally {
      conn.close();
    }
  });
});
