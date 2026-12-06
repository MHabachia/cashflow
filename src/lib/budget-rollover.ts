import { db } from "@/lib/db";
import { categories, transactions } from "@/lib/db/schema";
import { and, eq, gte, lt } from "drizzle-orm";
import { loadSplits, summarizeExpenses, toExpenseItems, type ExpenseTotals } from "@/lib/aggregation";
import { monthRange } from "@/lib/date-range";

/**
 * Budget-Übertrag: Mit eingeschaltetem Übertrag gilt im Monat
 * Limit + (Limit − Ausgaben im Vormonat). Ein Rest erhöht, eine Überziehung
 * verringert das verfügbare Budget; es sinkt nicht unter 0. Übertragen wird
 * nur aus dem Vormonat, ältere Reste verfallen. Für den Vormonat gilt das
 * aktuelle Limit, da frühere Limits nicht gespeichert sind.
 */

export interface BudgetAvailability {
  /** verfügbares Budget im Monat (nie negativ) */
  availableCents: number;
  /** Rest (> 0) bzw. Überziehung (< 0) aus dem Vormonat; 0 ohne Übertrag */
  carryOverCents: number;
}

export function budgetAvailability(
  limitCents: number,
  rollover: boolean,
  previousMonthSpentCents: number
): BudgetAvailability {
  if (!rollover) return { availableCents: limitCents, carryOverCents: 0 };
  const carryOverCents = limitCents - Math.max(0, previousMonthSpentCents);
  return { availableCents: Math.max(0, limitCents + carryOverCents), carryOverCents };
}

/** Ausgaben, die auf ein Budget zählen: Gesamtbudget alle, sonst die Kategorie. */
export function budgetSpentCents(totals: ExpenseTotals, categoryId: string | null): number {
  return categoryId
    ? Math.max(0, totals.byCategory[categoryId] ?? 0)
    : Math.max(0, totals.fixedCents + totals.variableCents);
}

/** Vormonat als `YYYY-MM`. */
export function previousMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

/**
 * Ausgaben eines Monats nach denselben Regeln wie Dashboard und Hinweise
 * (Aufteilungen, Erstattungen, ohne Umbuchungen).
 */
export function expenseTotalsForMonth(userId: string, month: string): ExpenseTotals {
  const range = monthRange(month);
  const monthTx = db
    .select({
      id: transactions.id,
      type: transactions.type,
      costType: transactions.costType,
      amountCents: transactions.amountCents,
      categoryId: transactions.categoryId,
      isSplit: transactions.isSplit,
    })
    .from(transactions)
    .where(and(eq(transactions.userId, userId), gte(transactions.date, range.from), lt(transactions.date, range.to)))
    .all();
  const categoryTypes = new Map(
    db
      .select({ id: categories.id, type: categories.type })
      .from(categories)
      .where(eq(categories.userId, userId))
      .all()
      .map((c) => [c.id, c.type] as const)
  );
  return summarizeExpenses(toExpenseItems(monthTx, categoryTypes, loadSplits(monthTx)));
}
