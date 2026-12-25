import { isoDateSchema } from "@/lib/validation";

/** Höchstgröße einer importierten Datei (CSV, CAMT, PDF). */
export const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024;

export const IMPORT_TOO_LARGE_ERROR = `Die Datei ist zu groß (höchstens ${MAX_IMPORT_FILE_BYTES / 1024 / 1024} MB).`;

/** Höchstzahl an Datenzeilen je Import. */
export const MAX_IMPORT_ROWS = 10_000;

/** Höchstlänge des Namens einer beim Import angelegten Kategorie. */
export const MAX_IMPORT_CATEGORY_NAME = 50;

/** Höchstzahl neuer Kategorien je Import; weitere Zeilen landen in der Ersatzkategorie. */
export const MAX_NEW_CATEGORIES_PER_IMPORT = 50;

function toIso(y: string, m: string, d: string): string | null {
  const iso = `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  return isoDateSchema.safeParse(iso).success ? iso : null;
}

/**
 * Wandelt ein Datum aus einer Importdatei in `JJJJ-MM-TT` um.
 * Unterstützt `JJJJ-MM-TT`, `JJJJ/MM/TT`, `TT.MM.JJJJ`, `TT.MM.JJ` und `TT/MM/JJJJ`.
 * Gibt `null` zurück, wenn das Format unbekannt ist oder es das Datum nicht gibt.
 */
export function normalizeImportDate(raw: string): string | null {
  const trimmed = raw.trim();

  const isoMatch = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (isoMatch) return toIso(isoMatch[1], isoMatch[2], isoMatch[3]);

  const deMatch = trimmed.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (deMatch) return toIso(deMatch[3], deMatch[2], deMatch[1]);

  const deMatchShort = trimmed.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2})$/);
  if (deMatchShort) return toIso(`20${deMatchShort[3]}`, deMatchShort[2], deMatchShort[1]);

  const slashMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (slashMatch) return toIso(slashMatch[3], slashMatch[2], slashMatch[1]);

  return null;
}

/** Schlüssel für die Duplikatprüfung beim Import. */
export function importDedupeKey(
  date: string,
  amountCents: number,
  type: string,
  description: string
): string {
  return `${date}|${amountCents}|${type}|${description}`;
}

/** Meldungsteil für übersprungene Zeilen mit ungültigem Datum. */
export function invalidDateNotice(count: number): string {
  if (count <= 0) return "";
  return count === 1
    ? "1 Zeile mit ungültigem Datum übersprungen."
    : `${count} Zeilen mit ungültigem Datum übersprungen.`;
}
