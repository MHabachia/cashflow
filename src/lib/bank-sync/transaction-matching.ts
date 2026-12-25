/**
 * Ordnet abgerufene Bankumsätze den gespeicherten Buchungen zu (ohne Datenbank,
 * damit die Regeln testbar sind).
 *
 * Kennungen allein reichen dafür nicht: Laut Enable Banking kann sich die
 * `transaction_id` bei jedem Abruf ändern, und `entry_reference` fehlt bei
 * manchen Banken oder kommt doppelt vor.
 */

type TransactionType = "expense" | "income";

export interface FetchedTransaction {
  /** Kennung, unter der die Buchung gespeichert werden soll */
  bankTransactionId: string;
  /** Weitere Kennungen des Umsatzes, unter denen ihn ältere Versionen gespeichert haben */
  previousIds?: readonly string[];
  /** Ersatz, falls `bankTransactionId` schon zu einer anderen Buchung gehört */
  fallbackId?: string;
  date: string;
  amountCents: number;
  type: TransactionType;
  merchantName: string;
}

export interface StoredTransaction {
  id: string;
  /** false: Buchung einer getrennten Bank, die an keinem Konto mehr hängt */
  attached: boolean;
  bankTransactionId: string;
  date: string;
  amountCents: number;
  type: TransactionType;
  merchant: string | null;
  description: string;
}

export interface TransactionMatch {
  /** Zugehörige gespeicherte Buchung, null bei einem neuen Umsatz */
  stored: StoredTransaction | null;
  /** Zu speichernde Kennung, null wenn der Umsatz schon anderweitig erfasst ist */
  bankTransactionId: string | null;
}

const contentKey = (tx: { date: string; amountCents: number; type: TransactionType }) =>
  `${tx.date}|${tx.amountCents}|${tx.type}`;

function hasSameMerchant(stored: StoredTransaction, fetched: FetchedTransaction): boolean {
  // Bis 1.1.2 leerte das Bearbeiten den Händler, dann zählt die Beschreibung
  return stored.merchant === null
    ? stored.description === fetched.merchantName
    : stored.merchant === fetched.merchantName.slice(0, 50);
}

/**
 * Weichen Datum und Betrag beide ab, hat die Bank die Kennung wiederverwendet.
 * Weicht nur eines ab, hat vermutlich der Nutzer die Buchung bearbeitet.
 */
function isPlausible(stored: StoredTransaction, fetched: FetchedTransaction): boolean {
  if (!fetched.fallbackId) return true;
  return stored.date === fetched.date || stored.amountCents === fetched.amountCents;
}

function groupBy<T>(items: readonly T[], key: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const group = groups.get(key(item));
    if (group) group.push(item);
    else groups.set(key(item), [item]);
  }
  return groups;
}

/**
 * Jede Stufe läuft über den ganzen Abruf, bevor die nächste beginnt: So kann ein
 * unsicherer Treffer keine Buchung belegen, die sicher zu einem anderen Umsatz
 * gehört. Jede gespeicherte Buchung wird höchstens einmal vergeben.
 */
export function matchBankTransactions(
  fetched: readonly FetchedTransaction[],
  stored: readonly StoredTransaction[]
): TransactionMatch[] {
  const matches = new Map<FetchedTransaction, StoredTransaction>();
  const used = new Set<StoredTransaction>();

  const attached = stored.filter((s) => s.attached);
  const attachedById = new Map(attached.map((s) => [s.bankTransactionId, s]));
  const attachedByContent = groupBy(attached, contentKey);
  const detachedByContent = groupBy(stored.filter((s) => !s.attached), contentKey);

  const runStage = (find: (tx: FetchedTransaction) => StoredTransaction | undefined) => {
    for (const tx of fetched) {
      if (matches.has(tx)) continue;
      const hit = find(tx);
      if (!hit) continue;
      matches.set(tx, hit);
      used.add(hit);
    }
  };
  const free = (candidates: readonly StoredTransaction[] | undefined) =>
    (candidates ?? []).filter((s) => !used.has(s));
  const attachedWithId = (ids: readonly string[] | undefined) =>
    free(ids?.map((id) => attachedById.get(id)).filter((s) => s !== undefined));

  // 1. Gleiche Kennung am Konto
  runStage((tx) => attachedWithId([tx.bankTransactionId]).find((s) => isPlausible(s, tx)));

  // 2. Frühere Kennung am Konto, Inhalt unverändert
  runStage((tx) => attachedWithId(tx.previousIds).find((s) => contentKey(s) === contentKey(tx)));

  // 3. Gleicher Inhalt am Konto: Die Bank hat eine neue Kennung vergeben
  runStage((tx) => free(attachedByContent.get(contentKey(tx))).find((s) => hasSameMerchant(s, tx)));

  // 4. Frühere Kennung am Konto, Datum oder Betrag vom Nutzer bearbeitet
  runStage((tx) => attachedWithId(tx.previousIds).find((s) => isPlausible(s, tx)));

  // 5. Umbenannte Buchung ohne Händler, nur bei eindeutiger Zuordnung. Mit
  //    abweichendem Händler ist es ein anderer Umsatz und bleibt neu.
  const openByContent = groupBy(fetched.filter((tx) => !matches.has(tx)), contentKey);
  runStage((tx) => {
    const candidates = free(attachedByContent.get(contentKey(tx)));
    const isUnique = candidates.length === 1 && openByContent.get(contentKey(tx))?.length === 1;
    return isUnique && candidates[0].merchant === null ? candidates[0] : undefined;
  });

  // 6. Nach „Bank trennen“ und erneutem Verbinden: Buchungen ohne Konto. Sie
  //    können von einer anderen Bank stammen, deshalb muss der Inhalt immer passen.
  runStage((tx) => {
    const ids = [tx.bankTransactionId, ...(tx.previousIds ?? [])];
    return free(detachedByContent.get(contentKey(tx))).find((s) => ids.includes(s.bankTransactionId));
  });
  const fetchedIds = new Set(fetched.flatMap((tx) => [tx.bankTransactionId, ...(tx.previousIds ?? [])]));
  runStage((tx) =>
    free(detachedByContent.get(contentKey(tx))).find(
      (s) => !fetchedIds.has(s.bankTransactionId) && hasSameMerchant(s, tx)
    )
  );

  // Kennungen vergeben. Je Konto ist jede nur einmal erlaubt.
  const assigned = new Set<string>();
  return fetched.map((tx) => {
    const own = matches.get(tx) ?? null;
    const isFree = (id: string) => {
      const owner = attachedById.get(id);
      return !assigned.has(id) && (!owner || owner === own);
    };
    const nextId = [tx.bankTransactionId, tx.fallbackId].find((id) => id !== undefined && isFree(id)) ?? null;
    if (nextId) assigned.add(nextId);
    return { stored: own, bankTransactionId: nextId };
  });
}
