import Link from "next/link";
import { Amount } from "@/components/ui/finance";
import { Panel } from "@/components/ui/panel";
import { formatCents } from "@/lib/format";
import { FORECAST_HORIZONS, type ForecastHorizon, type MultiMonthForecast } from "@/lib/forecast";
import { cn } from "@/lib/utils";

const monthLabel = new Intl.DateTimeFormat("de-DE", { month: "short", year: "numeric", timeZone: "UTC" });

function formatMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return monthLabel.format(new Date(Date.UTC(y, m - 1, 1)));
}

/** Prognose über mehrere Monate (Berichte). Serverkomponente ohne Diagrammbibliothek. */
export function MultiMonthForecastSection({
  forecast,
  horizon,
}: {
  forecast: MultiMonthForecast;
  horizon: ForecastHorizon;
}) {
  const maxAbs = Math.max(1, ...forecast.months.map((m) => Math.abs(m.endBalanceCents)));

  return (
    <div id="prognose" className="scroll-mt-20">
      <Panel
        title="Prognose"
        action={
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            Nächste {horizon} Monate
          </span>
        }
      >
        <div className="space-y-4">
          <nav aria-label="Zeitraum der Prognose" className="flex gap-1 p-1 bg-zinc-100 dark:bg-zinc-800/80 rounded-lg w-fit">
            {FORECAST_HORIZONS.map((h) => (
              <Link
                key={h}
                href={`/reports?horizon=${h}#prognose`}
                aria-current={h === horizon ? "page" : undefined}
                className={cn(
                  "px-3 py-1.5 rounded-md text-xs font-semibold transition",
                  h === horizon
                    ? "bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
                    : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
                )}
              >
                {h} Monate
              </Link>
            ))}
          </nav>

          {!forecast.hasAccounts && (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Ohne Konto mit Kontostand zeigt die Prognose nur Zu- und Abflüsse ab 0 €.
            </p>
          )}
          {forecast.firstNegativeMonth && (
            <p role="status" className="text-sm text-red-600 dark:text-red-400">
              Ab {formatMonth(forecast.firstNegativeMonth)} voraussichtlich im Minus (niedrigster Stand{" "}
              {formatCents(forecast.lowestEndBalanceCents)}).
            </p>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-sm tabular-nums">
              <caption className="sr-only">Prognose je Monat</caption>
              <thead>
                <tr className="text-xs text-zinc-500 dark:text-zinc-400 text-right">
                  <th scope="col" className="py-2 pr-3 text-left font-medium">Monat</th>
                  <th scope="col" className="py-2 px-3 font-medium">Einnahmen</th>
                  <th scope="col" className="py-2 px-3 font-medium">Fixkosten</th>
                  <th scope="col" className="py-2 px-3 font-medium">Übliche Ausgaben</th>
                  <th scope="col" className="py-2 pl-3 font-medium">Stand am Monatsende</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {forecast.months.map((m, i) => (
                  <tr key={m.month} className="text-right">
                    <th scope="row" className="py-2 pr-3 text-left font-normal text-zinc-900 dark:text-zinc-100">
                      {formatMonth(m.month)}
                      {i === 0 && <span className="block text-xs text-zinc-500">ab heute, {m.days} Tage</span>}
                    </th>
                    <td className="py-2 px-3">{formatCents(m.incomeCents)}</td>
                    <td className="py-2 px-3">{formatCents(m.fixedExpenseCents)}</td>
                    <td className="py-2 px-3">{formatCents(m.variableExpenseCents)}</td>
                    <td className="py-2 pl-3">
                      <div className="flex items-center justify-end gap-2">
                        <span
                          aria-hidden="true"
                          className={cn("h-2 rounded-full", m.endBalanceCents < 0 ? "bg-red-500" : "bg-brand")}
                          style={{ width: `${Math.max(4, Math.round((Math.abs(m.endBalanceCents) / maxAbs) * 96))}px` }}
                        />
                        <Amount cents={m.endBalanceCents} tone={m.endBalanceCents < 0 ? "negative" : "neutral"} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Übliche Ausgaben: {formatCents(forecast.averageDailyVariableCents)} pro Tag (Durchschnitt der letzten 90 Tage).
            Einmalige oder saisonale Ausgaben kennt die Prognose nicht; je weiter sie reicht, desto unsicherer ist sie.
          </p>
        </div>
      </Panel>
    </div>
  );
}
