/**
 * Ordnet die Konten einer neuen Bank-Zustimmung den gespeicherten zu (ohne
 * Datenbank, damit die Regeln testbar sind).
 *
 * Die Konto-Kennung (`uid`) von Enable Banking gilt nur für eine Zustimmung.
 * Beständig ist `identification_hash`. Er beruht auf der Kontonummer, deshalb
 * können Währungskonten mit gemeinsamer IBAN denselben Hash haben.
 */

/** Maske für Konten, zu denen die Bank keine Nummer liefert. Sagt nichts über das Konto aus. */
export const UNKNOWN_IBAN_MASK = "**** **** **** ****";

export interface AccountIdentity {
  accountExternalId: string;
  identificationHash?: string | null;
  ibanMasked: string | null;
  currency: string;
}

export const hasKnownNumber = (account: Pick<AccountIdentity, "ibanMasked">): boolean =>
  Boolean(account.ibanMasked) && account.ibanMasked !== UNKNOWN_IBAN_MASK;

/** Eine IBAN beginnt mit dem Länderkürzel, die Maske einer Karte mit Sternen. */
const hasIban = (account: Pick<AccountIdentity, "ibanMasked">): boolean => /^[A-Z]{2}/.test(account.ibanMasked ?? "");

/**
 * Liefert je gefundenem Konto den gespeicherten Eintrag, null für ein neues.
 * Jede Stufe läuft über alle Konten, bevor die nächste beginnt, und jeder
 * Eintrag wird höchstens einmal vergeben. Ist eine Zuordnung ohne Hash nicht
 * eindeutig, gilt das Konto als neu: Lieber ein Eintrag zu viel als die Umsätze
 * zweier Konten in einem.
 */
export function matchBankAccounts<T extends AccountIdentity>(
  discovered: readonly AccountIdentity[],
  stored: readonly T[]
): (T | null)[] {
  const matches = new Map<AccountIdentity, T>();
  const used = new Set<T>();

  const runStage = (isSame: (account: AccountIdentity, entry: T) => boolean, options: { unique: boolean }) => {
    const openAccounts = discovered.filter((account) => !matches.has(account));
    const openEntries = stored.filter((entry) => !used.has(entry));
    for (const account of openAccounts) {
      const candidates = openEntries.filter((entry) => !used.has(entry) && isSame(account, entry));
      if (candidates.length === 0) continue;
      const isAmbiguous =
        candidates.length > 1 || openAccounts.some((other) => other !== account && isSame(other, candidates[0]));
      if (options.unique && isAmbiguous) continue;
      matches.set(account, candidates[0]);
      used.add(candidates[0]);
    }
  };

  const sameHash = (a: AccountIdentity, b: AccountIdentity) =>
    Boolean(a.identificationHash) && a.identificationHash === b.identificationHash;
  // Zwei verschiedene Hashes stehen für zwei verschiedene Konten, auch bei gleicher Maske
  const isHashMissing = (a: AccountIdentity, b: AccountIdentity) => !a.identificationHash || !b.identificationHash;

  // 1. Gleiche Konto-Kennung: dieselbe Zustimmung
  runStage((a, b) => a.accountExternalId === b.accountExternalId, { unique: false });
  // 2. Gleiches Konto in einer neuen Zustimmung
  runStage((a, b) => sameHash(a, b) && a.currency === b.currency, { unique: false });
  // 3. Die Bank meldet die Währung anders, z. B. XXX
  runStage(sameHash, { unique: true });
  // 4. Eintrag ohne Hash (bis 1.1.3): verkürzte Nummer
  runStage(
    (a, b) => isHashMissing(a, b) && hasKnownNumber(a) && a.ibanMasked === b.ibanMasked && a.currency === b.currency,
    { unique: true }
  );
  // 5. Eintrag ohne Hash und ohne IBAN. Bis 1.1.3 blieb auch eine gelieferte
  // Kartennummer unbekannt, das Konto kann deshalb jetzt eine haben
  runStage(
    (a, b) => isHashMissing(a, b) && !hasIban(a) && !hasKnownNumber(b) && a.currency === b.currency,
    { unique: true }
  );

  return discovered.map((account) => matches.get(account) ?? null);
}
