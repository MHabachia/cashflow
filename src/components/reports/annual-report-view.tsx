"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatCents } from "@/lib/format";
import { Panel } from "@/components/ui/panel";
import type { AnnualReportData } from "@/lib/reports";
import { Download } from "lucide-react";
import { cn } from "@/lib/utils";

export function AnnualReportView({
  data,
}: {
  data: AnnualReportData;
}) {
  const router = useRouter();
  const [selectedYear, setSelectedYear] = useState(data.year);

  const handleYearChange = (year: number) => {
    setSelectedYear(year);
    router.push(`/reports?year=${year}`);
  };

  const isNetPositive = data.netSavingsCents >= 0;

  return (
    <div className="space-y-4 max-w-5xl mx-auto pb-8">
      {/* Header & Year Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-base font-semibold text-zinc-900 dark:text-zinc-50">
            Jahresbericht
          </h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Jahresbilanz, Sparquote und Kategorien für {data.year}
          </p>
        </div>

        {/* Jahr-Auswahl Pills & CSV-Export */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1 p-1 bg-zinc-100 dark:bg-zinc-800/80 rounded-xl">
            {data.availableYears.map((y) => (
              <button
                key={y}
                type="button"
                onClick={() => handleYearChange(y)}
                className={cn(
                  "px-3 py-1.5 rounded-lg text-xs font-semibold transition",
                  y === data.year
                    ? "bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white"
                    : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
                )}
              >
                {y}
              </button>
            ))}
          </div>

          <a
            href={`/api/csv/export?year=${data.year}`}
            download
            className="px-3.5 py-2 rounded-lg bg-brand text-white hover:opacity-90 font-semibold text-xs flex items-center gap-1.5 transition"
            title="Alle Buchungen des Jahres als CSV (z. B. für Excel)"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Buchungen {data.year}</span>
          </a>
          <a
            href={`/api/csv/export?year=${data.year}&view=categories`}
            download
            className="px-3.5 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 font-semibold text-xs flex items-center gap-1.5 transition"
            title="Summen je Kategorie, z. B. für die Steuererklärung"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Summen je Kategorie</span>
          </a>
        </div>
      </div>

      {/* Kennzahlen-Leiste */}
      <dl
        aria-label={`Jahreszahlen ${data.year}`}
        className="grid grid-cols-2 lg:grid-cols-4 rounded-md border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
      >
        <div className="border-b border-r border-zinc-100 px-4 py-3 dark:border-zinc-800 lg:border-b-0">
          <dt className="text-xs text-zinc-500 dark:text-zinc-400">Einnahmen</dt>
          <dd className="mt-0.5 text-lg sm:text-xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatCents(data.totalIncomeCents)}
          </dd>
        </div>
        <div className="border-b border-zinc-100 px-4 py-3 dark:border-zinc-800 lg:border-b-0 lg:border-r">
          <dt className="text-xs text-zinc-500 dark:text-zinc-400">Fixkosten</dt>
          <dd className="mt-0.5 text-lg sm:text-xl font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
            {formatCents(data.totalFixedExpensesCents)}
          </dd>
        </div>
        <div className="border-r border-zinc-100 px-4 py-3 dark:border-zinc-800">
          <dt className="text-xs text-zinc-500 dark:text-zinc-400">Variable Ausgaben</dt>
          <dd className="mt-0.5 text-lg sm:text-xl font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
            {formatCents(data.totalVariableExpensesCents)}
          </dd>
        </div>
        <div className="px-4 py-3">
          <dt className="text-xs text-zinc-500 dark:text-zinc-400">
            Sparquote · {formatCents(data.netSavingsCents)}
          </dt>
          <dd
            className={cn(
              "mt-0.5 text-lg sm:text-xl font-semibold tabular-nums",
              isNetPositive
                ? "text-zinc-900 dark:text-zinc-100"
                : "text-red-600 dark:text-red-400"
            )}
          >
            {data.annualSavingsRatePercent} %
          </dd>
        </div>
      </dl>

      {/* 12-Monats-Verlauf */}
      <Panel title={`12-Monats-Entwicklung ${data.year}`} flush>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left tabular-nums">
            <thead>
              <tr className="border-b border-zinc-100 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400 font-medium">
                <th className="py-2.5 px-4">Monat</th>
                <th className="py-2.5 px-3 text-right">Einnahmen</th>
                <th className="py-2.5 px-3 text-right">Fixkosten</th>
                <th className="py-2.5 px-3 text-right">Variabel</th>
                <th className="py-2.5 px-3 text-right">Gesamtausgaben</th>
                <th className="py-2.5 px-3 text-right">Überschuss</th>
                <th className="py-2.5 px-4 text-right">Sparquote</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/60">
              {data.monthlyBreakdown.map((m) => {
                const hasData = m.incomeCents > 0 || m.totalExpensesCents > 0;
                return (
                  <tr
                    key={m.month}
                    className={cn(
                      "hover:bg-zinc-50/70 dark:hover:bg-zinc-800/40 transition",
                      !hasData && "opacity-40"
                    )}
                  >
                    <td className="py-2.5 px-4 font-medium text-zinc-900 dark:text-zinc-100">
                      {m.monthName}
                    </td>
                    <td className="py-2.5 px-3 text-right text-emerald-600 dark:text-emerald-400">
                      {formatCents(m.incomeCents)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-zinc-600 dark:text-zinc-400">
                      {formatCents(m.fixedExpensesCents)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-zinc-600 dark:text-zinc-400">
                      {formatCents(m.variableExpensesCents)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-zinc-900 dark:text-zinc-100 font-medium">
                      {formatCents(m.totalExpensesCents)}
                    </td>
                    <td
                      className={cn(
                        "py-2.5 px-3 text-right font-semibold",
                        m.savingsCents >= 0
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-red-600 dark:text-red-400"
                      )}
                    >
                      {formatCents(m.savingsCents)}
                    </td>
                    <td className="py-2.5 px-4 text-right text-zinc-600 dark:text-zinc-400">
                      {m.savingsRatePercent} %
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>

      {/* Top Ausgaben-Kategorien im Jahr */}
      <Panel title={`Größte Ausgabenkategorien im Jahr ${data.year}`}>
        {data.topExpenseCategories.length === 0 ? (
          <p className="text-xs text-zinc-500 py-4 text-center">
            Keine Ausgaben für {data.year} erfasst.
          </p>
        ) : (
          <div className="space-y-3">
            {data.topExpenseCategories.slice(0, 10).map((cat) => (
              <div key={cat.id} className="space-y-1">
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="font-medium text-zinc-900 dark:text-zinc-100">
                    {cat.name}
                  </span>
                  <div className="flex items-center gap-3">
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                      {formatCents(cat.amountCents)}
                    </span>
                    <span className="text-xs text-zinc-500 w-9 text-right">
                      {cat.percentOfTotal} %
                    </span>
                  </div>
                </div>
                <div className="w-full h-1.5 bg-zinc-100 dark:bg-zinc-800 rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full bg-brand transition-all duration-500"
                    style={{
                      width: `${Math.min(cat.percentOfTotal, 100)}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}
