import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "../../src/lib/db";
import { user as userTable, account as accountTable, session as sessionTable } from "../../src/lib/db/schema";
import { auth } from "../../src/lib/auth";
import { runWithSignUpAllowed } from "../../src/lib/signup-guard";
import { createCredentialUser } from "../../src/lib/credential-user";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "../../src/lib/password-policy";

/**
 * Benutzer-Anlage durch Admins (#125): Benutzer und Passwort entstehen wie beim
 * Sign-up, aber ohne Sitzung, die das Cookie des Admins ersetzen könnte.
 */
describe("createCredentialUser", () => {
  before(() => {
    // Es gibt schon einen Benutzer, damit die Registrierungs-Sperre greift
    const id = `existing-${crypto.randomUUID()}`;
    db.insert(userTable)
      .values({ id, name: "Existing", email: `${id}@example.local`, emailVerified: true, createdAt: new Date(), updatedAt: new Date() })
      .run();
  });

  it("legt Benutzer und Passwort an, aber keine Sitzung", async () => {
    const email = `admin-created-${crypto.randomUUID()}@example.local`;
    const password = "Passwort-fuer-125!";

    const created = await runWithSignUpAllowed(() => createCredentialUser({ name: "Neu", email, password }));

    const row = db.select().from(userTable).where(eq(userTable.id, created.id)).get();
    assert.equal(row?.email, email);
    assert.equal(row?.role, "user");
    const accounts = db.select().from(accountTable).where(eq(accountTable.userId, created.id)).all();
    assert.equal(accounts.length, 1);
    assert.equal(accounts[0].providerId, "credential");
    assert.notEqual(accounts[0].password, password, "Passwort darf nicht im Klartext gespeichert sein");
    const sessions = db.select().from(sessionTable).where(eq(sessionTable.userId, created.id)).all();
    assert.equal(sessions.length, 0, "Anlage darf keine Sitzung erzeugen");

    // Das gespeicherte Passwort funktioniert bei der Anmeldung
    const signIn = await auth.api.signInEmail({ body: { email, password } });
    assert.equal(signIn.user.id, created.id);
  });

  it("lehnt zu kurze und zu lange Passwörter ab, ohne einen Benutzer anzulegen", async () => {
    for (const password of ["x".repeat(PASSWORD_MIN_LENGTH - 1), "x".repeat(PASSWORD_MAX_LENGTH + 1)]) {
      const email = `length-${crypto.randomUUID()}@example.local`;
      await assert.rejects(runWithSignUpAllowed(() => createCredentialUser({ name: "Länge", email, password })));
      assert.equal(db.select().from(userTable).where(eq(userTable.email, email)).get(), undefined);
    }
  });

  it("wird ohne Freigabe von der Registrierungs-Sperre abgelehnt", async () => {
    const email = `blocked-${crypto.randomUUID()}@example.local`;
    await assert.rejects(createCredentialUser({ name: "Blockiert", email, password: "Passwort-fuer-125!" }));
    const row = db.select().from(userTable).where(eq(userTable.email, email)).get();
    assert.equal(row, undefined);
  });
});
