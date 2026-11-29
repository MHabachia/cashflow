import { requireUser } from "@/lib/session";
import { getAnnualReportData } from "@/lib/reports";
import { AnnualReportView } from "@/components/reports/annual-report-view";
import { MultiMonthForecastSection } from "@/components/reports/multi-month-forecast";
import { computeMultiMonthForecast, parseForecastHorizon } from "@/lib/forecast";

export const dynamic = "force-dynamic";

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; horizon?: string | string[] }>;
}) {
  const user = await requireUser();
  const params = await searchParams;

  const currentYear = new Date().getFullYear();
  const year = params.year ? parseInt(params.year, 10) || currentYear : currentYear;

  const reportData = getAnnualReportData(user.id, year);
  const horizon = parseForecastHorizon(params.horizon);
  const forecast = computeMultiMonthForecast(user.id, horizon);

  return (
    <div className="space-y-10">
      <div className="max-w-5xl mx-auto">
        <MultiMonthForecastSection forecast={forecast} horizon={horizon} />
      </div>
      <AnnualReportView data={reportData} />
    </div>
  );
}
