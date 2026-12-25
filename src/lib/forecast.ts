import { db } from "@/lib/db";
import {
  bankAccounts,
  balanceSnapshots,
  recurringExpenses,
  transactions,
  user as userTable,
  type RecurringInterval,
} from "@/lib/db/schema";
import { addIntervalToDate } from "@/lib/recurring-processor";
import { and, asc, eq, gte, isNotNull, lt, lte, sql } from "drizzle-orm";
import { matchWindowDays, RECURRING_MATCH_WINDOW_DAYS, shiftIsoDate } from "@/lib/recurring-matching";

/**
 * Liquiditätsprognose bis Monatsende und Nettovermögen über die Zeit.
 */

const LIQUID_TYPES = new Set(["checking", "cash", "paypal", "credit_card"]);
const VARIABLE_LOOKBACK_DAYS = 90;

export interface UpcomingItem {
  name: string;
  date: string;
  amountCents: number;
  type: "expense" | "income";
}

export interface LiquidityForecast {
  hasAccounts: boolean;
  startBalanceCents: number;
  upcomingExpenseCents: number;
  upcomingIncomeCents: number;
  expectedVariableCents: number;
  averageDailyVariableCents: number;
  remainingDays: number;
  projectedEndBalanceCents: number;
  monthEnd: string;
  upcoming: UpcomingItem[];
}

function isoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function shiftDays(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return isoDate(new Date(y, m - 1, d + days));
}

/** Obergrenze beim Vorspulen alter Fälligkeiten (≈ 38 Jahre wöchentlich). */
const MAX_SKIPPED_OCCURRENCES = 2000;
/** Höchstzahl gelieferter Fälligkeiten in einem Zeitraum. */
const MAX_RETURNED_OCCURRENCES = 60;

/** Alle Fälligkeiten eines Postens zwischen `from` und `to` (inklusive). */
export function occurrencesBetween(
  nextDueDate: string,
  interval: RecurringInterval,
  dayOfMonth: number,
  from: string,
  to: string,
  endDate?: string | null
): string[] {
  // Fälligkeiten vor `from` überspringen, ohne sie mitzuzählen: Manuelle Posten
  // (ohne automatisches Buchen) behalten ein altes nextDueDate und fielen sonst
  // nach 60 Terminen aus Prognose und Kalender
  let due = nextDueDate;
  for (let i = 0; i < MAX_SKIPPED_OCCURRENCES && due < from; i++) {
    due = addIntervalToDate(due, interval, dayOfMonth);
  }
  const dates: string[] = [];
  for (let i = 0; i < MAX_RETURNED_OCCURRENCES && due <= to; i++) {
    if (endDate && due > endDate) break;
    if (due >= from) dates.push(due);
    due = addIntervalToDate(due, interval, dayOfMonth);
  }
  return dates;
}

/**
 * Daten aller Buchungen, die den Fixkosten des Benutzers zugeordnet sind
 * (automatisch gebucht oder von der Bank abgeglichen), je Fixkosten-ID.
 */
export function recurringPaymentDates(userId: string, from: string, to: string): Map<string, string[]> {
  const rows = db
    .select({ recurringId: transactions.recurringId, date: transactions.date })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        isNotNull(transactions.recurringId),
        gte(transactions.date, from),
        lte(transactions.date, to)
      )
    )
    .all();
  const byRecurring = new Map<string, string[]>();
  for (const row of rows) {
    if (!row.recurringId) continue;
    const list = byRecurring.get(row.recurringId) ?? [];
    list.push(row.date);
    byRecurring.set(row.recurringId, list);
  }
  return byRecurring;
}

/**
 * Fälligkeiten, für die noch keine zugeordnete Buchung im Abgleichfenster
 * existiert. Bucht die Bank z. B. die Miete zwei Tage vor Fälligkeit ab,
 * zählt sie nicht zusätzlich als „anstehend“.
 */
export function unpaidOccurrences(
  item: {
    id: string;
    nextDueDate: string;
    interval: RecurringInterval;
    dayOfMonth: number;
    endDate?: string | null;
  },
  from: string,
  to: string,
  paymentDates: Map<string, string[]>
): string[] {
  const paid = paymentDates.get(item.id) ?? [];
  const window = matchWindowDays(item.interval);
  return occurrencesBetween(item.nextDueDate, item.interval, item.dayOfMonth, from, to, item.endDate).filter(
    (due) => !paid.some((date) => date >= shiftIsoDate(due, -window) && date <= shiftIsoDate(due, window))
  );
}

/** Saldo der liquiden Konten (Giro, Bargeld, PayPal, Kreditkarte) mit bekanntem Saldo. */
function liquidStartBalance(userId: string): { hasAccounts: boolean; startBalanceCents: number } {
  const accounts = db
    .select({ type: bankAccounts.accountType, balance: bankAccounts.balanceCents })
    .from(bankAccounts)
    .where(eq(bankAccounts.userId, userId))
    .all()
    .filter((a) => LIQUID_TYPES.has(a.type) && a.balance !== null);
  return {
    hasAccounts: accounts.length > 0,
    startBalanceCents: accounts.reduce((sum, a) => sum + (a.balance ?? 0), 0),
  };
}

/** Noch nicht bezahlte Fixkosten und Fixeinnahmen zwischen `from` und `to`, nach Datum sortiert. */
function upcomingFixedItems(userId: string, from: string, to: string): UpcomingItem[] {
  const recurring = db
    .select()
    .from(recurringExpenses)
    .where(and(eq(recurringExpenses.userId, userId), eq(recurringExpenses.active, true)))
    .all();

  // Größtes Abgleichfenster, damit auch Zahlungen kurz vor `from` zählen
  const paymentDates = recurringPaymentDates(
    userId,
    shiftDays(from, -RECURRING_MATCH_WINDOW_DAYS),
    shiftDays(to, RECURRING_MATCH_WINDOW_DAYS)
  );
  const upcoming: UpcomingItem[] = [];
  for (const r of recurring) {
    for (const date of unpaidOccurrences(r, from, to, paymentDates)) {
      upcoming.push({ name: r.name, date, amountCents: r.amountCents, type: r.type });
    }
  }
  return upcoming.sort((a, b) => a.date.localeCompare(b.date));
}

/** Tagesdurchschnitt der variablen Ausgaben der letzten 90 Tage vor `today`. */
function averageDailyVariable(userId: string, today: string): number {
  const lookbackStart = shiftDays(today, -VARIABLE_LOOKBACK_DAYS);
  const variable = db
    .select({ total: sql<number>`coalesce(sum(${transactions.amountCents}), 0)` })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.type, "expense"),
        eq(transactions.costType, "variable"),
        gte(transactions.date, lookbackStart),
        lt(transactions.date, today)
      )
    )
    .get();
  return Math.round((variable?.total ?? 0) / VARIABLE_LOOKBACK_DAYS);
}

function sumByType(items: UpcomingItem[], type: UpcomingItem["type"]): number {
  return items.filter((u) => u.type === type).reduce((s, u) => s + u.amountCents, 0);
}

export function computeLiquidityForecast(userId: string, now: Date = new Date()): LiquidityForecast {
  const today = isoDate(now);
  const monthEnd = isoDate(new Date(now.getFullYear(), now.getMonth() + 1, 0));
  const remainingDays = Number(monthEnd.slice(8, 10)) - Number(today.slice(8, 10)) + 1;

  const { hasAccounts, startBalanceCents } = liquidStartBalance(userId);
  const upcoming = upcomingFixedItems(userId, today, monthEnd);
  const upcomingExpenseCents = sumByType(upcoming, "expense");
  const upcomingIncomeCents = sumByType(upcoming, "income");
  const averageDailyVariableCents = averageDailyVariable(userId, today);
  const expectedVariableCents = averageDailyVariableCents * remainingDays;

  return {
    hasAccounts,
    startBalanceCents,
    upcomingExpenseCents,
    upcomingIncomeCents,
    expectedVariableCents,
    averageDailyVariableCents,
    remainingDays,
    projectedEndBalanceCents:
      startBalanceCents - upcomingExpenseCents + upcomingIncomeCents - expectedVariableCents,
    monthEnd,
    upcoming,
  };
}

/** Zulässige Zeiträume der Mehrmonatsprognose (Monate) */
export const FORECAST_HORIZONS = [3, 6, 12] as const;
export type ForecastHorizon = (typeof FORECAST_HORIZONS)[number];
export const DEFAULT_FORECAST_HORIZON: ForecastHorizon = 6;

export function parseForecastHorizon(value: string | string[] | undefined): ForecastHorizon {
  const n = Number(Array.isArray(value) ? value[0] : value);
  return (FORECAST_HORIZONS as readonly number[]).includes(n) ? (n as ForecastHorizon) : DEFAULT_FORECAST_HORIZON;
}

export interface MonthForecast {
  /** YYYY-MM */
  month: string;
  /** im ersten Monat nur die Resttage ab heute */
  days: number;
  incomeCents: number;
  fixedExpenseCents: number;
  variableExpenseCents: number;
  endBalanceCents: number;
}

export interface MultiMonthForecast {
  hasAccounts: boolean;
  startBalanceCents: number;
  averageDailyVariableCents: number;
  months: MonthForecast[];
  lowestEndBalanceCents: number;
  /** erster Monat mit negativem Saldo am Monatsende, sonst null */
  firstNegativeMonth: string | null;
}

/**
 * Prognose über mehrere Monate: je Monat Fixeinnahmen, Fixkosten (echte
 * Termine), variable Ausgaben als 90-Tage-Durchschnitt × Tage und der
 * fortgeschriebene Saldo. Der erste Monat entspricht computeLiquidityForecast.
 */
export function computeMultiMonthForecast(
  userId: string,
  monthCount: number,
  now: Date = new Date()
): MultiMonthForecast {
  const today = isoDate(now);
  const horizonEnd = isoDate(new Date(now.getFullYear(), now.getMonth() + monthCount, 0));
  const { hasAccounts, startBalanceCents } = liquidStartBalance(userId);
  const upcoming = upcomingFixedItems(userId, today, horizonEnd);
  const averageDailyVariableCents = averageDailyVariable(userId, today);

  const months: MonthForecast[] = [];
  let balance = startBalanceCents;
  for (let i = 0; i < monthCount; i++) {
    const first = new Date(now.getFullYear(), now.getMonth() + i, 1);
    const month = isoDate(first).slice(0, 7);
    const from = i === 0 ? today : isoDate(first);
    const to = isoDate(new Date(first.getFullYear(), first.getMonth() + 1, 0));
    const days = Number(to.slice(8, 10)) - Number(from.slice(8, 10)) + 1;
    const inMonth = upcoming.filter((u) => u.date >= from && u.date <= to);
    const incomeCents = sumByType(inMonth, "income");
    const fixedExpenseCents = sumByType(inMonth, "expense");
    const variableExpenseCents = averageDailyVariableCents * days;
    balance += incomeCents - fixedExpenseCents - variableExpenseCents;
    months.push({ month, days, incomeCents, fixedExpenseCents, variableExpenseCents, endBalanceCents: balance });
  }

  return {
    hasAccounts,
    startBalanceCents,
    averageDailyVariableCents,
    months,
    lowestEndBalanceCents: months.reduce((min, m) => Math.min(min, m.endBalanceCents), startBalanceCents),
    firstNegativeMonth: months.find((m) => m.endBalanceCents < 0)?.month ?? null,
  };
}

// ---------------- Nettovermögen ----------------

export interface BalanceBreakdown {
  liquidCents: number;
  savingsCents: number;
  debtCents: number;
  netWorthCents: number;
}

export function computeBalanceBreakdown(userId: string): BalanceBreakdown {
  const accounts = db
    .select({ type: bankAccounts.accountType, balance: bankAccounts.balanceCents })
    .from(bankAccounts)
    .where(eq(bankAccounts.userId, userId))
    .all();

  let liquidCents = 0;
  let savingsCents = 0;
  let debtCents = 0;
  for (const a of accounts) {
    const bal = a.balance ?? 0;
    if (bal < 0) debtCents += -bal;
    else if (a.type === "savings") savingsCents += bal;
    else liquidCents += bal;
  }
  return { liquidCents, savingsCents, debtCents, netWorthCents: liquidCents + savingsCents - debtCents };
}

/** Speichert den heutigen Vermögensstand (einmal pro Tag, letzter Stand gewinnt). */
export function snapshotBalances(userId: string, date: string = isoDate(new Date())): BalanceBreakdown {
  const b = computeBalanceBreakdown(userId);
  db.insert(balanceSnapshots)
    .values({ userId, date, ...b })
    .onConflictDoUpdate({
      target: [balanceSnapshots.userId, balanceSnapshots.date],
      set: { ...b },
    })
    .run();
  return b;
}

/** Ein Fehler bei einem Benutzer wird protokolliert und hält die übrigen nicht auf. */
export function snapshotAllUsers(): number {
  const users = db.select({ id: userTable.id }).from(userTable).all();
  for (const u of users) {
    try {
      const hasAccounts = db
        .select({ id: bankAccounts.id })
        .from(bankAccounts)
        .where(eq(bankAccounts.userId, u.id))
        .get();
      if (hasAccounts) snapshotBalances(u.id);
    } catch (err) {
      console.error(`[Wartung] Saldenverlauf für Benutzer ${u.id} nicht gespeichert:`, err);
    }
  }
  return users.length;
}

export function getNetWorthHistory(userId: string, days = 365) {
  const since = isoDate(new Date(Date.now() - days * 86400000));
  return db
    .select()
    .from(balanceSnapshots)
    .where(and(eq(balanceSnapshots.userId, userId), gte(balanceSnapshots.date, since)))
    .orderBy(asc(balanceSnapshots.date))
    .all();
}
