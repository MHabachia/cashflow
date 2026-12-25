import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type { RawBankTransaction } from "../../src/lib/bank-sync/provider";

/**
 * Bank trennen und neu verbinden: Der Abruf hängt die vorhandenen Buchungen
 * wieder an das neue Konto, statt sie doppelt anzulegen. Getrennte Buchungen
 * verhalten sich bis dahin wie manuelle.
 */

const testDbPath = path.resolve("./data/test-bank-neu-verbinden.db");
process.env.DATABASE_PATH = testDbPath;
process.env.AUTH_SECRET = "test_secret_for_bank_reconnect_unit_tests_32ch";

describe("Bank trennen und neu verbinden", async () => {
  let db: typeof import("../../src/lib/db/index").db;
  let s: typeof import("../../src/lib/db/schema");
  let orm: typeof import("drizzle-orm");
  let provider: typeof import("../../src/lib/bank-sync/provider");
  let bankActions: typeof import("../../src/actions/bank-actions");
  let txActions: typeof import("../../src/actions/transaction-actions");
  let engine: typeof import("../../src/lib/bank-sync/sync-engine");
  let encryptBankToken: typeof import("../../src/lib/crypto/vault").encryptBankToken;

  const catFood = (userId: string) => `${userId}-cat-food`;
  const catOther = (userId: string) => `${userId}-cat-other`;

  /** Jeder Test bekommt einen eigenen Benutzer, damit die Buchungen getrennt bleiben. */
  function createUser(id: string) {
    const now = new Date();
    db.insert(s.user).values({ id, name: id, email: `${id}@kosten.local`, createdAt: now, updatedAt: now }).run();
    db.insert(s.categories)
      .values([
        { id: catFood(id), userId: id, name: "Lebensmittel", type: "expense", createdAt: now },
        { id: catOther(id), userId: id, name: "Sonstiges", type: "expense", createdAt: now },
      ])
      .run();
    process.env.TEST_USER_ID = id;
  }

  function connectBank(id: string, userId: string) {
    const now = new Date();
    db.insert(s.connectedBanks)
      .values({ id, userId, provider: "enable_banking", institutionId: "ING_DE", institutionName: "ING", encryptedAccessToken: encryptBankToken(`token-${id}`, userId), consentId: id, consentExpiresAt: "2099-01-01", status: "active", createdAt: now, updatedAt: now })
      .run();
    db.insert(s.bankAccounts)
      .values({ id: `${id}-acc`, userId, connectedBankId: id, accountExternalId: `${id}-uid`, accountName: "Giro", accountType: "checking", currency: "EUR", balanceCents: 10000, autoSync: true, createdAt: now, updatedAt: now })
      .run();
    return `${id}-acc`;
  }

  const raw = (over: Partial<RawBankTransaction> & { bankTransactionId: string }): RawBankTransaction => ({
    bookingDate: "2026-11-10",
    amountCents: -4580,
    currency: "EUR",
    creditorName: "Markt am Eck",
    remittanceInformation: "Kartenzahlung",
    status: "booked",
    ...over,
  });

  async function sync(t: import("node:test").TestContext, accountId: string, userId: string, txs: RawBankTransaction[]) {
    const mock = t.mock.method(provider.getBankSyncProvider(), "fetchTransactions", async () => ({
      transactions: txs,
      balanceCents: 10000,
    }));
    const res = await engine.syncBankAccountTransactions(accountId, userId);
    mock.mock.restore();
    assert.equal(res.success, true, res.error);
    return res;
  }

  async function disconnect(t: import("node:test").TestContext, bankId: string) {
    const mock = t.mock.method(provider.getBankSyncProvider(), "revokeSession", async () => {});
    const res = await bankActions.disconnectBankAction(bankId);
    mock.mock.restore();
    assert.equal(res.success, true);
  }

  const rowsOf = (userId: string) =>
    db.select().from(s.transactions).where(orm.eq(s.transactions.userId, userId)).orderBy(orm.asc(s.transactions.createdAt), orm.asc(s.transactions.id)).all();
  const balanceOf = (accountId: string) =>
    db.select().from(s.bankAccounts).where(orm.eq(s.bankAccounts.id, accountId)).get()?.balanceCents;

  const editInput = (row: ReturnType<typeof rowsOf>[number], bankAccountId: string | null) => ({
    id: row.id,
    categoryId: row.categoryId,
    type: row.type,
    costType: row.costType,
    amountCents: row.amountCents,
    date: row.date,
    description: row.description,
    merchant: row.merchant ?? undefined,
    paymentMethod: row.paymentMethod,
    bankAccountId,
  });

  before(async () => {
    for (const suffix of ["", "-wal", "-shm"]) {
      if (fs.existsSync(testDbPath + suffix)) fs.unlinkSync(testDbPath + suffix);
    }
    const m = await import("../../src/lib/db/index");
    m.ensureDatabaseTables();
    db = m.db;
    s = await import("../../src/lib/db/schema");
    orm = await import("drizzle-orm");
    provider = await import("../../src/lib/bank-sync/provider");
    bankActions = await import("../../src/actions/bank-actions");
    txActions = await import("../../src/actions/transaction-actions");
    engine = await import("../../src/lib/bank-sync/sync-engine");
    ({ encryptBankToken } = await import("../../src/lib/crypto/vault"));
  });

  it("hängt Buchungen mit Bank-ID wieder an und behält Kategorie und Beleg", async (t) => {
    const userId = "re-id";
    createUser(userId);
    await sync(t, connectBank("re-id-1", userId), userId, [raw({ bankTransactionId: "B-1" })]);
    const [imported] = rowsOf(userId);
    db.update(s.transactions)
      .set({ categoryId: catFood(userId), manuallyClassified: true, receiptPath: `${userId}/beleg.webp`, reviewStatus: null })
      .where(orm.eq(s.transactions.id, imported.id))
      .run();

    await disconnect(t, "re-id-1");
    const accountId = connectBank("re-id-2", userId);
    const res = await sync(t, accountId, userId, [
      raw({ bankTransactionId: "B-1" }),
      raw({ bankTransactionId: "B-2", bookingDate: "2026-11-12" }),
    ]);

    assert.deepEqual([res.importedCount, res.skippedCount], [1, 1]);
    const rows = rowsOf(userId);
    assert.equal(rows.length, 2);
    const relinked = rows.find((r) => r.id === imported.id)!;
    assert.equal(relinked.bankAccountId, accountId);
    assert.equal(relinked.categoryId, catFood(userId));
    assert.equal(relinked.receiptPath, `${userId}/beleg.webp`);
    assert.equal(relinked.reviewStatus, null, "bereits geprüft, nicht erneut in der Prüfliste");
    assert.equal(balanceOf(accountId), 10000, "Saldo kommt von der Bank");
  });

  it("erkennt Buchungen mit Ersatz-ID am Händler, jede höchstens einmal", async (t) => {
    const userId = "re-gen";
    createUser(userId);
    await sync(t, connectBank("re-gen-1", userId), userId, [
      raw({ bankTransactionId: "gen_alt_0" }),
      raw({ bankTransactionId: "gen_alt_1" }),
      raw({ bankTransactionId: "gen_alt_2", creditorName: "Bäckerei" }),
    ]);
    const before = rowsOf(userId).map((r) => r.id).sort();
    assert.equal(before.length, 3);
    // Bis 1.1.2 leerte das Bearbeiten den Händler, die Beschreibung blieb
    db.update(s.transactions).set({ merchant: null }).where(orm.eq(s.transactions.description, "Bäckerei")).run();

    await disconnect(t, "re-gen-1");
    const accountId = connectBank("re-gen-2", userId);
    const res = await sync(t, accountId, userId, [
      raw({ bankTransactionId: "gen_neu_0" }),
      raw({ bankTransactionId: "gen_neu_1" }),
      raw({ bankTransactionId: "gen_neu_2", creditorName: "Bäckerei" }),
      raw({ bankTransactionId: "gen_neu_3", creditorName: "Kiosk" }),
    ]);

    assert.deepEqual([res.importedCount, res.skippedCount], [1, 3], "nur der Kiosk ist neu");
    const rows = rowsOf(userId);
    assert.equal(rows.length, 4);
    for (const id of before) {
      const row = rows.find((r) => r.id === id)!;
      assert.equal(row.bankAccountId, accountId);
      assert.match(row.bankTransactionId!, /^gen_neu_/);
    }

    const again = await sync(t, accountId, userId, [raw({ bankTransactionId: "gen_neu_0" }), raw({ bankTransactionId: "gen_neu_1" })]);
    assert.equal(again.importedCount, 0, "zweiter Abruf ändert nichts");
  });

  it("erkennt Buchungen am Händler, wenn die Bank neue IDs vergibt; gleiche IDs haben Vorrang", async (t) => {
    const userId = "re-newid";
    createUser(userId);
    await sync(t, connectBank("re-newid-1", userId), userId, [
      raw({ bankTransactionId: "N-1" }),
      raw({ bankTransactionId: "N-2" }),
      raw({ bankTransactionId: "N-3", creditorName: "Bäckerei" }),
    ]);
    const idOf = (bankTransactionId: string) => rowsOf(userId).find((r) => r.bankTransactionId === bankTransactionId)?.id;
    const [first, second, bakery] = [idOf("N-1"), idOf("N-2"), idOf("N-3")];

    await disconnect(t, "re-newid-1");
    const accountId = connectBank("re-newid-2", userId);
    // Der Umsatz mit neuer ID kommt zuerst und darf N-1 und N-2 nicht belegen
    const res = await sync(t, accountId, userId, [
      raw({ bankTransactionId: "N-9" }),
      raw({ bankTransactionId: "N-1" }),
      raw({ bankTransactionId: "N-2" }),
      raw({ bankTransactionId: "N-8", creditorName: "Bäckerei" }),
    ]);

    assert.deepEqual([res.importedCount, res.skippedCount], [1, 3], "nur N-9 ist neu");
    assert.equal(rowsOf(userId).length, 4);
    assert.equal(idOf("N-1"), first);
    assert.equal(idOf("N-2"), second);
    assert.equal(idOf("N-8"), bakery);
    assert.ok(rowsOf(userId).every((r) => r.bankAccountId === accountId));
  });

  it("verknüpft nur bei gleichem Datum, Betrag und Typ, mit neuer ID nur beim selben Händler", async (t) => {
    const userId = "re-strict";
    createUser(userId);
    await sync(t, connectBank("re-strict-1", userId), userId, [
      raw({ bankTransactionId: "S-1" }),
      raw({ bankTransactionId: "S-2" }),
      raw({ bankTransactionId: "S-3" }),
      raw({ bankTransactionId: "S-4" }),
    ]);
    await disconnect(t, "re-strict-1");
    const accountId = connectBank("re-strict-2", userId);
    const res = await sync(t, accountId, userId, [
      raw({ bankTransactionId: "S-1", bookingDate: "2026-11-11" }),
      raw({ bankTransactionId: "S-2", amountCents: -4581 }),
      raw({ bankTransactionId: "S-3", amountCents: 4580 }),
      raw({ bankTransactionId: "S-5", creditorName: "Kiosk" }),
    ]);
    assert.equal(res.importedCount, 4);
    assert.equal(rowsOf(userId).filter((r) => r.bankAccountId === null).length, 4);
  });

  it("lässt manuelle Buchungen und Buchungen anderer Benutzer unberührt", async (t) => {
    const other = "re-other";
    createUser(other);
    await sync(t, connectBank("re-other-1", other), other, [raw({ bankTransactionId: "X-1" }), raw({ bankTransactionId: "gen_x_0" })]);
    await disconnect(t, "re-other-1");

    const userId = "re-own";
    createUser(userId);
    const now = new Date();
    db.insert(s.transactions)
      .values({ id: "re-own-manual", userId, categoryId: catOther(userId), type: "expense", costType: "variable", amountCents: 4580, date: "2026-11-10", description: "Markt am Eck", merchant: "Markt am Eck", createdAt: now, updatedAt: now })
      .run();
    const res = await sync(t, connectBank("re-own-1", userId), userId, [raw({ bankTransactionId: "X-1" }), raw({ bankTransactionId: "gen_x_0" })]);

    assert.equal(res.importedCount, 2);
    assert.equal(rowsOf(userId).find((r) => r.id === "re-own-manual")!.bankAccountId, null);
    assert.ok(rowsOf(other).every((r) => r.bankAccountId === null));
  });

  it("sperrt das Löschen nur, solange die Buchung am Bankkonto hängt", async (t) => {
    const userId = "re-delete";
    createUser(userId);
    await sync(t, connectBank("re-delete-1", userId), userId, [
      raw({ bankTransactionId: "D-1" }),
      raw({ bankTransactionId: "D-2" }),
      raw({ bankTransactionId: "D-3" }),
    ]);
    const { queryTransactions } = await import("../../src/lib/transactions-list");
    const filter = { month: "2026-11", search: "", categoryId: "all", costType: "all", bankAccountId: "all" } as const;
    const ids = rowsOf(userId).map((r) => r.id);

    assert.equal((await txActions.deleteTransactionAction(ids[0])).success, false);
    const blocked = await txActions.batchDeleteTransactionsAction(ids);
    assert.deepEqual([blocked.count, blocked.skippedBankCount], [0, 3]);
    assert.ok(queryTransactions(userId, filter).rows.every((r) => r.isBankSynced));

    await disconnect(t, "re-delete-1");
    assert.ok(queryTransactions(userId, filter).rows.every((r) => !r.isBankSynced));
    assert.equal((await txActions.deleteTransactionAction(ids[0])).success, true);
    const batch = await txActions.batchDeleteTransactionsAction(ids.slice(1));
    assert.deepEqual([batch.count, batch.skippedBankCount], [2, 0]);
    assert.equal(rowsOf(userId).length, 0);
  });

  it("ordnet eine getrennte Buchung einem anderen Konto zu, ohne sie dort zu sperren", async (t) => {
    const userId = "re-move";
    createUser(userId);
    await sync(t, connectBank("re-move-1", userId), userId, [raw({ bankTransactionId: "M-1" })]);
    const now = new Date();
    db.insert(s.bankAccounts)
      .values({ id: "re-move-cash", userId, connectedBankId: null, accountExternalId: "re-move-cash", accountName: "Bargeld", accountType: "checking", currency: "EUR", balanceCents: 20000, autoSync: false, createdAt: now, updatedAt: now })
      .run();
    const linked = rowsOf(userId)[0];
    assert.equal((await txActions.updateTransactionAction(editInput(linked, "re-move-cash"))).success, false);

    await disconnect(t, "re-move-1");
    const moved = await txActions.updateTransactionAction(editInput(rowsOf(userId)[0], "re-move-cash"));
    assert.equal(moved.success, true);
    const row = rowsOf(userId)[0];
    assert.equal(row.bankAccountId, "re-move-cash");
    assert.equal(row.bankTransactionId, null);
    assert.equal(balanceOf("re-move-cash"), 20000 - 4580);

    assert.equal((await txActions.deleteTransactionAction(row.id)).success, true);
    assert.equal(balanceOf("re-move-cash"), 20000);
  });

  it("behält die Bank-ID beim Bearbeiten ohne Kontowechsel", async (t) => {
    const userId = "re-edit";
    createUser(userId);
    await sync(t, connectBank("re-edit-1", userId), userId, [raw({ bankTransactionId: "E-1" })]);
    await disconnect(t, "re-edit-1");
    const res = await txActions.updateTransactionAction({ ...editInput(rowsOf(userId)[0], null), categoryId: catFood(userId) });
    assert.equal(res.success, true);
    assert.equal(rowsOf(userId)[0].bankTransactionId, "E-1");
  });

  it("behält den Händler beim Bearbeiten, solange er nicht ausdrücklich geändert wird", async (t) => {
    const userId = "re-merchant";
    createUser(userId);
    await sync(t, connectBank("re-merchant-1", userId), userId, [raw({ bankTransactionId: "H-1" })]);
    const merchant = () => rowsOf(userId)[0].merchant;
    // Wie der Bearbeiten-Dialog: ohne Händler und ohne Kontowechsel
    const { merchant: _merchant, bankAccountId: _account, ...input } = editInput(rowsOf(userId)[0], null);

    assert.equal((await txActions.updateTransactionAction({ ...input, description: "Wocheneinkauf" })).success, true);
    assert.equal(rowsOf(userId)[0].description, "Wocheneinkauf");
    assert.equal(merchant(), "Markt am Eck");

    assert.equal((await txActions.updateTransactionAction({ ...input, merchant: " Hofladen " })).success, true);
    assert.equal(merchant(), "Hofladen");

    assert.equal((await txActions.updateTransactionAction({ ...input, merchant: null })).success, true);
    assert.equal(merchant(), null);
  });
});
