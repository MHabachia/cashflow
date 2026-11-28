import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  cancellationDeadline,
  contractStatus,
  shiftMonths,
  upcomingDeadlines,
  type ContractTerms,
} from "../../src/lib/contract-deadline";

const testDbPath = path.resolve("./data/test-contract-deadline.db");
process.env.DATABASE_PATH = testDbPath;

const terms = (overrides: Partial<ContractTerms>): ContractTerms => ({
  contractEndDate: "2026-12-31",
  noticePeriodValue: 3,
  noticePeriodUnit: "months",
  renewalMonths: null,
  ...overrides,
});

describe("Kündigungsfristen: Rechnung", () => {
  it("Monatsletzter bleibt Monatsletzter, sonst wird der Tag begrenzt", () => {
    assert.equal(shiftMonths("2026-06-30", -1), "2026-05-31");
    assert.equal(shiftMonths("2026-12-31", -3), "2026-09-30");
    assert.equal(shiftMonths("2026-05-31", -3), "2026-02-28");
    assert.equal(shiftMonths("2028-05-31", -3), "2028-02-29", "Schaltjahr");
    assert.equal(shiftMonths("2026-05-15", -3), "2026-02-15");
    assert.equal(shiftMonths("2027-02-28", 12), "2028-02-29", "Monatsletzter im Schaltjahr");
    assert.equal(shiftMonths("2026-01-15", -13), "2024-12-15", "über den Jahreswechsel");
  });

  it("rechnet Tage, Wochen und Monate zurück", () => {
    assert.equal(cancellationDeadline("2026-03-01", 14, "days"), "2026-02-15");
    assert.equal(cancellationDeadline("2026-03-01", 2, "weeks"), "2026-02-15");
    assert.equal(cancellationDeadline("2026-12-31", 3, "months"), "2026-09-30");
  });

  it("ohne vollständige Angaben gibt es keine Frist", () => {
    assert.equal(contractStatus(terms({ contractEndDate: null }), "2026-01-01"), null);
    assert.equal(contractStatus(terms({ noticePeriodValue: null }), "2026-01-01"), null);
    assert.equal(contractStatus(terms({ noticePeriodUnit: null }), "2026-01-01"), null);
  });

  it("liefert die kommende Frist mit verbleibenden Tagen", () => {
    assert.deepEqual(contractStatus(terms({}), "2026-09-01"), {
      kind: "upcoming", termEnd: "2026-12-31", deadline: "2026-09-30", daysLeft: 29,
    });
    assert.equal((contractStatus(terms({}), "2026-09-30") as { daysLeft: number }).daysLeft, 0, "am letzten Tag");
  });

  it("ohne Verlängerung ist eine verstrichene Frist abgelaufen", () => {
    assert.deepEqual(contractStatus(terms({}), "2026-10-01"), {
      kind: "passed", termEnd: "2026-12-31", deadline: "2026-09-30",
    });
  });

  it("mit Verlängerung rückt die Laufzeit weiter, bis die Frist nicht verstrichen ist", () => {
    assert.deepEqual(contractStatus(terms({ renewalMonths: 12 }), "2026-10-01"), {
      kind: "upcoming", termEnd: "2027-12-31", deadline: "2027-09-30", daysLeft: 364,
    });
    // Gespeichertes Ende längst vorbei: Die laufende Monatslaufzeit endet am 30.11., ihre Frist (31.10.)
    // ist verstrichen, also verlängert sich der Vertrag bis 31.12.
    assert.deepEqual(contractStatus(terms({ contractEndDate: "2024-03-31", noticePeriodValue: 1, renewalMonths: 1 }), "2026-11-28"), {
      kind: "upcoming", termEnd: "2026-12-31", deadline: "2026-11-30", daysLeft: 2,
    });
    // Monatlich: am 15.10. ist die Frist zum 31.10. (30.09.) vorbei, die nächste ist der 31.10. zum 30.11.
    assert.deepEqual(contractStatus(terms({ contractEndDate: "2024-03-31", noticePeriodValue: 1, renewalMonths: 1 }), "2026-10-15"), {
      kind: "upcoming", termEnd: "2026-11-30", deadline: "2026-10-31", daysLeft: 16,
    });
  });

  it("listet Fristen der nächsten 30 Tage, früheste zuerst", () => {
    const items = [
      { id: "a", ...terms({ contractEndDate: "2027-01-31", noticePeriodValue: 1 }) }, // Frist 31.12.
      { id: "b", ...terms({ contractEndDate: "2026-12-31", noticePeriodValue: 1 }) }, // Frist 30.11.
      { id: "c", ...terms({ contractEndDate: "2027-06-30", noticePeriodValue: 1 }) }, // zu weit
      { id: "d", ...terms({ contractEndDate: null }) },
    ];
    assert.deepEqual(upcomingDeadlines(items, "2026-11-28").map((e) => e.item.id), ["b"]);
    assert.deepEqual(upcomingDeadlines(items, "2026-12-05").map((e) => e.item.id), ["a"]);
  });
});

describe("Kündigungsfristen: Speichern und Erinnerung", async () => {
  const userId = "contract-user";
  let db: typeof import("../../src/lib/db/index").db;
  let s: typeof import("../../src/lib/db/schema");
  let eq: typeof import("drizzle-orm").eq;
  let actions: typeof import("../../src/actions/recurring-actions");

  const base = {
    name: "Fitnessstudio",
    categoryId: "cd-cat",
    type: "expense" as const,
    amountCents: 2990,
    paymentMethod: "direct_debit" as const,
    interval: "monthly" as const,
    dayOfMonth: 1,
    startDate: "2027-01-01",
    nextDueDate: "2027-01-01",
    autoBook: false,
    active: true,
  };

  before(async () => {
    for (const suffix of ["", "-wal", "-shm"]) {
      if (fs.existsSync(testDbPath + suffix)) fs.unlinkSync(testDbPath + suffix);
    }
    const m = await import("../../src/lib/db/index");
    m.ensureDatabaseTables();
    db = m.db;
    s = await import("../../src/lib/db/schema");
    ({ eq } = await import("drizzle-orm"));
    actions = await import("../../src/actions/recurring-actions");
    process.env.TEST_USER_ID = userId;
    const now = new Date();
    db.insert(s.user).values({ id: userId, name: "C", email: "contract@kosten.local", createdAt: now, updatedAt: now }).run();
    db.insert(s.categories).values({ id: "cd-cat", userId, name: "Abos", type: "expense", createdAt: now }).run();
  });

  const byName = (name: string) => db.select().from(s.recurringExpenses).where(eq(s.recurringExpenses.name, name)).get()!;

  it("lehnt unvollständige oder zu lange Fristen ab", async () => {
    const bad = [
      { contractEndDate: "2027-06-30" },
      { contractEndDate: "2027-06-30", noticePeriodValue: 1 },
      { noticePeriodValue: 1, noticePeriodUnit: "months" as const },
      { contractEndDate: "2027-06-30", noticePeriodValue: 25, noticePeriodUnit: "months" as const },
      { contractEndDate: "2027-02-30", noticePeriodValue: 1, noticePeriodUnit: "months" as const },
      { renewalMonths: 12 },
      { contractEndDate: "2027-06-30", noticePeriodValue: 1, noticePeriodUnit: "months" as const, renewalMonths: 40 },
    ];
    for (const contract of bad) {
      const res = await actions.saveRecurringExpenseAction({ ...base, name: "Ungültig", ...contract });
      assert.equal(res.success, false, JSON.stringify(contract));
    }
  });

  it("speichert Vertragsdaten und lässt sie bei Aufrufen ohne diese Felder unverändert", async () => {
    const res = await actions.saveRecurringExpenseAction({
      ...base, contractEndDate: "2027-06-30", noticePeriodValue: 1, noticePeriodUnit: "months", renewalMonths: 12,
    });
    assert.equal(res.success, true);
    const saved = byName("Fitnessstudio");
    assert.equal(saved.contractEndDate, "2027-06-30");
    assert.equal(saved.renewalMonths, 12);

    // z. B. Abo-Vorschläge rufen ohne Vertragsfelder auf
    await actions.saveRecurringExpenseAction({ ...base, id: saved.id, amountCents: 3490 });
    const kept = byName("Fitnessstudio");
    assert.equal(kept.amountCents, 3490);
    assert.equal(kept.contractEndDate, "2027-06-30", "Vertragsdaten bleiben");

    // null entfernt die Vertragsdaten
    await actions.saveRecurringExpenseAction({
      ...base, id: saved.id, contractEndDate: null, noticePeriodValue: null, noticePeriodUnit: null, renewalMonths: null,
    });
    assert.equal(byName("Fitnessstudio").contractEndDate, null);
  });

  it("erinnert einmal je Frist, nur innerhalb von 30 Tagen", async () => {
    const { runNotificationChecks } = await import("../../src/lib/notifications");
    const created = new Date();
    db.insert(s.pushSubscriptions)
      .values({ id: "cd-sub", userId, endpoint: "https://push.example/cd", p256dh: "x", auth: "y", createdAt: created })
      .run();
    await actions.saveRecurringExpenseAction({
      ...base, name: "Streaming", contractEndDate: "2026-12-31", noticePeriodValue: 1, noticePeriodUnit: "months", renewalMonths: 1,
    });
    await actions.saveRecurringExpenseAction({
      ...base, name: "Handyvertrag", contractEndDate: "2027-08-31", noticePeriodValue: 3, noticePeriodUnit: "months",
    });

    const titles: string[] = [];
    const sender = async (_sub: { endpoint: string }, payload: Record<string, unknown>) => {
      titles.push(String(payload.title));
      return "sent" as const;
    };
    const contractTitles = () => titles.filter((t) => t.includes("kündbar bis"));

    await runNotificationChecks({ now: new Date("2026-10-15T09:00:00Z"), sender });
    assert.deepEqual(contractTitles(), [], "Frist 30.11. ist noch mehr als 30 Tage entfernt");

    await runNotificationChecks({ now: new Date("2026-11-05T09:00:00Z"), sender });
    assert.deepEqual(contractTitles(), ["Streaming: kündbar bis 30.11.2026"]);

    await runNotificationChecks({ now: new Date("2026-11-20T09:00:00Z"), sender });
    assert.equal(contractTitles().length, 1, "nicht erneut für dieselbe Frist");

    // Nach der Verlängerung um 1 Monat gilt die neue Frist (31.12.)
    await runNotificationChecks({ now: new Date("2026-12-02T09:00:00Z"), sender });
    assert.deepEqual(contractTitles(), ["Streaming: kündbar bis 30.11.2026", "Streaming: kündbar bis 31.12.2026"]);
  });
});

describe("Migration 12: Vertragsdaten an Fixkosten", () => {
  it("ergänzt leere Spalten und lässt sich erneut ausführen", async () => {
    const Database = (await import("better-sqlite3")).default;
    const os = await import("node:os");
    const { MIGRATIONS, runMigrations } = await import("../../src/lib/db/migrations");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cashflow-m12-"));
    const conn = new Database(path.join(dir, "m12.db"));
    try {
      runMigrations(conn, MIGRATIONS.filter((m) => m.id < 12));
      conn.exec(`INSERT INTO user (id, name, email, created_at, updated_at) VALUES ('a', 'A', 'a@x', 1, 1);
        INSERT INTO categories (id, user_id, name, type, created_at) VALUES ('c', 'a', 'X', 'expense', 1);
        INSERT INTO recurring_expenses (id, user_id, category_id, type, name, amount_cents, payment_method, interval, day_of_month, start_date, next_due_date, auto_book, active, created_at)
          VALUES ('r', 'a', 'c', 'expense', 'Abo', 999, 'direct_debit', 'monthly', 1, '2026-01-01', '2026-12-01', 1, 1, 1);`);
      assert.deepEqual(runMigrations(conn, MIGRATIONS.filter((m) => m.id <= 12)), [12]);
      const row = conn.prepare("SELECT contract_end_date, notice_period_value, notice_period_unit, renewal_months FROM recurring_expenses WHERE id = 'r'").get();
      assert.deepEqual(row, { contract_end_date: null, notice_period_value: null, notice_period_unit: null, renewal_months: null });
      assert.doesNotThrow(() => MIGRATIONS.find((m) => m.id === 12)!.up(conn));
    } finally {
      conn.close();
    }
  });
});
