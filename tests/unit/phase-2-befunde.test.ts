import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

/**
 * Tests zum Behebungsplan Phase 2 (mittlere und niedrige Befunde):
 * Eingaben in Server Actions, Kontowechsel, Import-Grenzen, CAMT-Entitäten,
 * Geräte-Limit, Sammel-Löschen, Sicherung per Stream, Service Worker und HSTS.
 */

const testDbPath = path.resolve("./data/test-phase-2-befunde.db");
process.env.DATABASE_PATH = testDbPath;
const backupDir = path.resolve("./data/test-phase-2-backups");
process.env.BACKUP_DIR = backupDir;
for (const suffix of ["", "-wal", "-shm"]) {
  if (fs.existsSync(testDbPath + suffix)) fs.unlinkSync(testDbPath + suffix);
}
fs.rmSync(backupDir, { recursive: true, force: true });

const userId = "phase2-user";
const otherUserId = "phase2-other";
const categoryId = "phase2-cat";

let db: typeof import("../../src/lib/db/index").db;
let schema: typeof import("../../src/lib/db/schema");
let eq: typeof import("drizzle-orm").eq;

before(async () => {
  const dbModule = await import("../../src/lib/db/index");
  dbModule.ensureDatabaseTables();
  db = dbModule.db;
  schema = await import("../../src/lib/db/schema");
  ({ eq } = await import("drizzle-orm"));

  process.env.TEST_USER_ID = userId;
  const now = new Date();
  for (const id of [userId, otherUserId]) {
    db.insert(schema.user)
      .values({ id, name: id, email: `${id}@kosten.local`, createdAt: now, updatedAt: now })
      .run();
  }
  db.insert(schema.categories)
    .values({ id: categoryId, userId, name: "Lebensmittel", type: "expense", createdAt: now })
    .run();
  const account = (id: string, owner: string, balanceCents: number) => ({
    id,
    userId: owner,
    accountExternalId: `manual-${id}`,
    accountName: id,
    accountType: "checking" as const,
    currency: "EUR",
    balanceCents,
    autoSync: false,
    createdAt: now,
    updatedAt: now,
  });
  db.insert(schema.bankAccounts)
    .values([
      account("acc-a", userId, 100000),
      account("acc-b", userId, 50000),
      account("acc-foreign", otherUserId, 0),
    ])
    .run();
});

function balanceOf(accountId: string): number | null {
  return db.select().from(schema.bankAccounts).where(eq(schema.bankAccounts.id, accountId)).get()!
    .balanceCents;
}

function baseInput() {
  return {
    categoryId,
    type: "expense" as const,
    amountCents: 2000,
    date: "2026-11-20",
    description: "Einkauf",
    paymentMethod: "card" as const,
  };
}

describe("Paket A: Eingaben in Server Actions", () => {
  it("lehnt ein Datum ab, das es nicht gibt", async () => {
    const { createTransactionAction } = await import("../../src/actions/transaction-actions");
    const res = await createTransactionAction({ ...baseInput(), date: "2026-02-31" });
    assert.equal(res.success, false);
  });

  it("lehnt Beträge über der Obergrenze und Kommazahlen ab", async () => {
    const { createTransactionAction } = await import("../../src/actions/transaction-actions");
    const { MAX_ABS_CENTS } = await import("../../src/lib/validation");
    const tooLarge = await createTransactionAction({ ...baseInput(), amountCents: MAX_ABS_CENTS + 1 });
    assert.equal(tooLarge.success, false);
    const fraction = await createTransactionAction({ ...baseInput(), amountCents: 12.5 });
    assert.equal(fraction.success, false);
  });

  it("nimmt nur Belegpfade im Muster <eigene userId>/<Name>.webp an", async () => {
    const { createTransactionAction } = await import("../../src/actions/transaction-actions");
    for (const receiptPath of [
      `${otherUserId}/1700000000000_abcdef123456.webp`,
      `${userId}/../${otherUserId}/x.webp`,
      `${userId}/beleg.png`,
      `${userId}/sub/beleg.webp`,
    ]) {
      const res = await createTransactionAction({ ...baseInput(), receiptPath });
      assert.equal(res.success, false, receiptPath);
      assert.equal((res as { error: string }).error, "Ungültiger Beleg.");
    }
    const ok = await createTransactionAction({
      ...baseInput(),
      receiptPath: `${userId}/1700000000000_abcdef123456.webp`,
    });
    assert.equal(ok.success, true);
  });

  it("prüft Daten und Beträge auch bei Fixkosten, Budgets und Vorlagen", async () => {
    const { saveRecurringExpenseAction } = await import("../../src/actions/recurring-actions");
    const { saveBudgetAction } = await import("../../src/actions/budget-actions");
    const { saveVariablePresetAction } = await import("../../src/actions/category-actions");

    const recurring = await saveRecurringExpenseAction({
      name: "Miete",
      categoryId,
      type: "expense",
      amountCents: 90000,
      paymentMethod: "direct_debit",
      interval: "monthly",
      dayOfMonth: 1,
      startDate: "2026-02-30",
      nextDueDate: "2026-03-01",
      autoBook: true,
      active: true,
    });
    assert.equal(recurring.success, false);

    const budget = await saveBudgetAction({ categoryId: null, amountCents: 1e12 });
    assert.equal(budget.success, false);

    const preset = await saveVariablePresetAction({
      name: "Kaffee",
      categoryId,
      type: "expense",
      defaultAmountCents: 1e12,
      paymentMethod: "card",
    });
    assert.equal(preset.success, false);
  });
});

describe("Paket A: Kontowechsel beim Bearbeiten", () => {
  it("nimmt den Saldo beim alten Konto zurück und bucht ihn beim neuen", async () => {
    const { createTransactionAction, updateTransactionAction } = await import(
      "../../src/actions/transaction-actions"
    );
    const startA = balanceOf("acc-a")!;
    const startB = balanceOf("acc-b")!;

    const created = await createTransactionAction({ ...baseInput(), bankAccountId: "acc-a" });
    assert.equal(created.success, true);
    const id = (created as { id: string }).id;
    assert.equal(balanceOf("acc-a"), startA - 2000);

    // Kontowechsel und neuer Betrag gleichzeitig
    const moved = await updateTransactionAction({ ...baseInput(), id, amountCents: 3000, bankAccountId: "acc-b" });
    assert.equal(moved.success, true);
    assert.equal(balanceOf("acc-a"), startA);
    assert.equal(balanceOf("acc-b"), startB - 3000);
    const row = db.select().from(schema.transactions).where(eq(schema.transactions.id, id)).get()!;
    assert.equal(row.bankAccountId, "acc-b");

    // Ohne Angabe bleibt das Konto
    const kept = await updateTransactionAction({ ...baseInput(), id, amountCents: 3000 });
    assert.equal(kept.success, true);
    assert.equal(
      db.select().from(schema.transactions).where(eq(schema.transactions.id, id)).get()!.bankAccountId,
      "acc-b"
    );

    // Konto entfernen: Saldo beim alten Konto zurücknehmen
    const detached = await updateTransactionAction({ ...baseInput(), id, amountCents: 3000, bankAccountId: null });
    assert.equal(detached.success, true);
    assert.equal(balanceOf("acc-b"), startB);
  });

  it("lehnt fremde Konten ab", async () => {
    const { createTransactionAction, updateTransactionAction } = await import(
      "../../src/actions/transaction-actions"
    );
    const created = await createTransactionAction({ ...baseInput(), bankAccountId: "acc-a" });
    const id = (created as { id: string }).id;
    const before = balanceOf("acc-a");
    const res = await updateTransactionAction({ ...baseInput(), id, bankAccountId: "acc-foreign" });
    assert.equal(res.success, false);
    assert.equal(balanceOf("acc-a"), before);
    assert.equal(balanceOf("acc-foreign"), 0);
  });

  it("lässt Buchungen aus dem Bank-Abruf an ihrem Konto", async () => {
    const { updateTransactionAction } = await import("../../src/actions/transaction-actions");
    const now = new Date();
    db.insert(schema.transactions)
      .values({
        id: "tx-bank-synced",
        userId,
        categoryId,
        type: "expense",
        costType: "variable",
        amountCents: 1500,
        date: "2026-11-18",
        description: "Bank-Umsatz",
        paymentMethod: "card",
        bankAccountId: "acc-a",
        bankTransactionId: "ext-1",
        createdAt: now,
        updatedAt: now,
      })
      .run();
    const res = await updateTransactionAction({
      ...baseInput(),
      id: "tx-bank-synced",
      amountCents: 1500,
      bankAccountId: "acc-b",
    });
    assert.equal(res.success, false);
    const row = db.select().from(schema.transactions).where(eq(schema.transactions.id, "tx-bank-synced")).get()!;
    assert.equal(row.bankAccountId, "acc-a");
  });
});

describe("Paket B: Import begrenzen", () => {
  it("normalizeImportDate liest übliche Formate und verwirft ungültige Daten", async () => {
    const { normalizeImportDate } = await import("../../src/lib/csv-import");
    assert.equal(normalizeImportDate("2026-11-05"), "2026-11-05");
    assert.equal(normalizeImportDate("2026/11/05"), "2026-11-05");
    assert.equal(normalizeImportDate("5.11.2026"), "2026-11-05");
    assert.equal(normalizeImportDate("05.11.26"), "2026-11-05");
    assert.equal(normalizeImportDate("05/11/2026"), "2026-11-05");
    assert.equal(normalizeImportDate("31.02.2026"), null);
    assert.equal(normalizeImportDate("2026-13-01"), null);
    assert.equal(normalizeImportDate("gestern"), null);
    assert.equal(normalizeImportDate(""), null);
  });

  it("überspringt Zeilen mit ungültigem Datum und zählt sie", async () => {
    const { importCsvTransactionsAction } = await import("../../src/actions/csv-actions");
    const csv = `Datum;Beschreibung;Betrag
2026/10/01;Import gültig;-10,00
31.02.2026;Import ungültig 1;-11,00
irgendwann;Import ungültig 2;-12,00`;
    const res = await importCsvTransactionsAction(csv);
    assert.equal(res.success, true);
    if (!res.success) return;
    assert.equal(res.importedCount, 1);
    assert.equal(res.skippedInvalidDates, 2);
    const stored = db
      .select()
      .from(schema.transactions)
      .where(eq(schema.transactions.description, "Import gültig"))
      .get();
    assert.equal(stored?.date, "2026-10-01");
  });

  it("erkennt Duplikate beim erneuten Import ohne Abfrage je Zeile", async () => {
    const { importCsvTransactionsAction } = await import("../../src/actions/csv-actions");
    const csv = `Datum;Beschreibung;Betrag
01.09.2026;Bäcker;-3,50
01.09.2026;Bäcker;-3,50
02.09.2026;Kiosk;-2,00`;
    const first = await importCsvTransactionsAction(csv, "acc-b");
    assert.deepEqual(first.success && [first.importedCount, first.skippedDuplicates], [3, 0]);
    const again = await importCsvTransactionsAction(csv, "acc-b");
    assert.deepEqual(again.success && [again.importedCount, again.skippedDuplicates], [0, 3]);
  });

  it("lehnt zu große Dateien und zu viele Zeilen ab", async () => {
    const { importCsvTransactionsAction } = await import("../../src/actions/csv-actions");
    const { MAX_IMPORT_FILE_BYTES, MAX_IMPORT_ROWS } = await import("../../src/lib/csv-import");

    const big = "Datum;Beschreibung;Betrag\n" + "x".repeat(MAX_IMPORT_FILE_BYTES);
    const tooBig = await importCsvTransactionsAction(big);
    assert.equal(tooBig.success, false);
    assert.match((tooBig as { error: string }).error, /zu groß/);

    const rows = Array.from({ length: MAX_IMPORT_ROWS + 1 }, (_, i) => `01.01.2026;Zeile ${i};-1,00`);
    const tooMany = await importCsvTransactionsAction(["Datum;Beschreibung;Betrag", ...rows].join("\n"));
    assert.equal(tooMany.success, false);
    assert.match((tooMany as { error: string }).error, /mehr als 10\.000 Zeilen/);
  });

  it("begrenzt Name und Zahl neu angelegter Kategorien", async () => {
    const { importCsvTransactionsAction } = await import("../../src/actions/csv-actions");
    const { MAX_IMPORT_CATEGORY_NAME, MAX_NEW_CATEGORIES_PER_IMPORT } = await import("../../src/lib/csv-import");
    const countCategories = () =>
      db.select().from(schema.categories).where(eq(schema.categories.userId, userId)).all().length;
    const before = countCategories();

    const longName = "K".repeat(200);
    const rows = [`03.03.2026;Lang;-1,00;${longName}`];
    for (let i = 0; i < MAX_NEW_CATEGORIES_PER_IMPORT + 10; i++) {
      rows.push(`03.03.2026;Neu ${i};-1,00;Importkategorie ${i}`);
    }
    const res = await importCsvTransactionsAction(["Datum;Beschreibung;Betrag;Kategorie", ...rows].join("\n"));
    assert.equal(res.success, true);

    assert.equal(countCategories() - before, MAX_NEW_CATEGORIES_PER_IMPORT);
    const names = db
      .select({ name: schema.categories.name })
      .from(schema.categories)
      .where(eq(schema.categories.userId, userId))
      .all()
      .map((c) => c.name);
    assert.ok(names.every((n) => n.length <= MAX_IMPORT_CATEGORY_NAME));
    assert.ok(names.includes("K".repeat(MAX_IMPORT_CATEGORY_NAME)));
  });
});

describe("Paket B: CAMT-Entitäten", () => {
  it("verwirft ungültige numerische Entitäten statt abzustürzen", async () => {
    const { parseCamtStatement } = await import("../../src/lib/camt-parser");
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.08"><BkToCstmrStmt><Stmt>
<Acct><Id><IBAN>DE89370400440532013000</IBAN></Id></Acct>
<Ntry><Amt Ccy="EUR">5.00</Amt><CdtDbtInd>DBIT</CdtDbtInd><Sts><Cd>BOOK</Cd></Sts>
<BookgDt><Dt>2026-11-20</Dt></BookgDt>
<NtryDtls><TxDtls><RltdPties><Cdtr><Nm>Laden&#99999999;&#xD800;&#x41;&#66;</Nm></Cdtr></RltdPties>
<RmtInf><Ustrd>Kauf &amp;#67;</Ustrd></RmtInf></TxDtls></NtryDtls></Ntry>
</Stmt></BkToCstmrStmt></Document>`;
    const st = parseCamtStatement(xml);
    assert.equal(st.transactions.length, 1);
    const text = JSON.stringify(st.transactions[0]);
    assert.match(text, /LadenAB/);
    // &amp;#67; bleibt Text und wird nicht ein zweites Mal entschlüsselt
    assert.match(text, /Kauf &#67;/);
  });
});

describe("Paket B: Geräte-Limit für Push", () => {
  it("behält höchstens 10 Geräte und ersetzt das älteste", async () => {
    const { storePushSubscription, MAX_PUSH_DEVICES } = await import("../../src/lib/push/subscriptions");
    const base = new Date("2026-11-01T00:00:00Z").getTime();
    for (let i = 0; i <= MAX_PUSH_DEVICES; i++) {
      storePushSubscription(
        userId,
        { endpoint: `https://push.example/device-${i}`, p256dh: "p".repeat(87), auth: "a".repeat(22) },
        null,
        new Date(base + i * 60_000)
      );
    }
    const endpoints = db
      .select({ endpoint: schema.pushSubscriptions.endpoint })
      .from(schema.pushSubscriptions)
      .where(eq(schema.pushSubscriptions.userId, userId))
      .all()
      .map((r) => r.endpoint);
    assert.equal(endpoints.length, MAX_PUSH_DEVICES);
    assert.equal(endpoints.includes("https://push.example/device-0"), false, "ältestes Gerät ersetzt");
    assert.equal(endpoints.includes(`https://push.example/device-${MAX_PUSH_DEVICES}`), true);

    // Erneutes Anmelden eines vorhandenen Geräts verdrängt niemanden
    storePushSubscription(
      userId,
      { endpoint: "https://push.example/device-1", p256dh: "q".repeat(87), auth: "b".repeat(22) },
      null
    );
    const count = db
      .select()
      .from(schema.pushSubscriptions)
      .where(eq(schema.pushSubscriptions.userId, userId))
      .all().length;
    assert.equal(count, MAX_PUSH_DEVICES);
  });
});

describe("Paket C: Profilbild beim Löschen eines Benutzers", () => {
  it("findet nur hochgeladene Profilbilder im Avatar-Ordner", async () => {
    const { avatarFilePath } = await import("../../src/lib/avatar-files");
    const uploadsRoot = path.resolve(process.env.UPLOADS_DIR || "./data/uploads");
    assert.equal(
      avatarFilePath("/api/profile/avatar/u1_123.webp"),
      path.join(uploadsRoot, "avatars", "u1_123.webp")
    );
    assert.equal(
      avatarFilePath("/api/profile/avatar/../../etc/passwd"),
      path.join(uploadsRoot, "avatars", "passwd")
    );
    assert.equal(avatarFilePath("https://example.org/bild.png"), null);
    assert.equal(avatarFilePath(null), null);
  });
});

describe("Paket D: Sammel-Löschen", () => {
  it("löscht in einer Transaktion, korrigiert Salden je Konto und überspringt Bankbuchungen", async () => {
    const { createTransactionAction, batchDeleteTransactionsAction } = await import(
      "../../src/actions/transaction-actions"
    );
    const startA = balanceOf("acc-a")!;
    const startB = balanceOf("acc-b")!;
    const ids: string[] = [];
    for (const [account, type, cents] of [
      ["acc-a", "expense", 1000],
      ["acc-a", "income", 400],
      ["acc-b", "expense", 700],
      [null, "expense", 100],
    ] as const) {
      const res = await createTransactionAction({
        ...baseInput(),
        type,
        amountCents: cents,
        bankAccountId: account,
      });
      ids.push((res as { id: string }).id);
    }
    assert.equal(balanceOf("acc-a"), startA - 600);
    assert.equal(balanceOf("acc-b"), startB - 700);

    const res = await batchDeleteTransactionsAction([...ids, "tx-bank-synced", "gibt-es-nicht"]);
    assert.equal(res.success, true);
    assert.equal((res as { count: number }).count, 4);
    assert.equal((res as { skippedBankCount: number }).skippedBankCount, 1);
    assert.equal(balanceOf("acc-a"), startA);
    assert.equal(balanceOf("acc-b"), startB);
    assert.ok(db.select().from(schema.transactions).where(eq(schema.transactions.id, "tx-bank-synced")).get());
  });
});

describe("Paket D: Sicherung per Stream", () => {
  const rawKey = "phase-2-test-schluessel-mit-mindestens-32-zeichen";
  const derivedKey = () =>
    Buffer.from(crypto.hkdfSync("sha256", rawKey, "cashflow-backup", "backup-v1", 32));

  it("schreibt unverschlüsselt und liest die Sicherung zurück", async () => {
    delete process.env.BACKUP_ENCRYPTION_KEY;
    const { runAutoBackup, readAutoBackupAsSqlite } = await import("../../src/lib/backup-scheduler");
    const name = await runAutoBackup({ force: true, now: new Date("2026-12-01T10:00:00Z") });
    assert.ok(name && !name.endsWith(".enc"));
    const sqliteBytes = readAutoBackupAsSqlite(name!, backupDir);
    assert.equal(sqliteBytes.subarray(0, 15).toString(), "SQLite format 3");
    assert.deepEqual(
      fs.readdirSync(backupDir).filter((f) => f.endsWith(".partial") || f.endsWith(".body")),
      []
    );
  });

  it("schreibt verschlüsselt im bisherigen Format und liest die Sicherung zurück", async () => {
    process.env.BACKUP_ENCRYPTION_KEY = rawKey;
    try {
      const { runAutoBackup, readAutoBackupAsSqlite, decryptBackup } = await import(
        "../../src/lib/backup-scheduler"
      );
      const name = await runAutoBackup({ force: true, now: new Date("2026-12-02T10:00:00Z") });
      assert.ok(name?.endsWith(".enc"));
      const sqliteBytes = readAutoBackupAsSqlite(name!, backupDir);
      assert.equal(sqliteBytes.subarray(0, 15).toString(), "SQLite format 3");
      // Format MAGIC | IV | Tag | Chiffretext, mit der bisherigen Funktion lesbar
      const raw = fs.readFileSync(path.join(backupDir, name!));
      const gz = decryptBackup(raw, derivedKey());
      assert.equal(zlib.gunzipSync(gz).subarray(0, 15).toString(), "SQLite format 3");
    } finally {
      delete process.env.BACKUP_ENCRYPTION_KEY;
    }
  });

  it("liest Sicherungen im alten Verfahren (gzipSync, encryptBackup) weiter", async () => {
    process.env.BACKUP_ENCRYPTION_KEY = rawKey;
    try {
      const { encryptBackup, readAutoBackupAsSqlite } = await import("../../src/lib/backup-scheduler");
      const content = Buffer.from("SQLite format 3\u0000alte Sicherung");
      const name = "cashflow-20250101-000000.sqlite.gz.enc";
      fs.writeFileSync(path.join(backupDir, name), encryptBackup(zlib.gzipSync(content, { level: 9 }), derivedKey()));
      assert.deepEqual(readAutoBackupAsSqlite(name, backupDir), content);

      const plainName = "cashflow-20250102-000000.sqlite.gz";
      fs.writeFileSync(path.join(backupDir, plainName), zlib.gzipSync(content, { level: 9 }));
      assert.deepEqual(readAutoBackupAsSqlite(plainName, backupDir), content);
    } finally {
      delete process.env.BACKUP_ENCRYPTION_KEY;
    }
  });
});

describe("Paket D: requireUser prüft Standardkategorien nur einmal", () => {
  it("fragt die Datenbank nach der ersten Prüfung nicht erneut", async () => {
    const { requireUser, forgetDefaultsCheck } = await import("../../src/lib/session");
    const freshUser = "phase2-fresh";
    const now = new Date();
    db.insert(schema.user)
      .values({ id: freshUser, name: freshUser, email: `${freshUser}@kosten.local`, createdAt: now, updatedAt: now })
      .run();
    const count = () =>
      db.select().from(schema.categories).where(eq(schema.categories.userId, freshUser)).all().length;

    process.env.TEST_USER_ID = freshUser;
    try {
      await requireUser();
      assert.ok(count() > 0, "Standardkategorien beim ersten Aufruf angelegt");

      db.delete(schema.categories).where(eq(schema.categories.userId, freshUser)).run();
      await requireUser();
      assert.equal(count(), 0, "zweiter Aufruf prüft nicht erneut");

      forgetDefaultsCheck(freshUser);
      await requireUser();
      assert.ok(count() > 0, "nach dem Vergessen wird wieder geprüft");
    } finally {
      process.env.TEST_USER_ID = userId;
    }
  });
});

describe("Paket E: Service Worker und HSTS", () => {
  it("cacht nur statische Dateien, keine Seiten, RSC-Daten oder API-Antworten", async () => {
    const { swCachePolicy } = await import("../../src/lib/sw-cache-policy");
    const policy = (pathname: string, sameOrigin = true) => swCachePolicy({ sameOrigin, pathname });
    assert.equal(policy("/_next/static/chunks/app-123.js"), "static");
    assert.equal(policy("/_next/static/media/inter.woff2"), "static");
    assert.equal(policy("/fonts/inter.woff2"), "font");
    assert.equal(policy("/icon-192.png"), "image");
    assert.equal(policy("/api/branding/icon"), "branding");
    for (const pathname of ["/", "/transactions", "/banking", "/admin", "/~offline"]) {
      assert.equal(policy(pathname), "network-only", pathname);
    }
    for (const pathname of ["/api/receipts/u/x.webp", "/api/profile/avatar/a.webp", "/api/backup", "/_next/image"]) {
      assert.equal(policy(pathname), "network-only", pathname);
    }
    assert.equal(policy("/_next/static/chunks/app.js", false), "network-only");
  });

  it("sw.ts nutzt nicht mehr den Standard-Cache mit Seiten und RSC-Daten", () => {
    const source = fs.readFileSync(path.resolve("src/app/sw.ts"), "utf8");
    assert.equal(source.includes("defaultCache"), false);
    assert.match(source, /LEGACY_PERSONAL_CACHE_NAMES/);
  });

  it("setzt HSTS auch für /api/* über HTTPS", async () => {
    const { NextRequest } = await import("next/server");
    const { proxy, config } = await import("../../src/proxy");
    const https = proxy(
      new NextRequest("http://cashflow.local/api/health", { headers: { "x-forwarded-proto": "https" } })
    );
    assert.equal(https.headers.get("Strict-Transport-Security"), "max-age=31536000");
    assert.equal(https.headers.get("Content-Security-Policy"), null);

    const http = proxy(new NextRequest("http://cashflow.local/api/health"));
    assert.equal(http.headers.get("Strict-Transport-Security"), null);

    const { unstable_doesMiddlewareMatch } = await import("next/experimental/testing/server");
    assert.equal(unstable_doesMiddlewareMatch({ config, url: "/api/health" }), true);
  });
});
