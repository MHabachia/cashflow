import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const testDbPath = path.resolve("./data/test-multi-month-forecast.db");
process.env.DATABASE_PATH = testDbPath;

describe("Prognose über mehrere Monate", async () => {
  const userId = "mmf-user";
  let forecast: typeof import("../../src/lib/forecast");
  // 15.11.2026 lokal: Rest des Novembers 16 Tage
  const now = new Date(2026, 10, 15, 10, 0, 0);

  before(async () => {
    for (const suffix of ["", "-wal", "-shm"]) {
      if (fs.existsSync(testDbPath + suffix)) fs.unlinkSync(testDbPath + suffix);
    }
    const m = await import("../../src/lib/db/index");
    m.ensureDatabaseTables();
    const s = await import("../../src/lib/db/schema");
    forecast = await import("../../src/lib/forecast");
    const created = new Date();
    m.db.insert(s.user).values({ id: userId, name: "F", email: "mmf@kosten.local", createdAt: created, updatedAt: created }).run();
    m.db.insert(s.categories).values([
      { id: "mmf-exp", userId, name: "Fix", type: "expense", createdAt: created },
      { id: "mmf-inc", userId, name: "Gehalt", type: "income", createdAt: created },
      { id: "mmf-var", userId, name: "Alltag", type: "expense", createdAt: created },
    ]).run();
    m.db.insert(s.bankAccounts).values({
      id: "mmf-giro", userId, accountExternalId: "g", accountName: "Giro", accountType: "checking", currency: "EUR",
      balanceCents: 100000, autoSync: false, createdAt: created, updatedAt: created,
    }).run();
    const rec = (id: string, extra: Record<string, unknown>) => ({
      id, userId, categoryId: "mmf-exp", type: "expense" as const, name: id, amountCents: 10000, paymentMethod: "direct_debit" as const,
      interval: "monthly" as const, dayOfMonth: 1, startDate: "2026-01-01", nextDueDate: "2026-12-01", autoBook: false, active: true,
      createdAt: created, ...extra,
    });
    m.db.insert(s.recurringExpenses).values([
      rec("Gehalt", { categoryId: "mmf-inc", type: "income", amountCents: 300000, dayOfMonth: 28, nextDueDate: "2026-11-28", paymentMethod: "transfer" }),
      rec("Miete", { amountCents: 120000, dayOfMonth: 1, nextDueDate: "2026-12-01" }),
      rec("Versicherung", { amountCents: 30000, interval: "quarterly", dayOfMonth: 15, nextDueDate: "2027-01-15" }),
      rec("Jahresabo", { amountCents: 9900, interval: "yearly", dayOfMonth: 20, nextDueDate: "2027-03-20" }),
      rec("Putzhilfe", { amountCents: 5000, interval: "weekly", dayOfMonth: 1, nextDueDate: "2026-11-16" }),
      rec("Kredit", { amountCents: 20000, dayOfMonth: 10, nextDueDate: "2026-12-10", endDate: "2027-02-10" }),
      rec("Pausiert", { amountCents: 99999, active: false, nextDueDate: "2026-11-20" }),
    ]).run();
    // Variable Ausgaben der letzten 90 Tage: 9.000 € → 100 €/Tag
    m.db.insert(s.transactions).values({
      id: "mmf-var-1", userId, categoryId: "mmf-var", type: "expense", costType: "variable", amountCents: 900000,
      date: "2026-10-01", description: "Alltag", createdAt: created, updatedAt: created,
    }).run();
  });

  it("liest den Zeitraum aus der Adresse und fällt sonst auf 6 Monate zurück", () => {
    assert.equal(forecast.parseForecastHorizon("3"), 3);
    assert.equal(forecast.parseForecastHorizon(["12", "3"]), 12);
    for (const bad of [undefined, "", "5", "24", "abc", "-6"]) assert.equal(forecast.parseForecastHorizon(bad), 6, String(bad));
  });

  it("der erste Monat entspricht der Prognose bis Monatsende", () => {
    const multi = forecast.computeMultiMonthForecast(userId, 6, now);
    const single = forecast.computeLiquidityForecast(userId, now);
    assert.equal(multi.months[0].endBalanceCents, single.projectedEndBalanceCents);
    assert.equal(multi.months[0].days, single.remainingDays);
    assert.equal(multi.months[0].fixedExpenseCents, single.upcomingExpenseCents);
    assert.equal(multi.months[0].incomeCents, single.upcomingIncomeCents);
  });

  it("verteilt Fixkosten nach ihren Terminen und beachtet Enddatum und Pausierung", () => {
    const { months } = forecast.computeMultiMonthForecast(userId, 6, now);
    assert.deepEqual(months.map((m) => m.month), ["2026-11", "2026-12", "2027-01", "2027-02", "2027-03", "2027-04"]);
    const weekly = (count: number) => count * 5000;
    // Putzhilfe ab 16.11. wöchentlich: Nov 16/23/30, Dez 7/14/21/28, Jan 4/11/18/25,
    // Feb 1/8/15/22, Mär 1/8/15/22/29, Apr 5/12/19/26
    assert.equal(months[0].fixedExpenseCents, weekly(3));
    assert.equal(months[1].fixedExpenseCents, 120000 + 20000 + weekly(4));
    assert.equal(months[2].fixedExpenseCents, 120000 + 30000 + 20000 + weekly(4));
    // Feb: Kredit endet am 10.02. (noch dabei) | Mär: ohne Kredit, mit Jahresabo
    assert.equal(months[3].fixedExpenseCents, 120000 + 20000 + weekly(4));
    assert.equal(months[4].fixedExpenseCents, 120000 + 9900 + weekly(5));
    assert.equal(months[5].fixedExpenseCents, 120000 + 30000 + weekly(4), "Versicherung wieder im April");
    assert.ok(months.every((m) => m.incomeCents === 300000), "Gehalt jeden Monat");
  });

  it("schätzt übliche Ausgaben nach Tagen und schreibt den Saldo fort", () => {
    const multi = forecast.computeMultiMonthForecast(userId, 3, now);
    assert.equal(multi.averageDailyVariableCents, 10000);
    assert.deepEqual(multi.months.map((m) => m.variableExpenseCents), [16 * 10000, 31 * 10000, 31 * 10000]);
    let balance = 100000;
    for (const m of multi.months) {
      balance += m.incomeCents - m.fixedExpenseCents - m.variableExpenseCents;
      assert.equal(m.endBalanceCents, balance, m.month);
    }
  });

  it("meldet den ersten Monat im Minus und den niedrigsten Stand", () => {
    const multi = forecast.computeMultiMonthForecast(userId, 12, now);
    assert.equal(multi.months.length, 12);
    const firstNegative = multi.months.find((m) => m.endBalanceCents < 0);
    assert.equal(multi.firstNegativeMonth, firstNegative?.month ?? null);
    assert.ok(multi.firstNegativeMonth, "Testdaten geben mehr aus als ein");
    assert.equal(multi.lowestEndBalanceCents, Math.min(100000, ...multi.months.map((m) => m.endBalanceCents)));
  });
});
