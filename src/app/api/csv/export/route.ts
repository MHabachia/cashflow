import { NextResponse } from "next/server";
import { getCurrentSession } from "@/lib/session";
import { todayISO } from "@/lib/format";
import { buildCategoryTotalsCsv, buildTransactionsCsv, parseExportYear } from "@/lib/csv-export";
import { FILE_RESPONSE_CSP } from "@/lib/response-headers";

export const dynamic = "force-dynamic";

function csvResponse(content: string, filename: string): NextResponse {
  return new NextResponse(content, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Content-Security-Policy": FILE_RESPONSE_CSP,
      "Cache-Control": "no-store",
    },
  });
}

export async function GET(req: Request) {
  const session = await getCurrentSession();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  }

  const userId = session.user.id;
  const url = new URL(req.url);

  // Das Jahr landet im Dateinamen (Content-Disposition): nur vier Ziffern
  const year = parseExportYear(url.searchParams.get("year"));
  if (year === null) {
    return NextResponse.json({ error: "Ungültiges Jahr." }, { status: 400 });
  }

  // Auswertung: Summe je Kategorie (z. B. für die Steuererklärung)
  if (url.searchParams.get("view") === "categories") {
    return csvResponse(buildCategoryTotalsCsv(userId, year), `cashflow-kategorien-${year ?? "gesamt"}.csv`);
  }

  const csv = buildTransactionsCsv(userId, { year, categoryId: url.searchParams.get("category") });
  return csvResponse(csv, year ? `cashflow-export-${year}.csv` : `cashflow-export-${todayISO()}.csv`);
}
