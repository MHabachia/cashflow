import { describe, it, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

/**
 * Hintergrundaufgaben: Ein Fehler bei einem Benutzer hält die übrigen nicht
 * auf und wird protokolliert. Push-Meldungen, die kein Gerät erreichen, gehen
 * nicht verloren.
 */

const testDbPath = path.resolve("./data/test-hintergrundaufgaben.db");
process.env.DATABASE_PATH = testDbPath;
process.env.AUTH_SECRET = "test_secret_for_background_jobs_unit_tests_32ch";

describe("Hintergrundaufgaben", async () => {
  let db: typeof import("../../src/lib/db/index").db;
  let sqlite: typeof import("../../src/lib/db/index").sqlite;
  let s: typeof import("../../src/lib/db/schema");
  let eq: typeof import("drizzle-orm").eq;

  before(async () => {
    for (const suffix of ["", "-wal", "-shm"]) {
      if (fs.existsSync(testDbPath + suffix)) fs.unlinkSync(testDbPath + suffix);
    }
    const m = await import("../../src/lib/db/index");
    m.ensureDatabaseTables();
    ({ db, sqlite } = m);
    s = await import("../../src/lib/db/schema");
    ({ eq } = await import("drizzle-orm"));

    const { todayISO } = await import("../../src/lib/format");
    const now = new Date();
    // „bg-1“ steht in beiden Abfragen vor „bg-2“ und löst den Fehler aus
    for (const id of ["bg-1", "bg-2"]) {
      db.insert(s.user).values({ id, name: id, email: `${id}@kosten.local`, createdAt: now, updatedAt: now }).run();
      db.insert(s.categories).values({ id: `${id}-cat`, userId: id, name: "Wohnen", type: "expense", createdAt: now }).run();
      db.insert(s.recurringExpenses)
        .values({ id: `${id}-rec`, userId: id, categoryId: `${id}-cat`, name: "Miete", amountCents: 90000, interval: "monthly", paymentMethod: "transfer", dayOfMonth: 1, startDate: "2026-01-01", nextDueDate: todayISO(), type: "expense", active: true, autoBook: true, createdAt: now })
        .run();
      db.insert(s.bankAccounts)
        .values({ id: `${id}-acc`, userId: id, accountExternalId: `${id}-acc`, accountName: "Giro", accountType: "checking", currency: "EUR", balanceCents: 5000, autoSync: false, createdAt: now, updatedAt: now })
        .run();
    }
  });

  it("bucht Fixkosten der übrigen Benutzer, wenn einer scheitert, und protokolliert den Fehler", async (t) => {
    const { processAllUsersDueRecurringExpenses } = await import("../../src/lib/recurring-processor");
    sqlite.exec("CREATE TRIGGER fail_tx BEFORE INSERT ON transactions WHEN NEW.user_id = 'bg-1' BEGIN SELECT RAISE(ABORT, 'Testfehler'); END;");
    t.after(() => sqlite.exec("DROP TRIGGER IF EXISTS fail_tx"));
    const log = t.mock.method(console, "error", () => {});

    assert.equal(processAllUsersDueRecurringExpenses(), 1);

    const booked = db.select().from(s.transactions).all();
    assert.deepEqual(booked.map((b) => b.userId), ["bg-2"]);
    assert.equal(log.mock.callCount(), 1);
    assert.match(String(log.mock.calls[0].arguments[0]), /bg-1/);
    assert.match(String(log.mock.calls[0].arguments[1]), /Testfehler/);

    // Nach behobener Ursache holt der nächste Lauf die Buchung nach
    sqlite.exec("DROP TRIGGER fail_tx");
    assert.equal(processAllUsersDueRecurringExpenses(), 1);
  });

  it("speichert den Saldenverlauf der übrigen Benutzer, wenn einer scheitert", async (t) => {
    const { snapshotAllUsers } = await import("../../src/lib/forecast");
    sqlite.exec("CREATE TRIGGER fail_snap BEFORE INSERT ON balance_snapshots WHEN NEW.user_id = 'bg-1' BEGIN SELECT RAISE(ABORT, 'Testfehler'); END;");
    t.after(() => sqlite.exec("DROP TRIGGER IF EXISTS fail_snap"));
    const log = t.mock.method(console, "error", () => {});

    snapshotAllUsers();

    assert.deepEqual(db.select().from(s.balanceSnapshots).all().map((r) => r.userId), ["bg-2"]);
    assert.match(String(log.mock.calls[0].arguments[0]), /bg-1/);
  });

  describe("Push-Meldungen", () => {
    const message = { title: "Budget überschritten", body: "x" };

    beforeEach(() => {
      db.delete(s.pushSubscriptions).run();
      db.delete(s.notificationLog).run();
      const createdAt = new Date();
      db.insert(s.pushSubscriptions)
        .values(["a", "b"].map((id) => ({ id: `sub-${id}`, userId: "bg-1", endpoint: `https://fcm.googleapis.com/${id}`, p256dh: "x", auth: "y", createdAt })))
        .run();
    });

    it("versucht es erneut, wenn kein Gerät erreicht wurde, und sendet danach nicht noch einmal", async () => {
      const { notifyUser } = await import("../../src/lib/notifications");
      let result: "sent" | "failed" = "failed";
      let calls = 0;
      const sender = async () => {
        calls++;
        return result;
      };
      // Länger als 200 Zeichen: Belegen und Freigeben müssen denselben Schlüssel treffen
      const options = { sender, dedupeKey: `budget:${"x".repeat(250)}` };

      assert.equal(await notifyUser("bg-1", message, options), 0);
      result = "sent";
      assert.equal(await notifyUser("bg-1", message, options), 2);
      assert.equal(calls, 4);
      assert.equal(await notifyUser("bg-1", message, options), 0);
      assert.equal(calls, 4, "nach Erfolg kein weiterer Versand");
    });

    it("beliefert die übrigen Geräte, wenn eines einen Fehler wirft", async (t) => {
      const { notifyUser } = await import("../../src/lib/notifications");
      const warn = t.mock.method(console, "warn", () => {});
      const sender = async (sub: { endpoint: string }) => {
        if (sub.endpoint.endsWith("/a")) throw new Error("Ungültiger Schlüssel");
        return "sent" as const;
      };
      assert.equal(await notifyUser("bg-1", message, { sender, dedupeKey: "k" }), 1);
      assert.equal(warn.mock.callCount(), 1);
      assert.equal(db.select().from(s.notificationLog).where(eq(s.notificationLog.dedupeKey, "k")).all().length, 1);
    });

    it("sendet bei gleichzeitigen Läufen nur einmal", async () => {
      const { notifyUser } = await import("../../src/lib/notifications");
      let calls = 0;
      const sender = async () => {
        calls++;
        await new Promise((resolve) => setTimeout(resolve, 10));
        return "sent" as const;
      };
      const results = await Promise.all([
        notifyUser("bg-1", message, { sender, dedupeKey: "p" }),
        notifyUser("bg-1", message, { sender, dedupeKey: "p" }),
      ]);
      assert.deepEqual(results.sort(), [0, 2]);
      assert.equal(calls, 2);
    });
  });
});
