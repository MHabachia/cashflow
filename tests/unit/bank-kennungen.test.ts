import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/**
 * Wiedererkennen von Bankbuchungen: Die Abrufe laufen durch den echten Provider
 * mit nachgestellten Antworten von Enable Banking, damit auch die Wahl der
 * Kennung geprüft wird.
 */

const testDbPath = path.resolve("./data/test-bank-kennungen.db");
process.env.DATABASE_PATH = testDbPath;
process.env.AUTH_SECRET = "test_secret_for_bank_identifier_unit_tests_32";

type ApiTransaction = Record<string, unknown>;

describe("Bankbuchungen wiedererkennen", async () => {
  let db: typeof import("../../src/lib/db/index").db;
  let s: typeof import("../../src/lib/db/schema");
  let orm: typeof import("drizzle-orm");
  let provider: typeof import("../../src/lib/bank-sync/provider");
  let engine: typeof import("../../src/lib/bank-sync/sync-engine");
  let encryptBankToken: typeof import("../../src/lib/crypto/vault").encryptBankToken;
  let live: InstanceType<typeof import("../../src/lib/bank-sync/provider").EnableBankingLiveProvider>;
  const originalFetch = global.fetch;

  /** Jeder Test bekommt einen eigenen Benutzer mit einem Bankkonto. */
  function createAccount(userId: string) {
    const now = new Date();
    db.insert(s.user).values({ id: userId, name: userId, email: `${userId}@kosten.local`, createdAt: now, updatedAt: now }).run();
    db.insert(s.categories)
      .values([
        { id: `${userId}-food`, userId, name: "Lebensmittel", type: "expense", createdAt: now },
        { id: `${userId}-other`, userId, name: "Sonstiges", type: "expense", createdAt: now },
      ])
      .run();
    db.insert(s.connectedBanks)
      .values({ id: `${userId}-bank`, userId, provider: "enable_banking", institutionId: "ING_DE", institutionName: "ING", encryptedAccessToken: encryptBankToken("token", userId), consentId: "c", consentExpiresAt: "2099-01-01", status: "active", createdAt: now, updatedAt: now })
      .run();
    db.insert(s.bankAccounts)
      .values({ id: `${userId}-acc`, userId, connectedBankId: `${userId}-bank`, accountExternalId: `${userId}-uid-1`, accountName: "Giro", accountType: "checking", currency: "EUR", balanceCents: 0, autoSync: true, createdAt: now, updatedAt: now })
      .run();
    return `${userId}-acc`;
  }

  const api = (over: ApiTransaction = {}): ApiTransaction => ({
    booking_date: "2026-11-10",
    transaction_amount: { amount: "45.80", currency: "EUR" },
    credit_debit_indicator: "DBIT",
    creditor: { name: "Markt am Eck" },
    remittance_information: ["Kartenzahlung"],
    status: "BOOK",
    ...over,
  });

  async function sync(t: import("node:test").TestContext, userId: string, pages: ApiTransaction[] | ApiTransaction[][]) {
    const list = (Array.isArray(pages[0]) ? pages : [pages]) as ApiTransaction[][];
    global.fetch = async (input: RequestInfo | URL) => {
      const url = new URL(input.toString());
      if (url.pathname.endsWith("/transactions")) {
        const page = Number(url.searchParams.get("continuation_key") ?? 0);
        return Response.json({ transactions: list[page], continuation_key: page + 1 < list.length ? String(page + 1) : null });
      }
      return new Response("Not found", { status: 404 });
    };
    const mock = t.mock.method(provider.getBankSyncProvider(), "fetchTransactions", live.fetchTransactions.bind(live));
    try {
      const res = await engine.syncBankAccountTransactions(`${userId}-acc`, userId);
      assert.equal(res.success, true, res.error);
      return res;
    } finally {
      mock.mock.restore();
      global.fetch = originalFetch;
    }
  }

  const rowsOf = (userId: string) =>
    db.select().from(s.transactions).where(orm.eq(s.transactions.userId, userId)).orderBy(orm.asc(s.transactions.date), orm.asc(s.transactions.amountCents), orm.asc(s.transactions.id)).all();

  /** Buchung, wie sie eine frühere Version gespeichert hat. */
  function insertStored(userId: string, id: string, bankTransactionId: string, over: Partial<ReturnType<typeof rowsOf>[number]> = {}) {
    const now = new Date();
    db.insert(s.transactions)
      .values({ id, userId, categoryId: `${userId}-food`, type: "expense", costType: "variable", amountCents: 4580, date: "2026-11-10", description: "Markt am Eck", merchant: "Markt am Eck", paymentMethod: "transfer", bankAccountId: `${userId}-acc`, bankTransactionId, createdAt: now, updatedAt: now, ...over })
      .run();
  }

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
    engine = await import("../../src/lib/bank-sync/sync-engine");
    ({ encryptBankToken } = await import("../../src/lib/crypto/vault"));
    const { privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
    live = new provider.EnableBankingLiveProvider("test-app", privateKey.export({ type: "pkcs8", format: "pem" }) as string);
  });

  after(() => {
    global.fetch = originalFetch;
  });

  it("Ursache 1: legt Buchungen bei wechselnder transaction_id nicht doppelt an", async (t) => {
    const userId = "id-wechsel";
    createAccount(userId);
    for (const run of [1, 2, 3]) {
      const res = await sync(t, userId, [api({ transaction_id: `lauf-${run}`, entry_reference: "REF-1" })]);
      assert.equal(res.importedCount, run === 1 ? 1 : 0);
    }
    assert.deepEqual(rowsOf(userId).map((r) => r.bankTransactionId), ["REF-1"]);
  });

  it("Ursache 1: gilt auch für Banken ohne entry_reference", async (t) => {
    const userId = "id-ohne-ref";
    createAccount(userId);
    await sync(t, userId, [api({ transaction_id: "a" })]);
    await sync(t, userId, [api({ transaction_id: "b" })]);
    assert.equal(rowsOf(userId).length, 1);
  });

  it("Ursache 2: legt nach dem Erneuern der Zustimmung nichts doppelt an", async (t) => {
    const userId = "id-erneuert";
    const accountId = createAccount(userId);
    await sync(t, userId, [api()]);
    // Neue Zustimmung: Enable Banking vergibt eine neue Konto-Kennung
    db.update(s.bankAccounts).set({ accountExternalId: `${userId}-uid-2` }).where(orm.eq(s.bankAccounts.id, accountId)).run();
    const res = await sync(t, userId, [api()]);
    assert.equal(res.importedCount, 0);
    assert.equal(rowsOf(userId).length, 1);
  });

  it("Ursache 3: übernimmt verschiedene Umsätze mit derselben entry_reference", async (t) => {
    const userId = "id-doppelt";
    createAccount(userId);
    const both = [
      api({ entry_reference: "0" }),
      api({ entry_reference: "0", booking_date: "2026-11-11", transaction_amount: { amount: "9.99", currency: "EUR" } }),
    ];
    await sync(t, userId, both);
    assert.deepEqual(rowsOf(userId).map((r) => r.amountCents), [4580, 999]);

    // Später liefert ein Abruf nur noch einen davon und dazu einen neuen Umsatz
    const next = api({ entry_reference: "0", booking_date: "2026-11-20", transaction_amount: { amount: "3.00", currency: "EUR" } });
    await sync(t, userId, [both[1]]);
    await sync(t, userId, [next]);
    await sync(t, userId, [next]);
    await sync(t, userId, [...both, next]);
    assert.deepEqual(rowsOf(userId).map((r) => r.amountCents), [4580, 999, 300]);
  });

  it("Ursache 4: übernimmt nur gebuchte Umsätze", async (t) => {
    const userId = "id-status";
    createAccount(userId);
    const states = ["PDNG", "HOLD", "SCHD", "CNCL", "RJCT"];
    const res = await sync(t, userId, states.map((status, i) => api({ status, entry_reference: `S-${i}`, booking_date: `2026-11-1${i}` })));
    assert.deepEqual([res.importedCount, res.skippedCount], [0, 5]);
    await sync(t, userId, [api({ status: "BOOK", entry_reference: "S-1" }), api({ status: undefined, entry_reference: "S-9", booking_date: "2026-11-19" })]);
    assert.deepEqual(rowsOf(userId).map((r) => r.bankTransactionId), ["S-1", "S-9"]);
  });

  it("zieht alte Kennungen um und behält Kategorie, Beleg und Aufteilung", async (t) => {
    const userId = "id-umzug";
    createAccount(userId);
    insertStored(userId, "umzug-1", "T-1", { receiptPath: `${userId}/beleg.webp`, isSplit: true });
    // Bearbeitete Buchung: Datum verschoben, die alte Kennung stimmt noch
    insertStored(userId, "umzug-2", "T-2", { date: "2026-11-13", amountCents: 1200, description: "Mein Text", merchant: null });
    const res = await sync(t, userId, [
      api({ transaction_id: "T-1", entry_reference: "R-1" }),
      api({ transaction_id: "T-2", entry_reference: "R-2", booking_date: "2026-11-12", transaction_amount: { amount: "12.00", currency: "EUR" } }),
    ]);
    assert.equal(res.importedCount, 0);
    const [first, second] = rowsOf(userId);
    assert.deepEqual(
      [first.id, first.bankTransactionId, first.categoryId, first.receiptPath, first.isSplit],
      ["umzug-1", "R-1", `${userId}-food`, `${userId}/beleg.webp`, true]
    );
    assert.deepEqual([second.id, second.bankTransactionId, second.date, second.description], ["umzug-2", "R-2", "2026-11-13", "Mein Text"]);
  });

  it("unterscheidet gleiche Einkäufe am selben Tag, auch wenn der zweite später gebucht wird", async (t) => {
    const userId = "id-gleich";
    createAccount(userId);
    insertStored(userId, "gleich-1", "alt-1");
    await sync(t, userId, [api({ transaction_id: "n-1", entry_reference: "G-1" })]);
    await sync(t, userId, [api({ entry_reference: "G-2" }), api({ entry_reference: "G-1" })]);
    await sync(t, userId, [api({ entry_reference: "G-1" }), api({ entry_reference: "G-2" })]);
    const rows = rowsOf(userId);
    assert.deepEqual(rows.map((r) => r.bankTransactionId).sort(), ["G-1", "G-2"]);
    assert.equal(rows.find((r) => r.id === "gleich-1")?.bankTransactionId, "G-1");
  });

  it("zählt einen Umsatz nur einmal, der auf zwei Seiten der Antwort steht", async (t) => {
    const userId = "id-seiten";
    createAccount(userId);
    const res = await sync(t, userId, [[api({ transaction_id: "P-1" })], [api({ transaction_id: "P-1" }), api({ transaction_id: "P-2" })]]);
    assert.equal(res.importedCount, 2);
  });

  it("lässt eine echte Buchung mit anderem Händler nicht in einer alten Doppelung verschwinden", async (t) => {
    const userId = "id-doppelung";
    createAccount(userId);
    insertStored(userId, "doppelt-1", "alt-1");
    insertStored(userId, "doppelt-2", "alt-2");
    await sync(t, userId, [api({ entry_reference: "D-1" }), api({ entry_reference: "D-2", creditor: { name: "Kiosk" } })]);
    assert.deepEqual(rowsOf(userId).map((r) => r.merchant).sort(), ["Kiosk", "Markt am Eck", "Markt am Eck"]);
  });

  it("erkennt umbenannte Buchungen ohne Händler nur bei eindeutiger Zuordnung", async (t) => {
    const userId = "id-umbenannt";
    createAccount(userId);
    insertStored(userId, "name-1", "alt-1", { description: "Wocheneinkauf", merchant: null });
    await sync(t, userId, [api({ entry_reference: "U-1" })]);
    assert.deepEqual(rowsOf(userId).map((r) => [r.id, r.bankTransactionId, r.description]), [["name-1", "U-1", "Wocheneinkauf"]]);
  });

  it("löscht vorhandene Doppelungen, ohne dass der nächste Abruf sie neu anlegt", async (t) => {
    const actions = await import("../../src/actions/transaction-actions");
    // Beide Fälle: die Buchung mit der neuen und die mit der alten Kennung löschen
    for (const deleteNew of [true, false]) {
      const userId = `id-loeschen-${deleteNew}`;
      const accountId = createAccount(userId);
      process.env.TEST_USER_ID = userId;
      insertStored(userId, `${userId}-1`, "alt-1");
      insertStored(userId, `${userId}-2`, "alt-2");
      const fetched = [api({ transaction_id: "neu", entry_reference: "L-1" })];
      await sync(t, userId, fetched);
      assert.equal(rowsOf(userId).length, 2);
      const balance = () => db.select().from(s.bankAccounts).where(orm.eq(s.bankAccounts.id, accountId)).get()?.balanceCents;
      const before = balance();

      const target = rowsOf(userId).find((r) => (r.bankTransactionId === "L-1") === deleteNew)!;
      assert.deepEqual(await actions.deleteDuplicateTransactionAction(target.id), { success: true });
      assert.equal(balance(), before, "Saldo kommt von der Bank");

      const res = await sync(t, userId, fetched);
      assert.equal(res.importedCount, 0);
      const [last, ...rest] = rowsOf(userId);
      assert.deepEqual([last.bankTransactionId, rest.length], ["L-1", 0]);

      // Die letzte Bankbuchung bleibt geschützt
      assert.equal((await actions.deleteDuplicateTransactionAction(last.id)).success, false);
      assert.equal(rowsOf(userId).length, 1);
    }
  });

  it("löscht über die Duplikat-Suche keine Buchungen anderer Benutzer", async () => {
    const actions = await import("../../src/actions/transaction-actions");
    const owner = "id-besitzer";
    createAccount(owner);
    createAccount("id-angreifer");
    insertStored(owner, "besitz-1", "B-1");
    insertStored(owner, "besitz-2", "B-2");
    process.env.TEST_USER_ID = "id-angreifer";
    await actions.deleteDuplicateTransactionAction("besitz-1");
    assert.equal(rowsOf(owner).length, 2);
  });

  it("lässt Buchungen anderer Benutzer und Konten unberührt", async (t) => {
    const other = "id-fremd";
    const userId = "id-eigen";
    createAccount(other);
    createAccount(userId);
    insertStored(other, "fremd-1", "F-1");
    const now = new Date();
    db.insert(s.bankAccounts)
      .values({ id: `${userId}-acc-2`, userId, connectedBankId: `${userId}-bank`, accountExternalId: "zweites", accountName: "Karte", accountType: "credit_card", currency: "EUR", autoSync: true, createdAt: now, updatedAt: now })
      .run();
    insertStored(userId, "eigen-2", "F-1", { bankAccountId: `${userId}-acc-2` });

    const res = await sync(t, userId, [api({ transaction_id: "F-1", entry_reference: "N-1" })]);
    assert.equal(res.importedCount, 1);
    assert.equal(rowsOf(other)[0].bankTransactionId, "F-1");
    assert.equal(rowsOf(userId).find((r) => r.id === "eigen-2")?.bankTransactionId, "F-1");
  });
});
