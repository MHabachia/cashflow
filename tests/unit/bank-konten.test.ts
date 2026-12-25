import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { matchBankAccounts, UNKNOWN_IBAN_MASK, type AccountIdentity } from "../../src/lib/bank-sync/account-matching";

/**
 * Wiedererkennen von Bankkonten beim Verbinden und Erneuern: Die Konten laufen
 * durch den echten Provider mit nachgestellten Antworten von Enable Banking.
 */

const testDbPath = path.resolve("./data/test-bank-konten.db");
process.env.DATABASE_PATH = testDbPath;
process.env.AUTH_SECRET = "test_secret_for_bank_account_matching_tests_32";

interface ApiAccount {
  uid: string;
  identification_hash?: string;
  account_id?: { iban?: string; other?: { identification: string; scheme_name: string } };
  all_account_ids?: { identification: string; scheme_name: string }[];
  name?: string;
  product?: string;
  details?: string;
  currency?: string;
  cash_account_type?: string;
}

const card = (hash: string, over: Partial<ApiAccount> = {}): ApiAccount => ({
  uid: crypto.randomUUID(),
  identification_hash: hash,
  name: hash,
  currency: "EUR",
  cash_account_type: "CARD",
  ...over,
});

const giro = (hash: string, iban: string, over: Partial<ApiAccount> = {}): ApiAccount =>
  card(hash, { account_id: { iban }, cash_account_type: "CACC", ...over });

describe("Bankkonten wiedererkennen", async () => {
  let db: typeof import("../../src/lib/db/index").db;
  let s: typeof import("../../src/lib/db/schema");
  let orm: typeof import("drizzle-orm");
  let provider: typeof import("../../src/lib/bank-sync/provider");
  let engine: typeof import("../../src/lib/bank-sync/sync-engine");
  let save: typeof import("../../src/lib/bank-sync/save-accounts");
  let encryptBankToken: typeof import("../../src/lib/crypto/vault").encryptBankToken;
  let live: InstanceType<typeof import("../../src/lib/bank-sync/provider").EnableBankingLiveProvider>;
  const originalFetch = global.fetch;

  /** Benutzer mit einer Bank ohne Konten, liefert die ID der Bank. */
  function createBank(userId: string): string {
    const now = new Date();
    db.insert(s.user).values({ id: userId, name: userId, email: `${userId}@kosten.local`, createdAt: now, updatedAt: now }).run();
    return addBank(userId, "ING_DE");
  }

  function addBank(userId: string, institutionId: string): string {
    const now = new Date();
    const id = `${userId}-${institutionId}`;
    db.insert(s.connectedBanks)
      .values({ id, userId, provider: "enable_banking", institutionId, institutionName: institutionId, encryptedAccessToken: encryptBankToken("token", userId), consentId: "c", consentExpiresAt: "2099-01-01", status: "active", createdAt: now, updatedAt: now })
      .run();
    return id;
  }

  /** Zustimmung erteilen oder erneuern: Antwort der Bank lesen und Konten speichern. */
  async function connect(userId: string, bankId: string, accounts: ApiAccount[]) {
    global.fetch = async () => Response.json({ session_id: "token", accounts });
    try {
      const exchange = await live.exchangeSessionCode({ code: "code", institutionId: "ING_DE", userId });
      db.transaction((tx) =>
        save.saveDiscoveredAccounts(tx, { userId, connectedBankId: bankId, accounts: exchange.accounts, now: new Date() })
      );
    } finally {
      global.fetch = originalFetch;
    }
    return accountsOf(bankId);
  }

  const accountsOf = (bankId: string) =>
    db.select().from(s.bankAccounts).where(orm.eq(s.bankAccounts.connectedBankId, bankId)).orderBy(orm.asc(s.bankAccounts.accountName)).all();

  const uidByName = (rows: ReturnType<typeof accountsOf>) =>
    Object.fromEntries(rows.map((r) => [r.accountName, r.accountExternalId]));
  const idByName = (rows: ReturnType<typeof accountsOf>) => Object.fromEntries(rows.map((r) => [r.accountName, r.id]));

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
    save = await import("../../src/lib/bank-sync/save-accounts");
    ({ encryptBankToken } = await import("../../src/lib/crypto/vault"));
    const { privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
    live = new provider.EnableBankingLiveProvider("test-app", privateKey.export({ type: "pkcs8", format: "pem" }) as string);
  });

  after(() => {
    global.fetch = originalFetch;
  });

  it("Ursache 1: legt zwei Karten ohne IBAN getrennt an und findet sie nach dem Erneuern wieder", async () => {
    const userId = "konto-karten";
    const bankId = createBank(userId);
    const first = await connect(userId, bankId, [card("Karte A"), card("Karte B")]);
    assert.deepEqual(first.map((r) => r.accountName), ["Karte A", "Karte B"]);

    // Neue Zustimmung: neue Konto-Kennungen, andere Reihenfolge
    const [a, b] = [card("Karte A"), card("Karte B")];
    const renewed = await connect(userId, bankId, [b, a]);
    assert.deepEqual(idByName(renewed), idByName(first));
    assert.deepEqual(uidByName(renewed), { "Karte A": a.uid, "Karte B": b.uid });
  });

  it("Ursache 2: hält Währungskonten mit gemeinsamer IBAN auseinander", async () => {
    const userId = "konto-waehrung";
    const bankId = createBank(userId);
    const iban = "DE89370400440532013000";
    const eur = () => giro("gemeinsam", iban, { name: "Euro" });
    const usd = () => giro("gemeinsam", iban, { name: "Dollar", currency: "USD" });
    const first = await connect(userId, bankId, [eur(), usd()]);
    assert.deepEqual(first.map((r) => [r.accountName, r.currency]), [["Dollar", "USD"], ["Euro", "EUR"]]);

    const [e, u] = [eur(), usd()];
    const renewed = await connect(userId, bankId, [u, e]);
    assert.deepEqual(idByName(renewed), idByName(first));
    assert.deepEqual(uidByName(renewed), { Dollar: u.uid, Euro: e.uid });
  });

  it("Ursache 2: hält Konten auseinander, deren verkürzte IBAN gleich ist", async () => {
    const userId = "konto-maske";
    const bankId = createBank(userId);
    const rows = await connect(userId, bankId, [
      giro("Konto 1", "DE11111111111111111234"),
      giro("Konto 2", "DE22222222222222221234"),
    ]);
    assert.equal(rows[0].ibanMasked, rows[1].ibanMasked);
    assert.deepEqual(rows.map((r) => r.accountName), ["Konto 1", "Konto 2"]);
  });

  it("Ursache 3: findet ein Konto mit selbst geänderter Nummer wieder und behält Name, Nummer und Notiz", async () => {
    const userId = "konto-nummer";
    const bankId = createBank(userId);
    const iban = "DE89370400440532013000";
    const [before] = await connect(userId, bankId, [giro("Giro", iban)]);
    db.update(s.bankAccounts).set({ accountName: "Haushalt", ibanMasked: "Gemeinschaftskonto", notes: "Miete" }).where(orm.eq(s.bankAccounts.id, before.id)).run();

    const renewed = giro("Giro", iban);
    const rows = await connect(userId, bankId, [renewed]);
    assert.equal(rows.length, 1);
    assert.deepEqual(
      [rows[0].id, rows[0].accountName, rows[0].ibanMasked, rows[0].notes, rows[0].accountExternalId],
      [before.id, "Haushalt", "Gemeinschaftskonto", "Miete", renewed.uid]
    );
  });

  it("lässt Konten anderer Benutzer und anderer Banken unberührt", async () => {
    const own = createBank("konto-eigen");
    const otherBank = addBank("konto-eigen", "DKB_DE");
    const foreign = createBank("konto-fremd");
    await connect("konto-eigen", otherBank, [card("Gleich")]);
    await connect("konto-fremd", foreign, [card("Gleich")]);
    const untouched = [accountsOf(otherBank), accountsOf(foreign)];

    assert.equal((await connect("konto-eigen", own, [card("Gleich")])).length, 1);
    assert.deepEqual([accountsOf(otherBank), accountsOf(foreign)], untouched);
  });

  it("übernimmt Kontoart und Bezeichnung von der Bank", async () => {
    const bankId = createBank("konto-art");
    const holder = { name: "Erika Muster" };
    const rows = await connect("konto-art", bankId, [
      card("a", { ...holder, product: "Visa Gold", details: "Meine Karte" }),
      card("b", { ...holder, cash_account_type: "SVGS", details: "Tagesgeld" }),
      card("c", { ...holder, cash_account_type: "CACC" }),
      card("d", { name: undefined, cash_account_type: "SVGS" }),
      card("e", { name: undefined, cash_account_type: "LOAN" }),
    ]);
    assert.deepEqual(Object.fromEntries(rows.map((r) => [r.accountName, r.accountType])), {
      "Visa Gold": "credit_card",
      Tagesgeld: "savings",
      "Erika Muster": "checking",
      Sparkonto: "savings",
      Girokonto: "checking",
    });
  });

  it("zeigt ohne IBAN die letzten vier Stellen der Karten- oder Kontonummer, sonst nichts", async () => {
    const bankId = createBank("konto-stellen");
    const other = (identification: string, scheme_name: string) => ({ account_id: { other: { identification, scheme_name } } });
    const rows = await connect("konto-stellen", bankId, [
      card("1 Karte", other("5401********9876", "CPAN")),
      card("2 Konto", other("0532013000", "BBAN")),
      card("3 Kunde", other("12345678", "CUST")),
      card("4 Verdeckt", other("5401********", "CPAN")),
      card("5 Karte vor Konto", { ...other("0532013000", "BBAN"), all_account_ids: [{ identification: "5401 2345 6789 1111", scheme_name: "CPAN" }] }),
    ]);
    assert.deepEqual(rows.map((r) => r.ibanMasked), [
      "**** **** **** 9876",
      "**** **** **** 3000",
      UNKNOWN_IBAN_MASK,
      UNKNOWN_IBAN_MASK,
      "**** **** **** 1111",
    ]);
  });

  it("berichtigt Kontoart und Nummer einer Karte aus 1.1.3 beim Erneuern, der Name bleibt", async () => {
    const userId = "konto-berichtigt";
    const bankId = createBank(userId);
    const now = new Date();
    db.insert(s.bankAccounts)
      .values({ id: "alt-karte", userId, connectedBankId: bankId, accountExternalId: crypto.randomUUID(), ibanMasked: UNKNOWN_IBAN_MASK, accountName: "Erika Muster", accountType: "checking", currency: "EUR", balanceCents: -5000, autoSync: true, createdAt: now, updatedAt: now })
      .run();
    const rows = await connect(userId, bankId, [
      card("h", { product: "Visa Gold", account_id: { other: { identification: "5401********9876", scheme_name: "CPAN" } } }),
    ]);
    assert.deepEqual(
      rows.map((r) => [r.id, r.accountName, r.accountType, r.ibanMasked, r.balanceCents]),
      [["alt-karte", "Erika Muster", "credit_card", "**** **** **** 9876", -5000]]
    );
  });

  it("nimmt ein erkanntes Sparkonto aus dem Startsaldo der Prognose, nicht aus dem Nettovermögen", async () => {
    const { computeBalanceBreakdown, computeLiquidityForecast } = await import("../../src/lib/forecast");
    const userId = "konto-prognose";
    const bankId = createBank(userId);
    await connect(userId, bankId, [
      giro("giro", "DE89370400440532013000"),
      card("karte"),
      card("spar", { cash_account_type: "SVGS" }),
    ]);
    for (const [name, balanceCents] of [["giro", 100000], ["karte", -20000], ["spar", 500000]] as const) {
      db.update(s.bankAccounts).set({ balanceCents }).where(orm.and(orm.eq(s.bankAccounts.connectedBankId, bankId), orm.eq(s.bankAccounts.accountName, name))).run();
    }
    assert.equal(computeLiquidityForecast(userId).startBalanceCents, 80000);
    assert.equal(computeBalanceBreakdown(userId).netWorthCents, 580000);
  });

  describe("Hash nachtragen", () => {
    /** Konto aus 1.1.3: ohne Hash, abgerufen über den echten Provider. */
    async function syncWithSession(t: import("node:test").TestContext, userId: string, accountId: string, sessionResponse: () => Response) {
      let sessionCalls = 0;
      global.fetch = async (input: RequestInfo | URL) => {
        const url = new URL(input.toString());
        if (url.pathname.endsWith("/transactions")) return Response.json({ transactions: [], continuation_key: null });
        if (url.pathname === "/sessions/token") {
          sessionCalls++;
          return sessionResponse();
        }
        return new Response("Not found", { status: 404 });
      };
      const active = provider.getBankSyncProvider();
      const mocks = [
        t.mock.method(active, "fetchTransactions", live.fetchTransactions.bind(live)),
        t.mock.method(active, "fetchIdentificationHash", live.fetchIdentificationHash.bind(live)),
      ];
      try {
        const res = await engine.syncBankAccountTransactions(accountId, userId);
        assert.equal(res.success, true, res.error);
        return sessionCalls;
      } finally {
        for (const m of mocks) m.mock.restore();
        global.fetch = originalFetch;
      }
    }

    it("ergänzt ihn beim Abruf, versucht es nach einem Fehler erneut und fragt danach nicht mehr", async (t) => {
      const userId = "konto-nachtrag";
      const bankId = createBank(userId);
      const old = card("Karte", { identification_hash: undefined });
      const [account] = await connect(userId, bankId, [old]);
      assert.equal(account.identificationHash, null);

      t.mock.method(console, "warn", () => {});
      await syncWithSession(t, userId, account.id, () => new Response("Fehler", { status: 500 }));
      assert.equal(accountsOf(bankId)[0].identificationHash, null);

      const session = () =>
        Response.json({
          accounts: ["andere", old.uid],
          accounts_data: [
            { uid: "andere", identification_hash: "hash-andere" },
            { uid: old.uid, identification_hash: "hash-karte" },
          ],
        });
      assert.equal(await syncWithSession(t, userId, account.id, session), 1);
      assert.equal(accountsOf(bankId)[0].identificationHash, "hash-karte");
      assert.equal(await syncWithSession(t, userId, account.id, session), 0);

      // Beim Erneuern kommt eine zweite Karte dazu: Die erste behält ihren Eintrag
      const renewed = card("hash-karte", { name: "Karte" });
      const rows = await connect(userId, bankId, [card("hash-neu", { name: "Zweite" }), renewed]);
      assert.equal(rows.length, 2);
      assert.equal(rows.find((r) => r.id === account.id)?.accountExternalId, renewed.uid);
    });
  });
});

describe("Zuordnung der Konten", () => {
  const entry = (over: Partial<AccountIdentity>): AccountIdentity => ({
    accountExternalId: crypto.randomUUID(),
    identificationHash: null,
    ibanMasked: UNKNOWN_IBAN_MASK,
    currency: "EUR",
    ...over,
  });

  it("erkennt ein einzelnes Konto ohne Hash und ohne IBAN", () => {
    const stored = [entry({}), entry({ ibanMasked: "DE** **** **** **** 1234" })];
    assert.deepEqual(matchBankAccounts([entry({ identificationHash: "h" })], stored), [stored[0]]);
    // Die Bank liefert eine Kartennummer, die 1.1.3 nicht gespeichert hat
    const withNumber = entry({ identificationHash: "h", ibanMasked: "**** **** **** 9876" });
    assert.deepEqual(matchBankAccounts([withNumber], stored), [stored[0]]);
    const withIban = entry({ identificationHash: "h", ibanMasked: "DE** **** **** **** 9999" });
    assert.deepEqual(matchBankAccounts([withIban], stored), [null]);
  });

  it("rät nicht, wenn mehrere Konten ohne Hash passen", () => {
    const two = [entry({ identificationHash: "a" }), entry({ identificationHash: "b" })];
    assert.deepEqual(matchBankAccounts(two, [entry({})]), [null, null]);
    assert.deepEqual(matchBankAccounts([two[0]], [entry({}), entry({})]), [null]);
  });

  it("ordnet über die verkürzte IBAN nur Einträge ohne Hash zu", () => {
    const ibanMasked = "DE** **** **** **** 1234";
    const found = entry({ identificationHash: "neu", ibanMasked });
    const legacy = entry({ ibanMasked });
    assert.deepEqual(matchBankAccounts([found], [legacy]), [legacy]);
    assert.deepEqual(matchBankAccounts([found], [entry({ ibanMasked, identificationHash: "anderes" })]), [null]);
    assert.deepEqual(matchBankAccounts([found], [entry({ ibanMasked, currency: "USD" })]), [null]);
  });

  it("findet ein Konto wieder, dessen Währung die Bank anders meldet", () => {
    const stored = [entry({ identificationHash: "h", currency: "EUR" })];
    assert.deepEqual(matchBankAccounts([entry({ identificationHash: "h", currency: "XXX" })], stored), stored);
  });

  it("vergibt jeden Eintrag nur einmal, die Konto-Kennung hat Vorrang", () => {
    const stored = [entry({ identificationHash: "h" }), entry({ identificationHash: "h" })];
    const same = entry({ identificationHash: "h", accountExternalId: stored[0].accountExternalId });
    const other = entry({ identificationHash: "h" });
    assert.deepEqual(matchBankAccounts([other, same], stored), [stored[1], stored[0]]);
  });
});

describe("Migration 15: beständige Konto-Kennung", () => {
  it("ergänzt die Spalte auf dem Stand von 1.1.3 und lässt sich erneut ausführen", async () => {
    const Database = (await import("better-sqlite3")).default;
    const { MIGRATIONS, runMigrations } = await import("../../src/lib/db/migrations");
    const conn = new Database(path.join(fs.mkdtempSync(path.join(os.tmpdir(), "cashflow-m15-")), "m15.db"));
    try {
      runMigrations(conn, MIGRATIONS.filter((m) => m.id < 15));
      conn.exec(`INSERT INTO user (id, name, email, created_at, updated_at) VALUES ('a', 'A', 'a@x', 1, 1);
        INSERT INTO bank_accounts (id, user_id, account_external_id, account_name, created_at, updated_at) VALUES ('k', 'a', 'ext', 'Giro', 1, 1);`);
      assert.deepEqual(runMigrations(conn, MIGRATIONS.filter((m) => m.id <= 15)), [15]);
      assert.deepEqual(conn.prepare("SELECT account_name, identification_hash FROM bank_accounts").all(), [{ account_name: "Giro", identification_hash: null }]);
      assert.doesNotThrow(() => MIGRATIONS.find((m) => m.id === 15)!.up(conn));
    } finally {
      conn.close();
    }
  });
});
