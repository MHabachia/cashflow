import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  AUTH_ERROR_MESSAGES,
  BANNED_MESSAGE,
  USER_BANNED_CODE,
  authErrorMessage,
} from "../../src/lib/auth-error-messages";

/** #93: Fehler von better-auth erscheinen auf Deutsch, nie mit dem englischen Text. */

const FALLBACK = "Standardtext der Stelle.";

describe("authErrorMessage", () => {
  it("übersetzt bekannte Codes", () => {
    assert.equal(
      authErrorMessage({ code: "INVALID_EMAIL_OR_PASSWORD", status: 401 }, FALLBACK),
      "E-Mail-Adresse oder Passwort ist falsch."
    );
    assert.equal(authErrorMessage({ code: "INVALID_CODE", status: 401 }, FALLBACK), "Der Code ist ungültig.");
    assert.equal(
      authErrorMessage({ code: "ERROR_CEREMONY_ABORTED", status: 400 }, FALLBACK),
      "Der Vorgang wurde abgebrochen."
    );
  });

  it("zeigt die Sperrmeldung über den eigenen Code", () => {
    assert.equal(authErrorMessage({ code: USER_BANNED_CODE, status: 403 }, FALLBACK), BANNED_MESSAGE);
  });

  it("meldet die Ratenbegrenzung (429 ohne Code) auf Deutsch", () => {
    assert.match(authErrorMessage({ status: 429 }, FALLBACK), /Zu viele Versuche/);
  });

  it("nutzt den Standardtext für unbekannte Codes, fehlende Fehler und geerbte Objekt-Schlüssel", () => {
    assert.equal(authErrorMessage({ code: "SOMETHING_NEW", status: 400 }, FALLBACK), FALLBACK);
    assert.equal(authErrorMessage({ status: 500 }, FALLBACK), FALLBACK);
    assert.equal(authErrorMessage(null, FALLBACK), FALLBACK);
    assert.equal(authErrorMessage(undefined, FALLBACK), FALLBACK);
    assert.equal(authErrorMessage({ code: "toString" }, FALLBACK), FALLBACK);
  });

  it("gibt die englische message nie weiter", () => {
    const error = { code: "SOMETHING_NEW", message: "Invalid email or password", status: 401 };
    assert.equal(authErrorMessage(error, FALLBACK), FALLBACK);
  });

  it("alle Übersetzungen sind nicht leer", () => {
    for (const [code, text] of Object.entries(AUTH_ERROR_MESSAGES)) {
      assert.ok(text.trim().length > 0, `${code} ohne Text`);
    }
  });
});

describe("Aufrufstellen", () => {
  it("zeigen keine message von better-auth mehr direkt an", () => {
    for (const file of [
      "src/app/(auth)/login/page.tsx",
      "src/components/settings/two-factor-card.tsx",
      "src/components/settings/passkey-card.tsx",
    ]) {
      const source = fs.readFileSync(file, "utf8");
      assert.doesNotMatch(source, /error\??\.message\s*\|\|/, `${file} zeigt error.message an`);
      assert.match(source, /authErrorMessage\(/, `${file} nutzt authErrorMessage nicht`);
    }
  });

  it("die Sperre in auth.ts setzt den eigenen Code", () => {
    const source = fs.readFileSync("src/lib/auth.ts", "utf8");
    assert.match(source, /new APIError\("FORBIDDEN", \{ message: BANNED_MESSAGE, code: USER_BANNED_CODE \}\)/);
  });
});
