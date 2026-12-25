"use server";

import { db } from "@/lib/db";
import {
  transactions,
  transactionSplits,
  categories,
  variablePresets,
  bankAccounts,
  PAYMENT_METHODS,
} from "@/lib/db/schema";
import { requireUser } from "@/lib/session";
import { publicErrorMessage } from "@/lib/errors";
import { userOwnsAllCategories, userOwnsCategory } from "@/lib/ownership";
import { isBankBooking } from "@/lib/bank-booking";
import { BANK_DUPLICATE_DELETE_ERROR, BANK_TRANSACTION_DELETE_ERROR } from "@/lib/transaction-messages";
import {
  firstIssueMessage,
  idListSchema,
  idSchema,
  isoDateSchema,
  positiveCentsSchema,
} from "@/lib/validation";
import { findDuplicateGroups, isSameBankBooking } from "@/lib/duplicate-detection";
import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

function safeRevalidatePath(path: string) {
  try {
    revalidatePath(path);
  } catch {
    // Outside Next.js request context (z. B. in Unit-Tests), ist revalidatePath ein No-Op
  }
}

function removeReceiptFileFromDisk(
  userId: string,
  receiptPath: string | null | undefined
) {
  if (!receiptPath) return;
  try {
    const [ownerId, filename] = receiptPath.split("/");
    if (ownerId !== userId || !filename) return;
    const uploadsRoot = path.resolve(
      process.env.UPLOADS_DIR || "./data/uploads"
    );
    const fullPath = path.join(uploadsRoot, userId, path.basename(filename));
    if (fs.existsSync(fullPath)) {
      fs.unlinkSync(fullPath);
    }
  } catch {
    // Datei bereits entfernt oder nicht erreichbar
  }
}

const transactionSchema = z.object({
  id: z.string().optional(),
  categoryId: z.string().min(1, "Bitte eine Kategorie wählen."),
  type: z.enum(["expense", "income"]).default("expense"),
  costType: z.enum(["variable", "fixed", "transfer"]).default("variable"),
  amountCents: positiveCentsSchema,
  date: isoDateSchema,
  description: z.string().min(1, "Bitte eine Beschreibung eingeben.").max(200),
  merchant: z.string().max(120).optional().nullable(),
  paymentMethod: z.enum(PAYMENT_METHODS).default("card"),
  receiptPath: z.string().max(200).optional().nullable(),
  presetId: z.string().optional().nullable(),
  bankAccountId: z.string().optional().nullable(),
  clientTempId: z.string().optional().nullable(),
  saveAsPreset: z.boolean().optional(),
  savePresetWithAmount: z.boolean().optional(),
});

export type TransactionInput = z.input<typeof transactionSchema>;

/** Name einer Belegdatei, wie sie der Upload unter `/api/receipts/upload` anlegt. */
const RECEIPT_FILENAME = /^[A-Za-z0-9_-]{1,100}\.webp$/;

/** Belegpfad nur im Muster `<eigene userId>/<Name>.webp`. */
function isOwnReceiptPath(userId: string, receiptPath: string | null | undefined): boolean {
  if (!receiptPath) return true;
  const parts = receiptPath.split("/");
  return parts.length === 2 && parts[0] === userId && RECEIPT_FILENAME.test(parts[1]);
}

function userOwnsBankAccount(userId: string, bankAccountId: string): boolean {
  return Boolean(
    db
      .select({ id: bankAccounts.id })
      .from(bankAccounts)
      .where(and(eq(bankAccounts.id, bankAccountId), eq(bankAccounts.userId, userId)))
      .get()
  );
}

export async function createTransactionAction(input: TransactionInput) {
  const user = await requireUser();
  const parsed = transactionSchema.safeParse(input);

  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Ungültige Eingaben.",
    };
  }

  const data = parsed.data;
  const now = new Date();

  if (!userOwnsCategory(user.id, data.categoryId)) {
    return { success: false, error: "Ungültige Kategorie." };
  }

  if (data.bankAccountId && !userOwnsBankAccount(user.id, data.bankAccountId)) {
    return { success: false, error: "Ungültiges Konto." };
  }

  if (!isOwnReceiptPath(user.id, data.receiptPath)) {
    return { success: false, error: "Ungültiger Beleg." };
  }

  if (data.clientTempId) {
    const existing = db
      .select({ id: transactions.id })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, user.id),
          eq(transactions.clientTempId, data.clientTempId)
        )
      )
      .get();

    if (existing) {
      return { success: true, id: existing.id, deduplicated: true };
    }
  }

  const txId = crypto.randomUUID();

  db.transaction((tx) => {
    let usedPresetId = data.presetId || null;

    if (usedPresetId) {
      tx.update(variablePresets)
        .set({
          usageCount: sql`${variablePresets.usageCount} + 1`,
        })
        .where(
          and(
            eq(variablePresets.id, usedPresetId),
            eq(variablePresets.userId, user.id)
          )
        )
        .run();
    } else if (data.saveAsPreset) {
      const newPresetId = crypto.randomUUID();
      tx.insert(variablePresets)
        .values({
          id: newPresetId,
          userId: user.id,
          categoryId: data.categoryId,
          type: data.type,
          name: data.description.trim(),
          defaultAmountCents: data.savePresetWithAmount
            ? data.amountCents
            : null,
          paymentMethod: data.paymentMethod,
          usageCount: 1,
          sortOrder: 0,
          createdAt: now,
        })
        .run();
      usedPresetId = newPresetId;
    }

    tx.insert(transactions)
      .values({
        id: txId,
        userId: user.id,
        categoryId: data.categoryId,
        type: data.type,
        costType: data.costType,
        amountCents: data.amountCents,
        date: data.date,
        description: data.description.trim(),
        merchant: data.merchant?.trim() || null,
        paymentMethod: data.paymentMethod,
        receiptPath: data.receiptPath || null,
        presetId: usedPresetId,
        bankAccountId: data.bankAccountId || null,
        clientTempId: data.clientTempId || null,
        // Von Hand erfasst: Kategorie und Kostenart hat der Nutzer gewählt
        manuallyClassified: true,
        createdAt: now,
        updatedAt: now,
      })
      .run();

    if (data.bankAccountId) {
      const bankAcc = tx
        .select({ id: bankAccounts.id, balanceCents: bankAccounts.balanceCents })
        .from(bankAccounts)
        .where(
          and(
            eq(bankAccounts.id, data.bankAccountId),
            eq(bankAccounts.userId, user.id)
          )
        )
        .get();

      if (bankAcc && bankAcc.balanceCents !== null) {
        const delta =
          data.type === "expense" ? -data.amountCents : data.amountCents;
        tx.update(bankAccounts)
          .set({
            balanceCents: bankAcc.balanceCents + delta,
            updatedAt: now,
          })
          .where(eq(bankAccounts.id, bankAcc.id))
          .run();
      }
    }
  });

  safeRevalidatePath("/");
  safeRevalidatePath("/transactions");
  safeRevalidatePath("/categories");
  safeRevalidatePath("/banking");

  return { success: true, id: txId };
}

export async function updateTransactionAction(input: TransactionInput) {
  const user = await requireUser();
  const parsed = transactionSchema.safeParse(input);

  if (!parsed.success || !parsed.data.id) {
    return {
      success: false,
      error: parsed.error?.issues[0]?.message || "Ungültige Eingaben.",
    };
  }

  const data = parsed.data;

  if (!userOwnsCategory(user.id, data.categoryId)) {
    return { success: false, error: "Ungültige Kategorie." };
  }

  const oldRow = db
    .select({
      receiptPath: transactions.receiptPath,
      bankAccountId: transactions.bankAccountId,
      bankTransactionId: transactions.bankTransactionId,
      amountCents: transactions.amountCents,
      type: transactions.type,
      isSplit: transactions.isSplit,
      categoryId: transactions.categoryId,
      costType: transactions.costType,
    })
    .from(transactions)
    .where(
      and(eq(transactions.id, data.id!), eq(transactions.userId, user.id))
    )
    .get();

  if (!oldRow) {
    return { success: false, error: "Buchung nicht gefunden." };
  }

  // Ein unveränderter Belegpfad bleibt gültig, ein neuer muss dem Muster folgen
  if (data.receiptPath !== oldRow.receiptPath && !isOwnReceiptPath(user.id, data.receiptPath)) {
    return { success: false, error: "Ungültiger Beleg." };
  }

  // Ohne Angabe bleibt das Konto, null heißt „ohne Konto“
  const newBankAccountId =
    data.bankAccountId === undefined ? oldRow.bankAccountId : data.bankAccountId || null;
  const accountChanged = newBankAccountId !== oldRow.bankAccountId;

  if (accountChanged) {
    // Buchungen aus dem Bank-Abruf bleiben an ihr Konto gebunden
    if (isBankBooking(oldRow)) {
      return {
        success: false,
        error: "Das Konto einer Buchung aus dem Bank-Abruf lässt sich nicht ändern.",
      };
    }
    if (newBankAccountId && !userOwnsBankAccount(user.id, newBankAccountId)) {
      return { success: false, error: "Ungültiges Konto." };
    }
  }

  // Die Teilbeträge einer Aufteilung müssen den Gesamtbetrag ergeben;
  // Auswertungen rechnen mit den Teilbeträgen
  if (oldRow.isSplit && data.amountCents !== oldRow.amountCents) {
    return {
      success: false,
      error: "Der Betrag einer aufgeteilten Buchung lässt sich nicht ändern. Bitte zuerst die Aufteilung aufheben.",
    };
  }

  // Prüfen, ob ein altes Belegfoto ersetzt oder entfernt wurde
  if (oldRow.receiptPath && oldRow.receiptPath !== data.receiptPath) {
    removeReceiptFileFromDisk(user.id, oldRow.receiptPath);
  }

  // Nur eine tatsächliche Änderung zählt als manuelle Zuordnung; reines
  // Speichern ohne Änderung lässt die automatische Erkennung weiter zu
  const classificationChanged =
    data.categoryId !== oldRow.categoryId || data.costType !== oldRow.costType;

  const signed = (type: string, cents: number) => (type === "expense" ? -cents : cents);

  db.transaction((tx) => {
    const now = new Date();
    const adjustBalance = (accountId: string, delta: number) => {
      if (delta === 0) return;
      const bankAcc = tx
        .select({ id: bankAccounts.id, balanceCents: bankAccounts.balanceCents })
        .from(bankAccounts)
        .where(and(eq(bankAccounts.id, accountId), eq(bankAccounts.userId, user.id)))
        .get();
      if (bankAcc && bankAcc.balanceCents !== null) {
        tx.update(bankAccounts)
          .set({ balanceCents: bankAcc.balanceCents + delta, updatedAt: now })
          .where(eq(bankAccounts.id, bankAcc.id))
          .run();
      }
    };

    // Kontostand korrigieren. Bank-synchronisierte Buchungen ausgenommen:
    // dort liefert die Bank den Saldo.
    if (!isBankBooking(oldRow)) {
      const oldSigned = signed(oldRow.type, oldRow.amountCents);
      const newSigned = signed(data.type, data.amountCents);
      if (accountChanged) {
        // Beim alten Konto zurücknehmen, beim neuen buchen
        if (oldRow.bankAccountId) adjustBalance(oldRow.bankAccountId, -oldSigned);
        if (newBankAccountId) adjustBalance(newBankAccountId, newSigned);
      } else if (oldRow.bankAccountId) {
        adjustBalance(oldRow.bankAccountId, newSigned - oldSigned);
      }
    }

    tx.update(transactions)
    .set({
      categoryId: data.categoryId,
      type: data.type,
      costType: data.costType,
      amountCents: data.amountCents,
      date: data.date,
      description: data.description.trim(),
      // Ohne Angabe bleibt der Händler: Der Bearbeiten-Dialog kennt das Feld nicht
      ...(data.merchant !== undefined ? { merchant: data.merchant?.trim() || null } : {}),
      paymentMethod: data.paymentMethod,
      receiptPath: data.receiptPath ?? null,
      bankAccountId: newBankAccountId,
      // Getrennte Bankbuchung einem Konto zugeordnet: Mit der alten Bank-ID
      // gälte sie dort wieder als Bankbuchung und wäre gesperrt
      ...(accountChanged ? { bankTransactionId: null } : {}),
      ...(classificationChanged ? { manuallyClassified: true } : {}),
      updatedAt: now,
    })
    .where(
      and(eq(transactions.id, data.id!), eq(transactions.userId, user.id))
    )
    .run();
  });

  safeRevalidatePath("/");
  safeRevalidatePath("/transactions");
  safeRevalidatePath("/banking");

  return { success: true };
}

export async function deleteTransactionAction(
  id: string
): Promise<{ success: true } | { success: false; error: string }> {
  const user = await requireUser();

  const existing = db
    .select({
      receiptPath: transactions.receiptPath,
      bankAccountId: transactions.bankAccountId,
      bankTransactionId: transactions.bankTransactionId,
      amountCents: transactions.amountCents,
      type: transactions.type,
    })
    .from(transactions)
    .where(and(eq(transactions.id, id), eq(transactions.userId, user.id)))
    .get();

  if (existing && isBankBooking(existing)) {
    return { success: false, error: BANK_TRANSACTION_DELETE_ERROR };
  }

  if (existing?.receiptPath) {
    removeReceiptFileFromDisk(user.id, existing.receiptPath);
  }

  db.transaction((tx) => {
    if (existing?.bankAccountId) {
      const bankAcc = tx
        .select({ id: bankAccounts.id, balanceCents: bankAccounts.balanceCents })
        .from(bankAccounts)
        .where(
          and(
            eq(bankAccounts.id, existing.bankAccountId),
            eq(bankAccounts.userId, user.id)
          )
        )
        .get();

      if (bankAcc && bankAcc.balanceCents !== null) {
        // Revert: Bei Ausgabe Betrag wieder gutschreiben, bei Einnahme wieder abziehen
        const delta =
          existing.type === "expense"
            ? existing.amountCents
            : -existing.amountCents;
        tx.update(bankAccounts)
          .set({
            balanceCents: bankAcc.balanceCents + delta,
            updatedAt: new Date(),
          })
          .where(eq(bankAccounts.id, bankAcc.id))
          .run();
      }
    }

    tx.delete(transactions)
      .where(and(eq(transactions.id, id), eq(transactions.userId, user.id)))
      .run();
  });

  safeRevalidatePath("/");
  safeRevalidatePath("/transactions");
  safeRevalidatePath("/banking");

  return { success: true };
}

/**
 * Massen-Aktualisierung von ausgewählten Transaktionen (Kategorie oder Kostentyp).
 */
const batchUpdateSchema = z.object({
  ids: idListSchema,
  categoryId: idSchema.optional(),
  costType: z.enum(["variable", "fixed", "transfer"]).optional(),
});

export async function batchUpdateTransactionsAction(rawInput: {
  ids: string[];
  categoryId?: string;
  costType?: "variable" | "fixed" | "transfer";
}) {
  try {
    const user = await requireUser();
    const parsed = batchUpdateSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { success: false, error: firstIssueMessage(parsed.error) };
    }
    const input = parsed.data;
    if (input.categoryId && !userOwnsCategory(user.id, input.categoryId)) {
      return { success: false, error: "Ungültige Kategorie." };
    }

    const payload: Record<string, unknown> = {
      manuallyClassified: true,
      updatedAt: new Date(),
    };
    if (input.categoryId) payload.categoryId = input.categoryId;
    if (input.costType) payload.costType = input.costType;

    db.transaction((tx) => {
      for (const id of input.ids) {
        tx.update(transactions)
          .set(payload)
          .where(and(eq(transactions.id, id), eq(transactions.userId, user.id)))
          .run();
      }
    });

    safeRevalidatePath("/");
    safeRevalidatePath("/transactions");
    safeRevalidatePath("/categories");

    return { success: true, count: input.ids.length };
  } catch (err: unknown) {
    return {
      success: false,
      error: publicErrorMessage(err, "Fehler bei der Massenaktualisierung.", "transaction-actions"),
    };
  }
}

/**
 * Massen-Löschung von ausgewählten Transaktionen inklusive sauberer Saldenrückabwicklung.
 */
export async function batchDeleteTransactionsAction(rawIds: string[]) {
  try {
    const user = await requireUser();
    const parsed = idListSchema.safeParse(rawIds);
    if (!parsed.success) {
      return { success: false, error: "Keine gültigen Buchungen zum Löschen ausgewählt." };
    }
    const ids = [...new Set(parsed.data)];

    // Alle Buchungen in einer Transaktion: Salden je Konto gesammelt
    // zurücknehmen, Bankbuchungen überspringen und gesondert zählen
    const receiptPaths: string[] = [];
    let deletedCount = 0;
    let skippedBankCount = 0;

    db.transaction((tx) => {
      const rows: Array<{
        id: string;
        receiptPath: string | null;
        bankAccountId: string | null;
        bankTransactionId: string | null;
        amountCents: number;
        type: string;
      }> = [];
      // In Blöcken abfragen, damit die Zahl der SQL-Parameter begrenzt bleibt
      for (let i = 0; i < ids.length; i += 500) {
        rows.push(
          ...tx
            .select({
              id: transactions.id,
              receiptPath: transactions.receiptPath,
              bankAccountId: transactions.bankAccountId,
              bankTransactionId: transactions.bankTransactionId,
              amountCents: transactions.amountCents,
              type: transactions.type,
            })
            .from(transactions)
            .where(and(eq(transactions.userId, user.id), inArray(transactions.id, ids.slice(i, i + 500))))
            .all()
        );
      }

      const balanceDeltas = new Map<string, number>();
      const deletableIds: string[] = [];
      for (const row of rows) {
        if (isBankBooking(row)) {
          skippedBankCount++;
          continue;
        }
        deletableIds.push(row.id);
        if (row.receiptPath) receiptPaths.push(row.receiptPath);
        if (row.bankAccountId) {
          // Bei Ausgabe Betrag wieder gutschreiben, bei Einnahme wieder abziehen
          const delta = row.type === "expense" ? row.amountCents : -row.amountCents;
          balanceDeltas.set(row.bankAccountId, (balanceDeltas.get(row.bankAccountId) ?? 0) + delta);
        }
      }

      const now = new Date();
      for (const [accountId, delta] of balanceDeltas) {
        if (delta === 0) continue;
        tx.update(bankAccounts)
          .set({ balanceCents: sql`${bankAccounts.balanceCents} + ${delta}`, updatedAt: now })
          .where(
            and(
              eq(bankAccounts.id, accountId),
              eq(bankAccounts.userId, user.id),
              isNotNull(bankAccounts.balanceCents)
            )
          )
          .run();
      }

      for (let i = 0; i < deletableIds.length; i += 500) {
        deletedCount += tx
          .delete(transactions)
          .where(and(eq(transactions.userId, user.id), inArray(transactions.id, deletableIds.slice(i, i + 500))))
          .run().changes;
      }
    });

    // Belegfotos erst nach erfolgreichem Löschen entfernen
    for (const receiptPath of receiptPaths) {
      removeReceiptFileFromDisk(user.id, receiptPath);
    }

    safeRevalidatePath("/");
    safeRevalidatePath("/transactions");
    safeRevalidatePath("/banking");

    return { success: true, count: deletedCount, skippedBankCount };
  } catch (err: unknown) {
    return {
      success: false,
      error: publicErrorMessage(err, "Fehler beim Löschen der Buchungen.", "transaction-actions"),
    };
  }
}

export type { DuplicateGroup, DuplicateGroupItem } from "@/lib/duplicate-detection";

/**
 * Löscht eine Buchung aus der Duplikat-Suche. Eine Bankbuchung nur, solange eine
 * gleiche am selben Konto bleibt: Sonst legte der nächste Abruf sie neu an.
 */
export async function deleteDuplicateTransactionAction(
  id: string
): Promise<{ success: true } | { success: false; error: string }> {
  const user = await requireUser();

  const columns = {
    id: transactions.id,
    date: transactions.date,
    description: transactions.description,
    merchant: transactions.merchant,
    amountCents: transactions.amountCents,
    type: transactions.type,
    bankAccountId: transactions.bankAccountId,
    bankTransactionId: transactions.bankTransactionId,
    receiptPath: transactions.receiptPath,
  };
  const existing = db
    .select(columns)
    .from(transactions)
    .where(and(eq(transactions.id, id), eq(transactions.userId, user.id)))
    .get();

  if (!existing || !existing.bankAccountId || !isBankBooking(existing)) {
    return deleteTransactionAction(id);
  }

  const { bankAccountId } = existing;
  // Prüfen und Löschen zusammen, damit zwei Anfragen nicht beide Buchungen entfernen
  const deleted = db.transaction((tx) => {
    const sameDay = tx
      .select(columns)
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, user.id),
          eq(transactions.bankAccountId, bankAccountId),
          eq(transactions.date, existing.date),
          eq(transactions.amountCents, existing.amountCents)
        )
      )
      .all();
    if (!sameDay.some((other) => isSameBankBooking(existing, other))) return false;

    // Den Saldo liefert die Bank, er bleibt unverändert
    tx.delete(transactions)
      .where(and(eq(transactions.id, id), eq(transactions.userId, user.id)))
      .run();
    return true;
  });
  if (!deleted) return { success: false, error: BANK_DUPLICATE_DELETE_ERROR };

  if (existing.receiptPath) removeReceiptFileFromDisk(user.id, existing.receiptPath);

  safeRevalidatePath("/");
  safeRevalidatePath("/transactions");
  safeRevalidatePath("/banking");

  return { success: true };
}

/**
 * Findet potenzielle Duplikate (gleicher Betrag, gleicher Typ, Datum höchstens 3 Tage auseinander und ähnlicher Text).
 */
export async function findDuplicateTransactionsAction() {
  try {
    const user = await requireUser();

    const userTx = db
      .select({
        id: transactions.id,
        date: transactions.date,
        description: transactions.description,
        merchant: transactions.merchant,
        amountCents: transactions.amountCents,
        type: transactions.type,
        bankAccountId: transactions.bankAccountId,
        bankTransactionId: transactions.bankTransactionId,
        categoryId: transactions.categoryId,
      })
      .from(transactions)
      .where(eq(transactions.userId, user.id))
      .orderBy(transactions.date)
      .all();

    const accounts = db
      .select({ id: bankAccounts.id, name: bankAccounts.accountName })
      .from(bankAccounts)
      .where(eq(bankAccounts.userId, user.id))
      .all();
    const accMap = new Map(accounts.map((a) => [a.id, a.name]));

    const duplicateGroups = findDuplicateGroups(userTx, accMap);

    return {
      success: true,
      groups: duplicateGroups,
      totalDuplicates: duplicateGroups.reduce((sum, g) => sum + g.items.length - 1, 0),
    };
  } catch (err: unknown) {
    return {
      success: false,
      groups: [],
      totalDuplicates: 0,
      error: publicErrorMessage(err, "Fehler beim Suchen von Duplikaten.", "transaction-actions"),
    };
  }
}

const splitItemSchema = z.object({
  categoryId: z.string().min(1, "Bitte eine Kategorie wählen."),
  amountCents: positiveCentsSchema,
  description: z.string().max(200).optional().nullable(),
});

const splitTransactionSchema = z.object({
  transactionId: z.string().min(1, "Transaktions-ID fehlt."),
  splits: z
    .array(splitItemSchema)
    .min(2, "Eine Split-Buchung muss aus mindestens 2 Teilen bestehen."),
});

export async function splitTransactionAction(input: {
  transactionId: string;
  splits: Array<{
    categoryId: string;
    amountCents: number;
    description?: string | null;
  }>;
}) {
  const user = await requireUser();
  const parsed = splitTransactionSchema.safeParse(input);

  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || "Ungültige Split-Eingaben.",
    };
  }

  const { transactionId, splits } = parsed.data;

  if (!userOwnsAllCategories(user.id, splits.map((s) => s.categoryId))) {
    return { success: false, error: "Ungültige Kategorie." };
  }

  const targetTx = db
    .select()
    .from(transactions)
    .where(and(eq(transactions.id, transactionId), eq(transactions.userId, user.id)))
    .get();

  if (!targetTx) {
    return { success: false, error: "Buchung nicht gefunden oder keine Berechtigung." };
  }

  const splitSum = splits.reduce((acc, s) => acc + s.amountCents, 0);
  if (splitSum !== targetTx.amountCents) {
    const diff = (targetTx.amountCents - splitSum) / 100;
    return {
      success: false,
      error: `Die Summe der Split-Posten stimmt nicht mit dem Gesamtbetrag überein (Differenz: ${diff.toFixed(2)} €).`,
    };
  }

  const now = new Date();

  db.transaction((tx) => {
    tx.delete(transactionSplits)
      .where(eq(transactionSplits.transactionId, targetTx.id))
      .run();

    for (const item of splits) {
      tx.insert(transactionSplits)
        .values({
          id: crypto.randomUUID(),
          transactionId: targetTx.id,
          categoryId: item.categoryId,
          amountCents: item.amountCents,
          description: item.description?.trim() || null,
          createdAt: now,
        })
        .run();
    }

    tx.update(transactions)
      .set({
        isSplit: true,
        updatedAt: now,
      })
      .where(eq(transactions.id, targetTx.id))
      .run();
  });

  safeRevalidatePath("/transactions");
  safeRevalidatePath("/");

  return { success: true };
}

export async function unsplitTransactionAction(transactionId: string) {
  const user = await requireUser();

  const targetTx = db
    .select({ id: transactions.id })
    .from(transactions)
    .where(and(eq(transactions.id, transactionId), eq(transactions.userId, user.id)))
    .get();

  if (!targetTx) {
    return { success: false, error: "Buchung nicht gefunden." };
  }

  db.transaction((tx) => {
    tx.delete(transactionSplits)
      .where(eq(transactionSplits.transactionId, targetTx.id))
      .run();

    tx.update(transactions)
      .set({
        isSplit: false,
        updatedAt: new Date(),
      })
      .where(eq(transactions.id, targetTx.id))
      .run();
  });

  safeRevalidatePath("/transactions");
  safeRevalidatePath("/");

  return { success: true };
}

export async function getTransactionSplitsAction(transactionId: string) {
  const user = await requireUser();

  const targetTx = db
    .select({ id: transactions.id })
    .from(transactions)
    .where(and(eq(transactions.id, transactionId), eq(transactions.userId, user.id)))
    .get();

  if (!targetTx) {
    return { success: false, error: "Buchung nicht gefunden.", splits: [] };
  }

  const rows = db
    .select({
      id: transactionSplits.id,
      categoryId: transactionSplits.categoryId,
      categoryName: categories.name,
      categoryColor: categories.color,
      categoryIcon: categories.icon,
      amountCents: transactionSplits.amountCents,
      description: transactionSplits.description,
    })
    .from(transactionSplits)
    .innerJoin(
      categories,
      and(eq(transactionSplits.categoryId, categories.id), eq(categories.userId, user.id))
    )
    .where(eq(transactionSplits.transactionId, targetTx.id))
    .all();

  return { success: true, splits: rows };
}

