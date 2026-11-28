import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { serializeListFilter } from "../../src/lib/transactions-filter-query";

const testDbPath = path.resolve("./data/test-saved-filters.db");
process.env.DATABASE_PATH = testDbPath;

const filter = (o: Partial<Parameters<typeof serializeListFilter>[0]> = {}) => ({
  month: "2026-11", search: "", categoryId: "all", costType: "all" as const, bankAccountId: "all", ...o,
});

describe("Gespeicherte Filter: Abfrage", () => {
  it("lässt Standardwerte und den aktuellen Monat weg", () => {
    assert.equal(serializeListFilter(filter(), "2026-11"), "");
    assert.equal(serializeListFilter(filter({ search: "  rewe " }), "2026-11"), "q=rewe");
    assert.equal(serializeListFilter(filter({ month: "all", categoryId: "c1", costType: "fixed", bankAccountId: "manual" }), "2026-11"),
      "month=all&category=c1&costType=fixed&bankAccountId=manual");
    assert.equal(serializeListFilter(filter({ month: "2026-10" }), "2026-11"), "month=2026-10");
  });
});

describe("Gespeicherte Filter: Speichern und Löschen", async () => {
  const userId = "sf-user";
  const otherUserId = "sf-other";
  let db: typeof import("../../src/lib/db/index").db;
  let s: typeof import("../../src/lib/db/schema");
  let eq: typeof import("drizzle-orm").eq;
  let actions: typeof import("../../src/actions/saved-filter-actions");
  const mine = () => db.select().from(s.savedFilters).where(eq(s.savedFilters.userId, userId)).all();

  before(async () => {
    for (const suffix of ["", "-wal", "-shm"]) {
      if (fs.existsSync(testDbPath + suffix)) fs.unlinkSync(testDbPath + suffix);
    }
    const m = await import("../../src/lib/db/index");
    m.ensureDatabaseTables();
    db = m.db;
    s = await import("../../src/lib/db/schema");
    ({ eq } = await import("drizzle-orm"));
    actions = await import("../../src/actions/saved-filter-actions");
    process.env.TEST_USER_ID = userId;
    const now = new Date();
    for (const id of [userId, otherUserId]) {
      db.insert(s.user).values({ id, name: id, email: `${id}@kosten.local`, createdAt: now, updatedAt: now }).run();
    }
  });

  it("speichert nur bekannte Filter in bereinigter Form", async () => {
    const res = await actions.saveFilterAction({ name: " REWE ", query: "?month=all&q=rewe&quickAdd=1&evil=<script>&costType=transfer" });
    assert.equal(res.success, true);
    assert.deepEqual(mine().map((f) => [f.name, f.query]), [["REWE", "month=all&q=rewe"]]);
  });

  it("lehnt leere Filter, leere und zu lange Namen ab", async () => {
    assert.equal((await actions.saveFilterAction({ name: "Leer", query: "quickAdd=1" })).success, false);
    assert.equal((await actions.saveFilterAction({ name: "   ", query: "q=x" })).success, false);
    assert.equal((await actions.saveFilterAction({ name: "x".repeat(41), query: "q=x" })).success, false);
  });

  it("überschreibt eine Ansicht mit gleichem Namen", async () => {
    const res = await actions.saveFilterAction({ name: "REWE", query: "q=rewe&costType=variable" });
    assert.equal(res.success, true);
    assert.equal(res.success && res.replaced, true);
    assert.deepEqual(mine().map((f) => f.query), ["q=rewe&costType=variable"]);
  });

  it("begrenzt auf 20 Ansichten je Benutzer", async () => {
    for (let i = mine().length; i < 20; i++) {
      assert.equal((await actions.saveFilterAction({ name: `Ansicht ${i}`, query: `q=${i}` })).success, true);
    }
    assert.equal((await actions.saveFilterAction({ name: "Eine zu viel", query: "q=zu-viel" })).success, false);
    assert.equal((await actions.saveFilterAction({ name: "REWE", query: "q=rewe" })).success, true, "Überschreiben geht weiter");
  });

  it("löscht nur eigene Ansichten", async () => {
    db.insert(s.savedFilters).values({ id: "sf-foreign", userId: otherUserId, name: "Fremd", query: "q=x", createdAt: new Date() }).run();
    await actions.deleteSavedFilterAction("sf-foreign");
    assert.ok(db.select().from(s.savedFilters).where(eq(s.savedFilters.id, "sf-foreign")).get(), "fremde Ansicht bleibt");

    const own = mine()[0];
    assert.equal((await actions.deleteSavedFilterAction(own.id)).success, true);
    assert.equal(mine().some((f) => f.id === own.id), false);
  });
});

describe("Migration 13: Tabelle saved_filters", () => {
  it("legt die Tabelle an und lässt sich erneut ausführen", async () => {
    const Database = (await import("better-sqlite3")).default;
    const os = await import("node:os");
    const { MIGRATIONS, runMigrations } = await import("../../src/lib/db/migrations");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cashflow-m13-"));
    const conn = new Database(path.join(dir, "m13.db"));
    try {
      runMigrations(conn, MIGRATIONS.filter((m) => m.id < 13));
      assert.deepEqual(runMigrations(conn, MIGRATIONS.filter((m) => m.id <= 13)), [13]);
      const cols = (conn.prepare("PRAGMA table_info(saved_filters)").all() as { name: string }[]).map((c) => c.name);
      assert.deepEqual(cols, ["id", "user_id", "name", "query", "created_at"]);
      assert.doesNotThrow(() => MIGRATIONS.find((m) => m.id === 13)!.up(conn));
    } finally {
      conn.close();
    }
  });
});
