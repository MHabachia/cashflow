import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/**
 * Tests zum Behebungsplan Phase 1 (kritische und hohe Befunde): Origin-Prüfung
 * der API, GCM-Tag-Länge, CSV-Export, Archivieren verwendeter Kategorien,
 * Kontosperre und Rate-Limit.
 */

const testDbPath = path.resolve("./data/test-kritische-befunde.db");
process.env.DATABASE_PATH = testDbPath;
process.env.AUTH_SECRET = process.env.AUTH_SECRET || "test_secret_for_kritische_befunde_32_chars_x";
// Vor dem ersten Import, der die Datenbank öffnet (auth, backup-scheduler)
for (const suffix of ["", "-wal", "-shm"]) {
  if (fs.existsSync(testDbPath + suffix)) fs.unlinkSync(testDbPath + suffix);
}

describe("Origin-Prüfung für API-Routen", () => {
  const allowed = ["https://cashflow.example.org", "http://kosten.lan:3000"];
  const headers = (h: Record<string, string>) => new Headers(h);

  it("lässt eigene Ursprünge zu", async () => {
    const { isApiOriginAllowed } = await import("../../src/lib/trusted-origins");
    assert.equal(isApiOriginAllowed(headers({ origin: "https://cashflow.example.org" }), allowed), true);
    assert.equal(isApiOriginAllowed(headers({ origin: "http://KOSTEN.lan:3000" }), allowed), true);
  });

  it("weist Subdomain, anderen Port und null ab", async () => {
    const { isApiOriginAllowed } = await import("../../src/lib/trusted-origins");
    assert.equal(isApiOriginAllowed(headers({ origin: "https://evil.example.org" }), allowed), false);
    assert.equal(isApiOriginAllowed(headers({ origin: "http://kosten.lan:8080" }), allowed), false);
    assert.equal(isApiOriginAllowed(headers({ origin: "null" }), allowed), false);
    assert.equal(isApiOriginAllowed(headers({ origin: "https://cashflow.example.org.evil.io" }), allowed), false);
  });

  it("nutzt Referer, wenn Origin fehlt", async () => {
    const { isApiOriginAllowed } = await import("../../src/lib/trusted-origins");
    assert.equal(isApiOriginAllowed(headers({ referer: "https://cashflow.example.org/settings" }), allowed), true);
    assert.equal(isApiOriginAllowed(headers({ referer: "https://evil.example.org/x" }), allowed), false);
  });

  it("lässt Anfragen ohne Browser-Header zu, aber keine Browser-Anfrage ohne Herkunft", async () => {
    const { isApiOriginAllowed } = await import("../../src/lib/trusted-origins");
    assert.equal(isApiOriginAllowed(headers({}), allowed), true, "curl/Skript: kein CSRF möglich");
    assert.equal(isApiOriginAllowed(headers({ "sec-fetch-site": "same-site" }), allowed), false);
  });

  it("verifyApiOrigin antwortet mit 403 bei fremdem Ursprung", async () => {
    const saved = { APP_URL: process.env.APP_URL, TRUSTED_HOSTS: process.env.TRUSTED_HOSTS };
    process.env.APP_URL = "https://cashflow.example.org";
    delete process.env.TRUSTED_HOSTS;
    try {
      const { verifyApiOrigin } = await import("../../src/lib/trusted-origins");
      const foreign = new Request("https://cashflow.example.org/api/backup", {
        method: "POST",
        headers: { origin: "https://evil.example.org" },
      });
      assert.equal(verifyApiOrigin(foreign)?.status, 403);
      const own = new Request("https://cashflow.example.org/api/backup", {
        method: "POST",
        headers: { origin: "https://cashflow.example.org" },
      });
      assert.equal(verifyApiOrigin(own), null);
      // LAN ohne APP_URL-Eintrag: Origin passt zum angefragten Host
      const lan = new Request("http://192.168.1.5:3000/api/receipts/upload", {
        method: "POST",
        headers: { host: "192.168.1.5:3000", origin: "http://192.168.1.5:3000" },
      });
      assert.equal(verifyApiOrigin(lan), null);
      const otherPort = new Request("http://192.168.1.5:3000/api/receipts/upload", {
        method: "POST",
        headers: { host: "192.168.1.5:3000", origin: "http://192.168.1.5:8080" },
      });
      assert.equal(verifyApiOrigin(otherPort)?.status, 403);
    } finally {
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });

  it("createAbsoluteUrl bleibt bei protokoll-relativen Pfaden auf dem eigenen Host", async () => {
    const saved = process.env.APP_URL;
    process.env.APP_URL = "https://cashflow.example.org";
    try {
      const { createAbsoluteUrl } = await import("../../src/lib/url");
      assert.equal(createAbsoluteUrl("//evil.example/x").origin, "https://cashflow.example.org");
      assert.equal(createAbsoluteUrl("/\\evil.example/x").origin, "https://cashflow.example.org");
      assert.equal(createAbsoluteUrl("/banking?ok=1").href, "https://cashflow.example.org/banking?ok=1");
    } finally {
      if (saved === undefined) delete process.env.APP_URL;
      else process.env.APP_URL = saved;
    }
  });
});

describe("AES-GCM: nur vollständige Auth-Tags", () => {
  it("weist Bank-Tokens mit gekürztem Tag ab", async () => {
    const { encryptBankToken, decryptBankToken } = await import("../../src/lib/crypto/vault");
    const token = encryptBankToken("geheimes-token", "user-gcm");
    assert.equal(decryptBankToken(token, "user-gcm"), "geheimes-token");

    const [prefix, iv, tag, ct] = token.split(":");
    // Ohne feste Tag-Länge würde Node einen 4-Byte-Präfix des Tags akzeptieren
    const truncated = [prefix, iv, tag.slice(0, 8), ct].join(":");
    assert.throws(() => decryptBankToken(truncated, "user-gcm"));
    const shortIv = [prefix, iv.slice(0, 16), tag, ct].join(":");
    assert.throws(() => decryptBankToken(shortIv, "user-gcm"));
  });

  it("weist abgeschnittene verschlüsselte Sicherungen ab", async () => {
    const { encryptBackup, decryptBackup } = await import("../../src/lib/backup-scheduler");
    const key = crypto.randomBytes(32);
    const data = Buffer.from("SQLite format 3\0 Inhalt");
    const enc = encryptBackup(data, key);
    assert.deepEqual(decryptBackup(enc, key), data);
    // Nur Magic + IV + 4 Byte Tag, ohne Rest
    const magicLength = enc.length - data.length - 12 - 16;
    assert.throws(() => decryptBackup(enc.subarray(0, magicLength + 12 + 4), key));
  });
});

describe("Kontosperre und Rate-Limit im Speicher", () => {
  it("verdrängt aktiv gesperrte Konten nicht", async () => {
    const { checkAccountLoginLock, recordLoginFailure, resetLoginFailures } = await import("../../src/lib/auth");
    const victim = "opfer@example.local";
    for (let i = 0; i < 10; i++) recordLoginFailure(victim);
    assert.equal(checkAccountLoginLock(victim).locked, true);

    // Angreifer füllt die Tabelle mit Fehlversuchen auf viele andere Adressen
    for (let i = 0; i < 6000; i++) recordLoginFailure(`flut-${i}@example.local`);
    assert.equal(checkAccountLoginLock(victim).locked, true, "Sperre bleibt bestehen");

    resetLoginFailures(victim);
    for (let i = 0; i < 6000; i++) resetLoginFailures(`flut-${i}@example.local`);
  });

  it("begrenzt die Zahl der Schlüssel im Rate-Limiter", async () => {
    const { hitRateLimit } = await import("../../src/lib/simple-rate-limit");
    assert.equal(hitRateLimit("rl-first", 1, 60_000).allowed, true);
    assert.equal(hitRateLimit("rl-first", 1, 60_000).allowed, false);
    // 10.000 weitere aktive Schlüssel: Der älteste muss weichen
    for (let i = 0; i < 10_000; i++) hitRateLimit(`rl-${i}`, 1, 60_000);
    assert.equal(hitRateLimit("rl-first", 1, 60_000).allowed, true, "ältester Eintrag wurde entfernt");
  });
});

describe("CSV-Export und Kategorien mit Datenbank", async () => {
  const userId = "csv-user";
  let csv: typeof import("../../src/lib/csv-export");

  before(async () => {
    const m = await import("../../src/lib/db/index");
    m.ensureDatabaseTables();
    const s = await import("../../src/lib/db/schema");
    csv = await import("../../src/lib/csv-export");
    process.env.TEST_USER_ID = userId;

    const now = new Date("2026-11-28T10:00:00Z");
    m.db.insert(s.user).values({ id: userId, name: userId, email: `${userId}@kosten.local`, createdAt: now, updatedAt: now }).run();
    m.db.insert(s.categories).values([
      { id: "c-food", userId, name: "Lebensmittel", type: "expense", createdAt: now },
      { id: "c-drug", userId, name: "Drogerie", type: "expense", createdAt: now },
      { id: "c-cloth", userId, name: "Kleidung", type: "expense", createdAt: now },
      { id: "c-inc", userId, name: "Gehalt", type: "income", createdAt: now },
      { id: "c-rec", userId, name: "Streaming", type: "expense", createdAt: now },
      { id: "c-split-only", userId, name: "Haushalt", type: "expense", createdAt: now },
      { id: "c-unused", userId, name: "Unbenutzt", type: "expense", createdAt: now },
    ]).run();

    const tx = (id: string, extra: Record<string, unknown>) => ({
      id, userId, categoryId: "c-food", type: "expense" as const, costType: "variable" as const,
      amountCents: 100, date: "2026-05-10", description: id, createdAt: now, updatedAt: now, ...extra,
    });
    m.db.insert(s.transactions).values([
      tx("einkauf", { amountCents: 5000, isSplit: true, description: "Supermarkt" }),
      tx("retoure", { categoryId: "c-cloth", type: "income", amountCents: 2000, description: "Retoure" }),
      tx("hose", { categoryId: "c-cloth", amountCents: 6000, description: "Hose" }),
      tx("gehalt", { categoryId: "c-inc", type: "income", amountCents: 300000, description: "Gehalt" }),
      tx("umbuchung", { costType: "transfer", amountCents: 10000, description: "Tagesgeld" }),
      tx("vorjahr", { date: "2025-12-31", amountCents: 700 }),
    ]).run();
    m.db.insert(s.transactionSplits).values([
      { id: "sp1", transactionId: "einkauf", categoryId: "c-food", amountCents: 3000, createdAt: now },
      { id: "sp2", transactionId: "einkauf", categoryId: "c-drug", amountCents: 1500, createdAt: now },
      { id: "sp3", transactionId: "einkauf", categoryId: "c-split-only", amountCents: 500, createdAt: now },
    ]).run();
    m.db.insert(s.recurringExpenses).values({
      id: "rec-1", userId, categoryId: "c-rec", name: "Streaming", amountCents: 999,
      startDate: "2026-01-01", nextDueDate: "2026-12-01", createdAt: now,
    }).run();
  });

  it("prüft das Jahr aus der URL", () => {
    assert.equal(csv.parseExportYear(null), undefined);
    assert.equal(csv.parseExportYear(""), undefined);
    assert.equal(csv.parseExportYear("2026"), 2026);
    assert.equal(csv.parseExportYear("2026\"; x=1"), null);
    assert.equal(csv.parseExportYear("0999"), null);
    assert.equal(csv.parseExportYear("26"), null);
  });

  it("löst aufgeteilte Buchungen im Detail-Export auf und kennzeichnet Umbuchungen", () => {
    const lines = csv.buildTransactionsCsv(userId, { year: 2026 }).replace(/^﻿/, "").split("\r\n");
    assert.equal(lines[0], "Datum;Betrag_EUR;Typ;Kostenart;Kategorie;Beschreibung;Zahlungsart");
    const supermarkt = lines.filter((l) => l.includes("Supermarkt"));
    assert.deepEqual(
      supermarkt.map((l) => l.split(";").slice(1, 5).join(";")).sort(),
      ["15,00;Ausgabe;Variabel;Drogerie", "30,00;Ausgabe;Variabel;Lebensmittel", "5,00;Ausgabe;Variabel;Haushalt"].sort()
    );
    assert.ok(lines.some((l) => l.includes("Tagesgeld") && l.split(";")[3] === "Umbuchung"));
    assert.equal(lines.some((l) => l.startsWith("2025-")), false, "nur das gewählte Jahr");

    const drogerie = csv.buildTransactionsCsv(userId, { categoryId: "c-drug" }).split("\r\n");
    assert.equal(drogerie.length, 2, "Kategorie-Filter greift auf Teilposten");
    assert.ok(drogerie[1].startsWith("2026-05-10;15,00;"));
  });

  it("Kategorie-Auswertung enthält Teilposten und Erstattungen, aber keine Umbuchungen", () => {
    const rows = csv.buildCategoryTotalsCsv(userId, 2026).replace(/^﻿/, "").split("\r\n").slice(1);
    const byName = Object.fromEntries(rows.map((r) => {
      const [type, name, sum, count] = r.split(";");
      return [`${type}:${name}`, `${sum}/${count}`];
    }));
    assert.deepEqual(byName, {
      "Ausgabe:Lebensmittel": "30,00/1",
      "Ausgabe:Drogerie": "15,00/1",
      "Ausgabe:Haushalt": "5,00/1",
      "Ausgabe:Kleidung": "40,00/2", // 60 € Hose − 20 € Retoure
      "Einnahme:Gehalt": "3000,00/1",
    });
  });

  it("archiviert Kategorien mit Fixkosten oder Teilposten statt sie zu löschen", async () => {
    const { deleteOrArchiveCategoryAction } = await import("../../src/actions/category-actions");
    const m = await import("../../src/lib/db/index");
    const s = await import("../../src/lib/db/schema");
    const { eq } = await import("drizzle-orm");
    const find = (id: string) => m.db.select().from(s.categories).where(eq(s.categories.id, id)).get();

    const rec = await deleteOrArchiveCategoryAction("c-rec");
    assert.equal(rec.success, true);
    assert.equal(rec.archived, true);
    assert.equal(find("c-rec")?.isArchived, true);

    const split = await deleteOrArchiveCategoryAction("c-split-only");
    assert.equal(split.success, true);
    assert.equal(split.archived, true);
    assert.equal(find("c-split-only")?.isArchived, true);

    const unused = await deleteOrArchiveCategoryAction("c-unused");
    assert.equal(unused.success, true);
    assert.equal(unused.archived, false);
    assert.equal(find("c-unused"), undefined);
  });
});
