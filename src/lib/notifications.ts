import { db } from "@/lib/db";
import {
  budgets,
  categories,
  connectedBanks,
  notificationLog,
  notificationSettings,
  pushSubscriptions,
  recurringExpenses,
  transactions,
} from "@/lib/db/schema";
import { sendWebPush, type PushSendResult } from "@/lib/push/web-push";
import { formatCents, toLocalISODate, shiftedLocalISODate } from "@/lib/format";
import { and, eq, gte, isNotNull, lt, sql } from "drizzle-orm";
import { upcomingDeadlines } from "@/lib/contract-deadline";
import { budgetAvailability, budgetSpentCents, expenseTotalsForMonth, previousMonth } from "@/lib/budget-rollover";

/**
 * Push-Benachrichtigungen: Versand an alle Geräte eines Benutzers und
 * periodische Prüfungen (Budgets, Bank-Zustimmungen, hohe Abbuchungen,
 * offene Umsätze zur Prüfung, Kündigungsfristen). Jede Meldung wird über einen dedupe-Schlüssel
 * höchstens einmal zugestellt; erreicht sie kein Gerät, versucht es der nächste Lauf erneut.
 */

export interface NotificationPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

export interface UserNotificationSettings {
  budgetAlerts: boolean;
  consentAlerts: boolean;
  largeTxAlerts: boolean;
  largeTxThresholdCents: number;
  inboxAlerts: boolean;
}

export const DEFAULT_NOTIFICATION_SETTINGS: UserNotificationSettings = {
  budgetAlerts: true,
  consentAlerts: true,
  largeTxAlerts: true,
  largeTxThresholdCents: 50000,
  inboxAlerts: true,
};

export function getNotificationSettings(userId: string): UserNotificationSettings {
  const row = db
    .select()
    .from(notificationSettings)
    .where(eq(notificationSettings.userId, userId))
    .get();
  if (!row) return { ...DEFAULT_NOTIFICATION_SETTINGS };
  return {
    budgetAlerts: row.budgetAlerts,
    consentAlerts: row.consentAlerts,
    largeTxAlerts: row.largeTxAlerts,
    largeTxThresholdCents: row.largeTxThresholdCents,
    inboxAlerts: row.inboxAlerts,
  };
}

/** Markiert einen dedupe-Schlüssel; false, wenn er schon vergeben war. */
function claimDedupeKey(userId: string, key: string): boolean {
  const res = db
    .insert(notificationLog)
    .values({ userId, dedupeKey: key.slice(0, 200), createdAt: new Date() })
    .onConflictDoNothing()
    .run();
  return res.changes === 1;
}

/** Gibt einen Schlüssel wieder frei, damit der nächste Lauf die Meldung erneut versucht. */
function releaseDedupeKey(userId: string, key: string): void {
  db.delete(notificationLog)
    .where(and(eq(notificationLog.userId, userId), eq(notificationLog.dedupeKey, key.slice(0, 200))))
    .run();
}

export type Sender = typeof sendWebPush;

/**
 * Sendet eine Benachrichtigung an alle Geräte des Benutzers.
 * Mit `dedupeKey` wird dieselbe Meldung nur einmal zugestellt. Der Schlüssel
 * wird vor dem Senden belegt, damit parallele Läufe nichts doppelt schicken,
 * und wieder freigegeben, wenn kein Gerät erreicht wurde.
 * Gibt die Anzahl erfolgreich zugestellter Geräte zurück.
 */
export async function notifyUser(
  userId: string,
  payload: NotificationPayload,
  options: { dedupeKey?: string; sender?: Sender } = {}
): Promise<number> {
  const subs = db
    .select()
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, userId))
    .all();
  if (subs.length === 0) return 0;
  if (options.dedupeKey && !claimDedupeKey(userId, options.dedupeKey)) return 0;

  const send = options.sender ?? sendWebPush;
  let delivered = 0;
  for (const sub of subs) {
    let result: PushSendResult;
    try {
      result = await send(
        { endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth },
        { ...payload, url: payload.url ?? "/" },
        { topic: payload.tag }
      );
    } catch (err) {
      // z. B. unbrauchbare Schlüssel eines Geräts: Die übrigen Geräte trotzdem beliefern
      console.warn("[Push] Versand fehlgeschlagen:", err);
      result = "failed";
    }
    if (result === "sent") delivered++;
    if (result === "gone") {
      db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, sub.id)).run();
    }
  }
  if (delivered === 0 && options.dedupeKey) releaseDedupeKey(userId, options.dedupeKey);
  return delivered;
}

function monthPrefix(now: Date) {
  return toLocalISODate(now).slice(0, 7);
}

/**
 * Budget zu 80 % bzw. 100 % ausgeschöpft (einmal pro Monat und Stufe).
 * Mit Übertrag zählt das verfügbare Budget (Limit + Rest/Überziehung des Vormonats).
 */
async function checkBudgets(userId: string, now: Date, sender?: Sender) {
  const month = monthPrefix(now);
  const userBudgets = db
    .select({
      id: budgets.id,
      categoryId: budgets.categoryId,
      amountCents: budgets.amountCents,
      rollover: budgets.rollover,
      categoryName: categories.name,
    })
    .from(budgets)
    .leftJoin(categories, and(eq(budgets.categoryId, categories.id), eq(categories.userId, userId)))
    .where(eq(budgets.userId, userId))
    .all();
  if (userBudgets.length === 0) return;

  // Ausgaben nach denselben Regeln wie im Dashboard (Splits, Erstattungen)
  const expenseTotals = expenseTotalsForMonth(userId, month);
  const previousTotals = userBudgets.some((b) => b.rollover)
    ? expenseTotalsForMonth(userId, previousMonth(month))
    : null;

  for (const b of userBudgets) {
    if (b.amountCents <= 0) continue;
    const spent = budgetSpentCents(expenseTotals, b.categoryId);
    const { availableCents } = budgetAvailability(
      b.amountCents,
      b.rollover,
      previousTotals ? budgetSpentCents(previousTotals, b.categoryId) : 0
    );
    // Übertrag kann das verfügbare Budget auf 0 senken: dann gilt jede Ausgabe als Überschreitung
    const ratio = availableCents > 0 ? spent / availableCents : spent > 0 ? 1 : 0;
    const label = b.categoryName ?? "Gesamtbudget";
    if (ratio >= 1) {
      await notifyUser(
        userId,
        {
          title: `Budget überschritten: ${label}`,
          body: `${formatCents(spent)} von ${formatCents(availableCents)} ausgegeben.`,
          url: "/",
          tag: `budget-${b.id}`,
        },
        { dedupeKey: `budget:${b.id}:${month}:100`, sender }
      );
    } else if (ratio >= 0.8) {
      await notifyUser(
        userId,
        {
          title: `Budget fast aufgebraucht: ${label}`,
          body: `${Math.round(ratio * 100)} % genutzt (${formatCents(spent)} von ${formatCents(availableCents)}).`,
          url: "/",
          tag: `budget-${b.id}`,
        },
        { dedupeKey: `budget:${b.id}:${month}:80`, sender }
      );
    }
  }
}

/** Bank-Zustimmung läuft in ≤ 7 Tagen ab oder ist abgelaufen. */
async function checkConsents(userId: string, now: Date, sender?: Sender) {
  const soon = shiftedLocalISODate(7, now);
  const banks = db
    .select()
    .from(connectedBanks)
    .where(and(eq(connectedBanks.userId, userId), lt(connectedBanks.consentExpiresAt, soon)))
    .all();
  for (const bank of banks) {
    const expired = bank.status === "expired" || bank.consentExpiresAt < toLocalISODate(now);
    await notifyUser(
      userId,
      {
        title: expired ? `${bank.institutionName}: Zugriff abgelaufen` : `${bank.institutionName}: Zugriff läuft ab`,
        body: expired
          ? "Bitte verbinde die Bank neu, damit Umsätze wieder abgerufen werden."
          : "Die Freigabe für den Kontoabruf endet in wenigen Tagen. Jetzt erneuern?",
        url: "/banking",
        tag: `consent-${bank.id}`,
      },
      { dedupeKey: `consent:${bank.id}:${bank.consentExpiresAt}:${expired ? "expired" : "soon"}`, sender }
    );
  }
}

/** Hohe Abbuchungen aus Bank-Sync/Import der letzten 3 Tage. */
async function checkLargeTransactions(userId: string, thresholdCents: number, now: Date, sender?: Sender) {
  const since = new Date(now.getTime() - 3 * 86400000);
  const large = db
    .select()
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.type, "expense"),
        isNotNull(transactions.bankTransactionId),
        gte(transactions.amountCents, thresholdCents),
        gte(transactions.createdAt, since)
      )
    )
    .all();
  for (const tx of large) {
    await notifyUser(
      userId,
      {
        title: `Hohe Abbuchung: ${formatCents(tx.amountCents)}`,
        body: `${tx.merchant || tx.description} am ${tx.date.split("-").reverse().join(".")}`,
        url: "/transactions",
        tag: `tx-${tx.id}`,
      },
      { dedupeKey: `largetx:${tx.id}`, sender }
    );
  }
}

/**
 * Kündigungsfrist eines Abos/Vertrags endet in ≤ 30 Tagen. Genau eine
 * Nachricht je Frist; nach einer automatischen Verlängerung gilt die neue Frist.
 */
async function checkContractDeadlines(userId: string, now: Date, sender?: Sender) {
  const items = db
    .select()
    .from(recurringExpenses)
    .where(
      and(
        eq(recurringExpenses.userId, userId),
        eq(recurringExpenses.active, true),
        eq(recurringExpenses.type, "expense"),
        isNotNull(recurringExpenses.contractEndDate)
      )
    )
    .all();
  for (const { item, status } of upcomingDeadlines(items, toLocalISODate(now))) {
    const deadline = status.deadline.split("-").reverse().join(".");
    await notifyUser(
      userId,
      {
        title: `${item.name}: kündbar bis ${deadline}`,
        body:
          status.daysLeft === 0
            ? "Heute ist der letzte Tag für die Kündigung."
            : `Noch ${status.daysLeft} ${status.daysLeft === 1 ? "Tag" : "Tage"}, danach verlängert sich der Vertrag${
                item.renewalMonths ? ` um ${item.renewalMonths} ${item.renewalMonths === 1 ? "Monat" : "Monate"}` : ""
              }.`,
        url: "/recurring",
        tag: `contract-${item.id}`,
      },
      { dedupeKey: `contract:${item.id}:${status.deadline}`, sender }
    );
  }
}

/** Einmal täglich: Hinweis auf offene Umsätze zur Prüfung. */
async function checkInbox(userId: string, now: Date, sender?: Sender) {
  const pending =
    db
      .select({ value: sql<number>`count(*)` })
      .from(transactions)
      .where(and(eq(transactions.userId, userId), eq(transactions.reviewStatus, "pending")))
      .get()?.value ?? 0;
  if (pending === 0) return;
  await notifyUser(
    userId,
    {
      title: `${pending} neue Umsätze zu prüfen`,
      body: "Bestätige die automatische Kategorisierung mit einem Tipp.",
      url: "/inbox",
      tag: "inbox",
    },
    { dedupeKey: `inbox:${toLocalISODate(now)}`, sender }
  );
}

/** Führt alle Prüfungen für alle Benutzer mit Push-Abonnement aus. */
export async function runNotificationChecks(options: { now?: Date; sender?: Sender } = {}) {
  const now = options.now ?? new Date();
  const userIds = Array.from(
    new Set(
      db
        .select({ userId: pushSubscriptions.userId })
        .from(pushSubscriptions)
        .all()
        .map((r) => r.userId)
    )
  );

  for (const userId of userIds) {
    const settings = getNotificationSettings(userId);
    try {
      if (settings.budgetAlerts) await checkBudgets(userId, now, options.sender);
      if (settings.consentAlerts) await checkConsents(userId, now, options.sender);
      if (settings.largeTxAlerts)
        await checkLargeTransactions(userId, settings.largeTxThresholdCents, now, options.sender);
      if (settings.inboxAlerts) await checkInbox(userId, now, options.sender);
      // Ohne eigenen Schalter: Kündigungsfristen sind selten und zeitkritisch
      await checkContractDeadlines(userId, now, options.sender);
    } catch (err) {
      console.warn(`[Benachrichtigungen] Prüfung für Benutzer fehlgeschlagen:`, err);
    }
  }

  // Alte dedupe-Einträge (> 400 Tage) entfernen
  const cutoff = new Date(now.getTime() - 400 * 86400000);
  db.delete(notificationLog).where(lt(notificationLog.createdAt, cutoff)).run();
  return userIds.length;
}

