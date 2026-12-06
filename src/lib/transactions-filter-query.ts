import type { TransactionListFilter } from "@/lib/transactions-list";

/**
 * Filter der Umsatzliste als Abfrage für die Adresse, ohne Datenbank-Import
 * (auch in der Oberfläche nutzbar). Nur bekannte Filter, Standardwerte fallen weg.
 * Der aktuelle Monat wird weggelassen, damit eine gespeicherte Ansicht auch
 * im nächsten Monat den jeweils aktuellen Monat zeigt.
 */
export function serializeListFilter(filter: TransactionListFilter, currentMonth: string): string {
  const params = new URLSearchParams();
  if (filter.month !== currentMonth) params.set("month", filter.month);
  if (filter.search.trim()) params.set("q", filter.search.trim());
  if (filter.categoryId !== "all") params.set("category", filter.categoryId);
  if (filter.costType !== "all") params.set("costType", filter.costType);
  if (filter.bankAccountId !== "all") params.set("bankAccountId", filter.bankAccountId);
  return params.toString();
}
