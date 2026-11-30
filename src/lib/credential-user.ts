import { auth } from "./auth";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "./password-policy";

/**
 * Legt einen Benutzer mit E-Mail und Passwort an, ohne ihn anzumelden.
 *
 * `auth.api.signUpEmail` erzeugt immer eine Sitzung für den neuen Benutzer, und
 * das Plugin `nextCookies()` schreibt deren Cookie in jede Antwort einer Server
 * Action, auch ohne übergebene Header. Legt ein Admin so einen Benutzer an, ist
 * er danach als dieser Benutzer angemeldet (#125). Hier laufen dieselben
 * Schritte wie in Better Auths Sign-up (Hash, Benutzer, Credential-Account),
 * aber ohne Sitzung. Die `databaseHooks` aus `auth.ts` greifen weiter, also muss
 * der Aufruf wie bisher in `runWithSignUpAllowed()` stehen.
 */
export async function createCredentialUser({
  name,
  email,
  password,
}: {
  name: string;
  email: string;
  password: string;
}): Promise<{ id: string; email: string }> {
  // Better Auths Sign-up prüft die Länge selbst; hier fehlt dieser Schritt
  if (password.length < PASSWORD_MIN_LENGTH || password.length > PASSWORD_MAX_LENGTH) {
    throw new Error(`Passwortlänge außerhalb ${PASSWORD_MIN_LENGTH}–${PASSWORD_MAX_LENGTH} Zeichen.`);
  }

  const ctx = await auth.$context;
  // Vor dem Anlegen hashen, damit ein Fehler dabei keinen Benutzer ohne Passwort hinterlässt
  const hash = await ctx.password.hash(password);

  const created = await ctx.internalAdapter.createUser(
    { name, email, emailVerified: false },
    { method: "admin" }
  );
  // Null, wenn ein databaseHook (z. B. Registrierungs-Sperre) die Anlage ablehnt
  if (!created) {
    throw new Error("Benutzer wurde nicht angelegt.");
  }

  await ctx.internalAdapter.linkAccount({
    userId: created.id,
    providerId: "credential",
    accountId: created.id,
    password: hash,
  });

  return { id: created.id, email: created.email };
}
