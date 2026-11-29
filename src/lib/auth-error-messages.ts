/**
 * Deutsche Meldungen für Fehler von better-auth (#93).
 *
 * better-auth liefert zu jedem Fehler einen festen Code und einen englischen
 * Text. Angezeigt wird nie der englische Text, sondern die Übersetzung des
 * Codes oder der deutsche Standardtext der aufrufenden Stelle.
 *
 * Codes geprüft an better-auth 1.7.27 (Kern und Zwei-Faktor-Plugin) und
 * @better-auth/passkey 1.7.27, inklusive der WebAuthn-Codes, die der
 * Passkey-Client selbst zurückgibt. Neue Codes nach einem Update landen
 * beim Standardtext und können hier ergänzt werden.
 *
 * Ohne Server-Abhängigkeiten, damit Client-Komponenten es importieren können.
 */

/** Eigener Code für gesperrte Benutzer (src/lib/auth.ts) */
export const USER_BANNED_CODE = "USER_BANNED";
export const BANNED_MESSAGE = "Dieses Benutzerkonto wurde vom Administrator gesperrt.";

const RATE_LIMIT_MESSAGE = "Zu viele Versuche. Bitte kurz warten und erneut versuchen.";

export const AUTH_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  [USER_BANNED_CODE]: BANNED_MESSAGE,

  // Anmeldung, Passwort, Sitzung
  INVALID_EMAIL_OR_PASSWORD: "E-Mail-Adresse oder Passwort ist falsch.",
  INVALID_PASSWORD: "Das Passwort ist falsch.",
  INVALID_EMAIL: "Bitte eine gültige E-Mail-Adresse eingeben.",
  USER_NOT_FOUND: "Benutzerkonto nicht gefunden.",
  CREDENTIAL_ACCOUNT_NOT_FOUND: "Für dieses Konto ist kein Passwort hinterlegt.",
  PASSWORD_TOO_SHORT: "Das Passwort ist zu kurz.",
  PASSWORD_TOO_LONG: "Das Passwort ist zu lang.",
  SESSION_EXPIRED: "Die Sitzung ist abgelaufen. Bitte erneut anmelden.",
  SESSION_NOT_FRESH: "Die Sitzung ist abgelaufen. Bitte erneut anmelden.",
  FAILED_TO_CREATE_SESSION: "Die Anmeldung ist fehlgeschlagen. Bitte erneut versuchen.",

  // Zwei-Faktor-Anmeldung
  INVALID_CODE: "Der Code ist ungültig.",
  INVALID_BACKUP_CODE: "Der Backup-Code ist ungültig.",
  OTP_HAS_EXPIRED: "Der Code ist abgelaufen.",
  TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE: "Zu viele Versuche. Bitte einen neuen Code verwenden.",
  ACCOUNT_TEMPORARILY_LOCKED:
    "Zu viele Fehlversuche. Das Konto ist vorübergehend gesperrt, bitte später erneut versuchen.",
  INVALID_TWO_FACTOR_COOKIE: "Die Anmeldung ist abgelaufen. Bitte E-Mail und Passwort erneut eingeben.",
  TWO_FACTOR_NOT_ENABLED: "Die Zwei-Faktor-Anmeldung ist nicht aktiviert.",
  TOTP_NOT_ENABLED: "Die Zwei-Faktor-Anmeldung ist nicht aktiviert.",
  BACKUP_CODES_NOT_ENABLED: "Für dieses Konto sind keine Backup-Codes eingerichtet.",

  // Passkeys (Server)
  AUTHENTICATION_FAILED: "Die Passkey-Anmeldung ist fehlgeschlagen.",
  PASSKEY_NOT_FOUND: "Dieser Passkey ist nicht bekannt.",
  CHALLENGE_NOT_FOUND: "Die Anfrage ist abgelaufen. Bitte erneut versuchen.",
  FAILED_TO_VERIFY_REGISTRATION: "Der Passkey konnte nicht bestätigt werden.",
  UNABLE_TO_CREATE_SESSION: "Die Anmeldung ist fehlgeschlagen. Bitte erneut versuchen.",
  FAILED_TO_UPDATE_PASSKEY: "Der Passkey konnte nicht gespeichert werden.",

  // Passkeys (Browser, vom Passkey-Client gemeldet)
  AUTH_CANCELLED: "Die Passkey-Anmeldung wurde abgebrochen.",
  ERROR_CEREMONY_ABORTED: "Der Vorgang wurde abgebrochen.",
  ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED: "Dieser Passkey ist bereits registriert.",
};

/**
 * Deutsche Meldung zu einem Fehler aus authClient.
 * Reihenfolge: bekannter Code → Ratenbegrenzung (429, ohne Code) → `fallback`.
 */
export function authErrorMessage(
  error: { code?: string | null; status?: number | null } | null | undefined,
  fallback: string
): string {
  const code = error?.code;
  if (code && Object.hasOwn(AUTH_ERROR_MESSAGES, code)) return AUTH_ERROR_MESSAGES[code];
  if (error?.status === 429) return RATE_LIMIT_MESSAGE;
  return fallback;
}
