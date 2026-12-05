import { db } from "@/lib/db";
import { categories, transactions } from "@/lib/db/schema";
import { and, desc, eq, gte, lt } from "drizzle-orm";
import { escapeCsvField } from "@/lib/format";
import { yearRange } from "@/lib/date-range";
import { loadSplits, isRefund, toExpenseItems } from "@/lib/aggregation";

/**
 * CSV-Exporte der Buchungen. Rechenregeln wie in aggregation.ts, damit die
 * Datei zu Dashboard und Jahresbericht passt:
 * - Aufgeteilte Buchungen erscheinen mit ihren Teilposten.
 * - Umbuchungen tragen die Kostenart „Umbuchung“ und fehlen in der
 *   Kategorie-Auswertung.
 * - Erstattungen mindern die Ausgaben ihrer Kategorie.
 */

/** Gültiges Jahr aus `?year=` oder `null`; `undefined`, wenn keins angegeben ist. */
export function parseExportYear(value: string | null): number | null | undefined {
  if (value === null || value === "") return undefined;
  if (!/^\d{4}$/.test(value)) return null;
  const year = Number(value);
  return year >= 1000 && year <= 9998 ? year : null;
}

/** Betrag in Euro mit Komma. Nicht über escapeCsvField: Ein Minus ist hier keine Formel. */
function euro(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}

function loadExportData(userId: string, year: number | undefined) {
  const userCategories = db
    .select({ id: categories.id, name: categories.name, type: categories.type })
    .from(categories)
    .where(eq(categories.userId, userId))
    .all();

  const conditions = [eq(transactions.userId, userId)];
  if (year !== undefined) {
    const range = yearRange(year);
    conditions.push(gte(transactions.date, range.from), lt(transactions.date, range.to));
  }
  const rows = db
    .select()
    .from(transactions)
    .where(and(...conditions))
    .orderBy(desc(transactions.date), desc(transactions.createdAt))
    .all();

  return {
    rows,
    names: new Map(userCategories.map((c) => [c.id, c.name])),
    categoryTypes: new Map(userCategories.map((c) => [c.id, c.type])),
    splits: loadSplits(rows),
  };
}

/** Summe je Kategorie, z. B. für die Steuererklärung. */
export function buildCategoryTotalsCsv(userId: string, year?: number): string {
  const { rows, names, categoryTypes, splits } = loadExportData(userId, year);
  const totals = new Map<string, { name: string; type: string; cents: number; count: number }>();
  const add = (type: "Einnahme" | "Ausgabe", categoryId: string, cents: number) => {
    const key = `${type}:${categoryId}`;
    const entry = totals.get(key) ?? { name: names.get(categoryId) || "Sonstiges", type, cents: 0, count: 0 };
    entry.cents += cents;
    entry.count += 1;
    totals.set(key, entry);
  };

  for (const item of toExpenseItems(rows, categoryTypes, splits)) {
    add("Ausgabe", item.categoryId, item.amountCents);
  }
  // Einnahmen wie sumIncome in aggregation.ts, nur je Kategorie
  for (const r of rows) {
    if (r.type === "income" && r.costType !== "transfer" && !isRefund(r, categoryTypes)) {
      add("Einnahme", r.categoryId, r.amountCents);
    }
  }

  const lines = [...totals.values()]
    .sort((a, b) => a.type.localeCompare(b.type) || b.cents - a.cents)
    .map((t) => [escapeCsvField(t.type), escapeCsvField(t.name), euro(t.cents), String(t.count)].join(";"));

  return "﻿" + [["Typ", "Kategorie", "Summe_EUR", "Anzahl"].join(";"), ...lines].join("\r\n");
}

const COST_TYPE_LABELS = { fixed: "Fixkosten", variable: "Variabel", transfer: "Umbuchung" } as const;

/** Alle Buchungen; aufgeteilte Buchungen als einzelne Teilposten. */
export function buildTransactionsCsv(userId: string, options: { year?: number; categoryId?: string | null } = {}): string {
  const { rows, names, splits } = loadExportData(userId, options.year);
  const header = ["Datum", "Betrag_EUR", "Typ", "Kostenart", "Kategorie", "Beschreibung", "Zahlungsart"].join(";");

  const lines: string[] = [];
  for (const r of rows) {
    const parts = r.isSplit ? splits.get(r.id) : undefined;
    const entries =
      parts && parts.length > 0
        ? parts.map((p) => ({ categoryId: p.categoryId, amountCents: p.amountCents }))
        : [{ categoryId: r.categoryId, amountCents: r.amountCents }];
    for (const e of entries) {
      if (options.categoryId && e.categoryId !== options.categoryId) continue;
      lines.push(
        [
          escapeCsvField(r.date),
          euro(e.amountCents),
          escapeCsvField(r.type === "income" ? "Einnahme" : "Ausgabe"),
          escapeCsvField(COST_TYPE_LABELS[r.costType] ?? "Variabel"),
          escapeCsvField(names.get(e.categoryId) || "Sonstiges"),
          escapeCsvField(r.description),
          escapeCsvField(r.paymentMethod),
        ].join(";")
      );
    }
  }
  return "﻿" + [header, ...lines].join("\r\n");
}
