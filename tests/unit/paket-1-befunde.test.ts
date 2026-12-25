import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

/**
 * Tests zu Fehlern, die Daten oder den Betrieb treffen:
 * Einspielen großer Sicherungen und Laufzeit des CAMT-Parsers.
 * Den Upload selbst prüfen die E2E-Tests, weil die Größenlimits erst im
 * laufenden Next.js-Server greifen.
 */

const testDbPath = path.resolve("./data/test-paket-1-befunde.db");
process.env.DATABASE_PATH = testDbPath;
for (const suffix of ["", "-wal", "-shm"]) {
  if (fs.existsSync(testDbPath + suffix)) fs.unlinkSync(testDbPath + suffix);
}

describe("Sicherung einspielen", () => {
  it("nimmt nur /api/backup aus dem Proxy aus, damit Next.js den Upload nicht kürzt", async () => {
    const { unstable_doesMiddlewareMatch } = await import("next/experimental/testing/server");
    const { config } = await import("../../src/proxy");
    const matches = (url: string) => unstable_doesMiddlewareMatch({ config, url });

    assert.equal(matches("/api/backup"), false);
    for (const url of [
      "/",
      "/transactions",
      "/api/health",
      "/api/backup/auto/app.db",
      "/api/backups",
      "/api/receipts/upload",
    ]) {
      assert.equal(matches(url), true, url);
    }
  });

  it("setzt HSTS für /api/backup in der Route selbst, nur über HTTPS", async () => {
    const { NextRequest } = await import("next/server");
    const { POST } = await import("../../src/app/api/backup/route");
    const request = (headers: Record<string, string>) =>
      new NextRequest("http://cashflow.local/api/backup", {
        method: "POST",
        headers: { origin: "https://fremd.example", ...headers },
      });

    const https = await POST(request({ "x-forwarded-proto": "https" }));
    assert.equal(https.status, 403);
    assert.equal(https.headers.get("Strict-Transport-Security"), "max-age=31536000");

    const http = await POST(request({}));
    assert.equal(http.status, 403);
    assert.equal(http.headers.get("Strict-Transport-Security"), null);
  });
});

describe("CAMT-Parser", () => {
  const HEAD = `<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.08"><BkToCstmrStmt>`;
  const entry = (amount: string, remittance: string) =>
    `<Ntry>${amount}<CdtDbtInd>DBIT</CdtDbtInd><BookgDt><Dt>2026-11-20</Dt></BookgDt>` +
    `<NtryDtls><TxDtls><RmtInf><Ustrd>${remittance}</Ustrd></RmtInf></TxDtls></NtryDtls></Ntry>`;

  // Nicht geschlossene Abschnitte: Eine Suche, die bei jedem Treffer bis zum
  // Dateiende läuft, bräuchte dafür viele Sekunden und blockierte den Server
  const cases: Array<[string, string, number]> = [
    ["Kommentare", "<!--".repeat(100_000), 0],
    ["DTDs", "<!DOCTYPE".repeat(45_000), 0],
    ["Buchungen", "<Ntry>".repeat(65_000), 0],
    ["Buchungen ohne Tag-Ende", "<Ntry ".repeat(65_000), 0],
    ["Beträge", `<Ntry>${"<Amt".repeat(100_000)}></Ntry>`, 0],
    ["CDATA", entry(`<Amt Ccy="EUR">5.00</Amt>`, "<![CDATA[".repeat(45_000)), 1],
  ];
  for (const [name, payload, expected] of cases) {
    it(`bleibt bei vielen offenen Abschnitten schnell: ${name}`, async () => {
      const { isCamtXml, parseCamtStatement } = await import("../../src/lib/camt-parser");
      const xml = HEAD + payload;
      const startedAt = performance.now();
      assert.equal(isCamtXml(xml), true);
      const statement = parseCamtStatement(xml);
      const elapsedMs = performance.now() - startedAt;
      assert.equal(statement.transactions.length, expected);
      assert.ok(elapsedMs < 1000, `${Math.round(elapsedMs)} ms`);
    });
  }

  it("liest Kommentare, DTD, CDATA, Attribute und ähnlich benannte Tags weiterhin richtig", async () => {
    const { parseCamtStatement } = await import("../../src/lib/camt-parser");
    const xml =
      `<?xml version="1.0"?><!doctype Document><!-- <Ntry>alt</Ntry> -->${HEAD}` +
      `<!-- a --><Stmt><NtrySummary>9</NtrySummary>` +
      entry(`<AmtDtls><X/></AmtDtls><Amt Ccy="CHF"> 12.34 </Amt>`, "<![CDATA[A & B]]> und <![CDATA[C]]>").replace(
        "<Ntry>",
        `<Ntry id="1">`
      ) +
      entry(`<Amt>7</Amt>`, "ohne Währung") +
      `</Stmt></BkToCstmrStmt></Document>`;
    const { transactions } = parseCamtStatement(xml);
    assert.deepEqual(
      transactions.map((t) => [t.amountCents, t.description, t.date]),
      [
        [1234, "A & B und C", "2026-11-20"],
        [700, "ohne Währung", "2026-11-20"],
      ]
    );
  });
});
