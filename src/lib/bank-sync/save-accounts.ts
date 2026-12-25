import crypto from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import type { db } from "../db";
import { bankAccounts } from "../db/schema";
import { hasKnownNumber, matchBankAccounts } from "./account-matching";
import type { DiscoveredAccount } from "./provider";

type SaveTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Speichert die Konten einer Bank-Zustimmung: Vorhandene Einträge bekommen die
 * neue Konto-Kennung, unbekannte Konten werden angelegt.
 */
export function saveDiscoveredAccounts(
  tx: SaveTx,
  params: { userId: string; connectedBankId: string; accounts: readonly DiscoveredAccount[]; now: Date }
): void {
  const { userId, connectedBankId, accounts, now } = params;
  const stored = tx
    .select()
    .from(bankAccounts)
    .where(and(eq(bankAccounts.connectedBankId, connectedBankId), eq(bankAccounts.userId, userId)))
    .orderBy(asc(bankAccounts.createdAt), asc(bankAccounts.id))
    .all();
  const matches = matchBankAccounts(accounts, stored);

  for (const [index, acc] of accounts.entries()) {
    const existing = matches[index];
    if (existing) {
      tx.update(bankAccounts)
        .set({
          accountExternalId: acc.accountExternalId,
          identificationHash: acc.identificationHash ?? existing.identificationHash,
          // Selbst vergebenen Namen und selbst eingetragene Nummer behalten
          accountName: existing.accountName || acc.accountName,
          ibanMasked: hasKnownNumber(existing) ? existing.ibanMasked : acc.ibanMasked,
          // Lässt sich bei verbundenen Konten nicht selbst ändern, die Bank gibt sie vor
          accountType: acc.accountType,
          balanceCents: acc.balanceCents !== null ? acc.balanceCents : existing.balanceCents,
          // Neue Freigabe: alten Fehler und Abruf-Pause zurücksetzen
          lastSyncError: null,
          syncBackoffUntil: null,
          updatedAt: now,
        })
        .where(eq(bankAccounts.id, existing.id))
        .run();
      continue;
    }
    tx.insert(bankAccounts)
      .values({
        id: crypto.randomUUID(),
        connectedBankId,
        userId,
        accountExternalId: acc.accountExternalId,
        identificationHash: acc.identificationHash ?? null,
        ibanMasked: acc.ibanMasked,
        accountName: acc.accountName,
        accountType: acc.accountType,
        currency: acc.currency,
        balanceCents: acc.balanceCents,
        autoSync: true,
        createdAt: now,
        updatedAt: now,
      })
      .run();
  }
}
