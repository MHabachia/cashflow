import { requireUser } from "@/lib/session";
import { db } from "@/lib/db";
import {
  categories,
  recurringExpenses,
  transactions,
  budgets,
  bankAccounts,
  type RecurringInterval,
} from "@/lib/db/schema";
import { and, eq, desc, asc, gte, count } from "drizzle-orm";
import { loadSplits, sumIncome, summarizeExpenses, toExpenseItems } from "@/lib/aggregation";
import { formatCents, formatDateDE, toLocalISODate } from "@/lib/format";
import { Amount, EmptyHint, Meter } from "@/components/ui/finance";
import { Panel } from "@/components/ui/panel";
import { ForgetDashboardWidgets } from "@/components/dashboard/forget-dashboard-widgets";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { MonthCloseCard } from "@/components/dashboard/month-close-card";
import { getMonthSummary, previousMonthKey } from "@/lib/month-summary";
import { GettingStarted } from "@/components/dashboard/getting-started";
import { recurringPaymentDates, unpaidOccurrences } from "@/lib/forecast";
import { RECURRING_MATCH_WINDOW_DAYS, shiftIsoDate } from "@/lib/recurring-matching";
import { getInboxCount } from "@/lib/inbox";
import { upcomingDeadlines } from "@/lib/contract-deadline";
import {
  budgetAvailability,
  budgetSpentCents,
  expenseTotalsForMonth,
  previousMonth,
} from "@/lib/budget-rollover";
import { ChevronLeft, ChevronRight } from "lucide-react";

const MONTH_NAMES_FULL = [
  "Januar",
  "Februar",
  "März",
  "April",
  "Mai",
  "Juni",
  "Juli",
  "August",
  "September",
  "Oktober",
  "November",
  "Dezember",
];

function getMonthlyEquivalentCents(
  amountCents: number,
  interval: RecurringInterval
): number {
  switch (interval) {
    case "weekly":
      return Math.round((amountCents * 52) / 12);
    case "monthly":
      return amountCents;
    case "quarterly":
      return Math.round(amountCents / 3);
    case "half_yearly":
      return Math.round(amountCents / 6);
    case "yearly":
      return Math.round(amountCents / 12);
  }
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams?: Promise<{ month?: string }>;
}) {
  const user = await requireUser();

  const userCategories = db
    .select()
    .from(categories)
    .where(eq(categories.userId, user.id))
    .all();

  const catMap = Object.fromEntries(userCategories.map((c) => [c.id, c]));

  // Monatsauswahl früh auswerten, um nur den benötigten Zeitraum zu laden
  const nowForWindow = new Date();
  const resolvedParams: { month?: string } = searchParams ? await searchParams : {};
  const requestedMonth = resolvedParams.month;
  const windowAnchor =
    requestedMonth && /^\d{4}-(0[1-9]|1[0-2])$/.test(requestedMonth)
      ? new Date(Number(requestedMonth.slice(0, 4)), Number(requestedMonth.slice(5, 7)) - 1, 1)
      : nowForWindow;
  const earliest = windowAnchor < nowForWindow ? windowAnchor : nowForWindow;
  const windowStartDate = new Date(earliest.getFullYear(), earliest.getMonth() - 11, 1);
  const windowStart = `${windowStartDate.getFullYear()}-${String(windowStartDate.getMonth() + 1).padStart(2, "0")}-01`;

  // Nur die letzten 12 Monate (bzw. ab ausgewähltem Monat) laden statt aller Jahre
  const allTransactions = db
    .select()
    .from(transactions)
    .where(and(eq(transactions.userId, user.id), gte(transactions.date, windowStart)))
    .orderBy(desc(transactions.date), desc(transactions.createdAt))
    .all();
  const totalTransactionCount =
    db
      .select({ value: count() })
      .from(transactions)
      .where(eq(transactions.userId, user.id))
      .get()?.value ?? 0;

  const userBudgets = db
    .select()
    .from(budgets)
    .where(eq(budgets.userId, user.id))
    .all();

  const userFixed = db
    .select()
    .from(recurringExpenses)
    .where(eq(recurringExpenses.userId, user.id))
    .orderBy(asc(recurringExpenses.dayOfMonth))
    .all();

  const userBankAccounts = db
    .select({
      id: bankAccounts.id,
      balanceCents: bankAccounts.balanceCents,
      accountName: bankAccounts.accountName,
      accountType: bankAccounts.accountType,
      ibanMasked: bankAccounts.ibanMasked,
      autoSync: bankAccounts.autoSync,
    })
    .from(bankAccounts)
    .where(eq(bankAccounts.userId, user.id))
    .all();

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const currentMonthPrefix = `${currentYear}-${String(currentMonth).padStart(2, "0")}`;

  // Optionaler Monats-Filter (z. B. ?month=2026-10)
  let selectedYear = currentYear;
  let selectedMonth = currentMonth;

  if (
    resolvedParams.month &&
    /^\d{4}-(0[1-9]|1[0-2])$/.test(resolvedParams.month)
  ) {
    const [y, m] = resolvedParams.month.split("-").map(Number);
    selectedYear = y;
    selectedMonth = m;
  }

  const selectedMonthPrefix = `${selectedYear}-${String(selectedMonth).padStart(2, "0")}`;
  const isCurrentMonth = selectedMonthPrefix === currentMonthPrefix;
  const inboxCount = getInboxCount(user.id);
  const isFutureMonth = selectedMonthPrefix > currentMonthPrefix;

  // Vorheriger und nächster Monat für die Navigation
  const prevDate = new Date(selectedYear, selectedMonth - 2, 1);
  const prevMonthKey = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, "0")}`;

  const nextDate = new Date(selectedYear, selectedMonth, 1);
  const nextMonthKey = `${nextDate.getFullYear()}-${String(nextDate.getMonth() + 1).padStart(2, "0")}`;

  // 1. Ausgaben & Einnahmen des ausgewählten Monats
  const currentMonthTx = allTransactions.filter((t) =>
    t.date.startsWith(selectedMonthPrefix)
  );

  // Gemeinsame Rechenregeln: Umbuchungen neutral, Splits aufgelöst,
  // Erstattungen mindern die Ausgaben ihrer Kategorie (siehe lib/aggregation.ts)
  const categoryTypes = new Map(userCategories.map((c) => [c.id, c.type]));
  const splitMap = loadSplits(allTransactions);
  const monthTotals = summarizeExpenses(toExpenseItems(currentMonthTx, categoryTypes, splitMap));
  const monthFixedExpenses = monthTotals.fixedCents;
  const monthVariableExpenses = monthTotals.variableCents;
  const monthIncome = sumIncome(currentMonthTx, categoryTypes);
  const spentByCategory: Record<string, number> = monthTotals.byCategory;

  // Geplante monatliche Fixeinnahmen & Fixkosten
  let plannedMonthlyIncome = 0;
  let plannedMonthlyFixedExpenses = 0;
  for (const f of userFixed) {
    if (!f.active) continue;
    const eq = getMonthlyEquivalentCents(f.amountCents, f.interval);
    if (f.type === "income") {
      plannedMonthlyIncome += eq;
    } else {
      plannedMonthlyFixedExpenses += eq;
    }
  }

  // In Zukunftsmonaten ohne erfasste Buchungen die bekannten geplanten Fixkosten als Prognose verwenden
  const isFutureForecast = isFutureMonth && currentMonthTx.length === 0;
  const displayFixedExpenses = isFutureForecast
    ? plannedMonthlyFixedExpenses
    : monthFixedExpenses;
  const displayIncome = isFutureForecast
    ? plannedMonthlyIncome
    : monthIncome;
  const displayVariableExpenses = monthVariableExpenses;
  const monthTotalExpenses = displayFixedExpenses + displayVariableExpenses;
  const netCashflow = displayIncome - monthTotalExpenses;

  // Tägliches Restbudget & verbleibende Tage
  const totalDaysInMonth = new Date(selectedYear, selectedMonth, 0).getDate();
  const currentDay = now.getDate();
  const daysRemaining = isCurrentMonth
    ? Math.max(1, totalDaysInMonth - currentDay + 1)
    : totalDaysInMonth;

  // Globales Monatsbudget (falls definiert)
  const globalBudget = userBudgets.find((b) => !b.categoryId);

  // Budget-Übertrag: Ausgaben des Vormonats nur laden, wenn ein Budget ihn nutzt
  const previousMonthTotals = userBudgets.some((b) => b.rollover)
    ? expenseTotalsForMonth(user.id, previousMonth(selectedMonthPrefix))
    : null;
  const availabilityFor = (b: (typeof userBudgets)[number]) =>
    budgetAvailability(
      b.amountCents,
      b.rollover,
      previousMonthTotals ? budgetSpentCents(previousMonthTotals, b.categoryId) : 0
    );

  // Bis Monatsende noch anstehende Fixkosten/-einnahmen (ab heute), damit das
  // Tagesbudget z. B. die Miete am 28. bereits berücksichtigt
  let upcomingFixedExpenseCents = 0;
  let upcomingFixedIncomeCents = 0;
  if (isCurrentMonth) {
    const todayKey = `${currentMonthPrefix}-${String(now.getDate()).padStart(2, "0")}`;
    const monthEndKey = `${currentMonthPrefix}-${String(totalDaysInMonth).padStart(2, "0")}`;
    // Bereits gebuchte oder von der Bank (auch vor dem Fälligkeitstag)
    // abgebuchte Fälligkeiten nicht zusätzlich als anstehend abziehen
    const paymentDates = recurringPaymentDates(
      user.id,
      shiftIsoDate(todayKey, -RECURRING_MATCH_WINDOW_DAYS),
      shiftIsoDate(monthEndKey, RECURRING_MATCH_WINDOW_DAYS)
    );
    for (const f of userFixed) {
      if (!f.active) continue;
      const pending = unpaidOccurrences(f, todayKey, monthEndKey, paymentDates);
      if (f.type === "income") upcomingFixedIncomeCents += pending.length * f.amountCents;
      else upcomingFixedExpenseCents += pending.length * f.amountCents;
    }
  }
  const availableAfterFixedCents = netCashflow - upcomingFixedExpenseCents + upcomingFixedIncomeCents;

  // Tagesbudget: Mit Gesamtbudget dessen Rest, sonst der freie Betrag nach anstehenden Fixkosten
  let dailyBudgetCents: number | null = null;
  if (globalBudget) {
    const rest = availabilityFor(globalBudget).availableCents - monthTotalExpenses - upcomingFixedExpenseCents;
    if (rest > 0) dailyBudgetCents = Math.round(rest / daysRemaining);
  } else if (availableAfterFixedCents > 0 && displayIncome > 0) {
    dailyBudgetCents = Math.round(availableAfterFixedCents / daysRemaining);
  }

  const totalBankBalanceCents = userBankAccounts.reduce(
    (sum, acc) => sum + (acc.balanceCents !== null ? acc.balanceCents : 0),
    0
  );

  // Monatsbudgets
  const budgetStatuses = userBudgets
    .map((b) => {
      const isGlobal = !b.categoryId;
      const cat = b.categoryId ? catMap[b.categoryId] : null;
      const spentCents = isGlobal
        ? monthTotalExpenses
        : spentByCategory[b.categoryId!] || 0;
      const { availableCents, carryOverCents } = availabilityFor(b);
      // Übertrag kann das verfügbare Budget auf 0 senken: dann gilt jede Ausgabe als Überschreitung
      const percent =
        availableCents > 0 ? Math.round((spentCents / availableCents) * 100) : spentCents > 0 ? 100 : 0;

      return {
        id: b.id,
        categoryId: b.categoryId,
        name: isGlobal ? "Gesamtbudget" : cat?.name || "Kategorie",
        color: isGlobal ? "#2563eb" : cat?.color || "#3b82f6",
        icon: isGlobal ? "Wallet" : cat?.icon || "ShoppingCart",
        limitCents: availableCents,
        carryOverCents,
        spentCents,
        percent,
        status:
          percent >= 100 ? "exceeded" : percent >= 80 ? "warning" : "normal",
      };
    })
    .sort((a, b) => b.percent - a.percent);

  const recentTransactions = allTransactions.slice(0, 6);

  const monthLabel = `${MONTH_NAMES_FULL[selectedMonth - 1]} ${selectedYear}`;
  const activeFixed = userFixed.filter((f) => f.active && f.type === "expense");
  // Kündigungsfristen, die in den nächsten 30 Tagen enden
  const dueContracts = upcomingDeadlines(activeFixed, toLocalISODate(now));

  // Hauptzahl: im laufenden Monat der freie Betrag nach anstehenden Fixkosten,
  // sonst die Monatsbilanz
  const hero = (() => {
    if (isCurrentMonth && displayIncome > 0) {
      return { label: "Verfügbar bis Monatsende", cents: availableAfterFixedCents, signed: false };
    }
    if (isCurrentMonth) {
      return { label: "Ausgaben diesen Monat", cents: -monthTotalExpenses, signed: false };
    }
    if (isFutureForecast) {
      return { label: `Geplante Bilanz ${monthLabel}`, cents: netCashflow, signed: true };
    }
    return { label: `Bilanz ${monthLabel}`, cents: netCashflow, signed: true };
  })();

  const amountOf = (tx: (typeof recentTransactions)[number]) =>
    tx.type === "income" ? tx.amountCents : -tx.amountCents;

  return (
    <div className="space-y-4">
      {/* Gespeicherte Widget-Auswahl des alten Dashboards einmalig entfernen */}
      <ForgetDashboardWidgets />

      {/* Monat wechseln */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <div className="flex items-center rounded-md border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
          <Link
            href={`/?month=${prevMonthKey}`}
            className="flex h-9 w-9 items-center justify-center text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
            aria-label="Vorheriger Monat"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </Link>
          <h1 className="min-w-32 px-1 text-center text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {monthLabel}
          </h1>
          <Link
            href={`/?month=${nextMonthKey}`}
            className="flex h-9 w-9 items-center justify-center text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
            aria-label="Nächster Monat"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
        {!isCurrentMonth && (
          <Link href="/" className="text-sm text-brand hover:underline dark:text-brand-light">
            Zum aktuellen Monat
          </Link>
        )}
      </div>

      {isCurrentMonth && new Date().getDate() <= 10 && (() => {
        const summary = getMonthSummary(user.id, previousMonthKey(new Date()));
        return summary.hasData ? <MonthCloseCard summary={summary} /> : null;
      })()}

      <GettingStarted
        hasAccount={userBankAccounts.length > 0}
        hasTransaction={totalTransactionCount > 0}
        hasBudget={userBudgets.length > 0}
      />

      {/* Kennzahlen */}
      <section
        aria-label="Monatszahlen"
        className="grid grid-cols-3 rounded-md border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900 lg:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))]"
      >
        <div className="col-span-3 border-b border-zinc-100 px-4 py-3.5 dark:border-zinc-800 lg:col-span-1 lg:border-b-0 lg:border-r">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">{hero.label}</p>
          <Amount
            cents={hero.cents}
            signed={hero.signed}
            tone={hero.cents < 0 ? "negative" : "neutral"}
            className={cn("block text-figure font-bold", hero.cents >= 0 && "text-brand dark:text-brand-light")}
          />
          {isCurrentMonth && dailyBudgetCents !== null && (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              etwa <Amount cents={dailyBudgetCents} className="text-xs" /> pro Tag · noch {daysRemaining}{" "}
              {daysRemaining === 1 ? "Tag" : "Tage"}
              {upcomingFixedExpenseCents > 0 && (
                <>
                  {" "}· <Amount cents={upcomingFixedExpenseCents} className="text-xs" /> Fixkosten stehen noch an
                </>
              )}
            </p>
          )}
          {isCurrentMonth && displayIncome > 0 && netCashflow < 0 && (
            <p className="text-xs text-red-600 dark:text-red-400">
              Bisher <Amount cents={Math.abs(netCashflow)} className="text-xs text-red-600 dark:text-red-400" /> mehr ausgegeben als eingenommen.
            </p>
          )}
        </div>
        <Figure label={isFutureForecast ? "Einnahmen (geplant)" : "Einnahmen"} cents={displayIncome} />
        <Figure label={isFutureForecast ? "Fixkosten (geplant)" : "Fixkosten"} cents={displayFixedExpenses} />
        <Figure label="Ausgaben" cents={displayVariableExpenses} last />
      </section>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        {/* Handy-Reihenfolge: Zu erledigen, Budgets, Buchungen, Konten */}
        <div className="contents lg:flex lg:flex-col lg:gap-4">
          {(inboxCount > 0 || dueContracts.length > 0) && (
            <Panel title="Zu erledigen" flush className="order-1 lg:hidden">
              <TodoList inboxCount={inboxCount} dueContracts={dueContracts} />
            </Panel>
          )}

          <Panel
            title="Letzte Buchungen"
            action={{ href: "/transactions", label: "Alle Umsätze" }}
            flush
            className="order-3"
          >
            {recentTransactions.length === 0 ? (
              <div className="p-4">
                <EmptyHint action={{ href: "/transactions?quickAdd=1", label: "Erste Buchung erfassen" }}>
                  Noch keine Buchungen.
                </EmptyHint>
              </div>
            ) : (
              <>
                {/* Handy: zweizeilige Liste */}
                <ul className="divide-y divide-zinc-100 dark:divide-zinc-800 sm:hidden">
                  {recentTransactions.map((tx) => (
                    <li key={tx.id} className="flex items-baseline justify-between gap-3 px-4 py-2.5">
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">{tx.description}</span>
                        <span className="block truncate text-xs text-zinc-500 dark:text-zinc-400">
                          {formatDateDE(tx.date)} · {catMap[tx.categoryId]?.name || "Ohne Kategorie"}
                        </span>
                      </span>
                      <Amount cents={amountOf(tx)} signed={tx.type === "income"} className="shrink-0 font-medium" />
                    </li>
                  ))}
                </ul>
                {/* Ab Tablet: Tabelle */}
                <div className="hidden overflow-x-auto sm:block">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs text-zinc-500 dark:text-zinc-400">
                        <th scope="col" className="px-4 py-2 font-medium">Datum</th>
                        <th scope="col" className="px-4 py-2 font-medium">Beschreibung</th>
                        <th scope="col" className="px-4 py-2 font-medium">Kategorie</th>
                        <th scope="col" className="px-4 py-2 text-right font-medium">Betrag</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recentTransactions.map((tx) => (
                        <tr key={tx.id} className="border-t border-zinc-100 dark:border-zinc-800">
                          <td className="whitespace-nowrap px-4 py-2.5 text-zinc-500 tabular-nums dark:text-zinc-400">
                            {formatDateDE(tx.date)}
                          </td>
                          <td className="px-4 py-2.5 font-medium text-zinc-900 dark:text-zinc-100">{tx.description}</td>
                          <td className="px-4 py-2.5 text-zinc-500 dark:text-zinc-400">
                            {catMap[tx.categoryId]?.name || "Ohne Kategorie"}
                          </td>
                          <td className="whitespace-nowrap px-4 py-2.5 text-right">
                            <Amount cents={amountOf(tx)} signed={tx.type === "income"} className="font-medium" />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Panel>
        </div>

        <div className="contents lg:flex lg:flex-col lg:gap-4">
          {(inboxCount > 0 || dueContracts.length > 0) && (
            <Panel title="Zu erledigen" flush className="hidden lg:block">
              <TodoList inboxCount={inboxCount} dueContracts={dueContracts} />
            </Panel>
          )}

          <Panel title="Budgets" action={{ href: "/categories?tab=budgets", label: "Bearbeiten" }} className="order-2">
            {budgetStatuses.length === 0 ? (
              <EmptyHint action={{ href: "/categories?tab=budgets", label: "Erstes Budget anlegen" }}>
                Noch keine Budgets.
              </EmptyHint>
            ) : (
              <ul className="space-y-3">
                {budgetStatuses.map((b) => (
                  <li key={b.id} className="space-y-1">
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="truncate font-medium text-zinc-900 dark:text-zinc-100">{b.name}</span>
                      <span className="shrink-0 text-xs text-zinc-500 tabular-nums dark:text-zinc-400">
                        {b.spentCents > b.limitCents ? (
                          <span className="text-red-600 dark:text-red-400">
                            {formatCents(b.spentCents - b.limitCents)} über {formatCents(b.limitCents)}
                          </span>
                        ) : (
                          <>noch {formatCents(b.limitCents - b.spentCents)} von {formatCents(b.limitCents)}</>
                        )}
                      </span>
                    </div>
                    <Meter
                      percent={b.percent}
                      status={b.status as "normal" | "warning" | "exceeded"}
                      label={`${b.name}: ${b.percent} % genutzt`}
                    />
                    {b.carryOverCents !== 0 && (
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        inkl. Übertrag {b.carryOverCents > 0 ? "+" : "−"}
                        {formatCents(Math.abs(b.carryOverCents))} aus dem Vormonat
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Konten" action={{ href: "/banking", label: "Alle Konten" }} flush className="order-4">
            {userBankAccounts.length === 0 ? (
              <div className="p-4">
                <EmptyHint action={{ href: "/banking", label: "Konto hinzufügen" }}>Noch kein Konto.</EmptyHint>
              </div>
            ) : (
              <table className="w-full text-sm">
                <tbody>
                  {userBankAccounts.slice(0, 6).map((acc) => (
                    <tr key={acc.id} className="border-b border-zinc-100 dark:border-zinc-800">
                      <th scope="row" className="px-4 py-2.5 text-left font-normal text-zinc-600 dark:text-zinc-300">
                        {acc.accountName}
                      </th>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right">
                        {acc.balanceCents !== null ? (
                          <Amount
                            cents={acc.balanceCents}
                            tone={acc.balanceCents < 0 ? "negative" : "neutral"}
                            className="font-medium"
                          />
                        ) : (
                          <span className="text-zinc-400">–</span>
                        )}
                      </td>
                    </tr>
                  ))}
                  <tr>
                    <th scope="row" className="px-4 py-2.5 text-left font-semibold text-zinc-900 dark:text-zinc-100">
                      Gesamt
                    </th>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right">
                      <Amount
                        cents={totalBankBalanceCents}
                        tone={totalBankBalanceCents < 0 ? "negative" : "neutral"}
                        className="font-bold"
                      />
                    </td>
                  </tr>
                </tbody>
              </table>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}

function Figure({ label, cents, last = false }: { label: string; cents: number; last?: boolean }) {
  return (
    <div className={cn("px-4 py-3", !last && "border-r border-zinc-100 dark:border-zinc-800")}>
      <p className="text-xs text-zinc-500 dark:text-zinc-400">{label}</p>
      <Amount cents={cents} className="text-sm font-semibold sm:text-xl" />
    </div>
  );
}

function TodoList({
  inboxCount,
  dueContracts,
}: {
  inboxCount: number;
  dueContracts: { item: { id: string; name: string }; status: { deadline: string } }[];
}) {
  return (
    <ul className="divide-y divide-zinc-100 text-sm dark:divide-zinc-800">
      {inboxCount > 0 && (
        <li>
          <Link
            href="/inbox"
            className="flex min-h-11 items-center justify-between gap-3 px-4 text-zinc-900 hover:bg-zinc-50 dark:text-zinc-100 dark:hover:bg-zinc-800/60"
          >
            {inboxCount === 1 ? "1 Umsatz prüfen" : `${inboxCount} Umsätze prüfen`}
            <ChevronRight className="h-4 w-4 text-zinc-400" aria-hidden="true" />
          </Link>
        </li>
      )}
      {dueContracts.map(({ item, status }) => (
        <li key={item.id}>
          <Link
            href="/recurring"
            className="flex min-h-11 items-center justify-between gap-3 px-4 text-zinc-900 hover:bg-zinc-50 dark:text-zinc-100 dark:hover:bg-zinc-800/60"
          >
            <span className="min-w-0 truncate">{item.name} kündigen</span>
            <span className="shrink-0 text-xs text-zinc-500 tabular-nums dark:text-zinc-400">
              bis {formatDateDE(status.deadline)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
