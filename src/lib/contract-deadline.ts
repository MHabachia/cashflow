/**
 * Kündigungsfristen für Fixkosten (Abos, Verträge). Reine Datumsrechnung auf
 * `YYYY-MM-DD`-Text ohne Zeitzone; die App prüft keine Rechtslage, sondern
 * rechnet mit den eingetragenen Werten.
 *
 * Letzter Kündigungstag = Laufzeitende − Frist. Endet die Laufzeit am letzten
 * Tag eines Monats, endet auch die Frist am Monatsletzten (30.06. − 1 Monat =
 * 31.05.); sonst wird der Tag auf die Länge des Zielmonats begrenzt
 * (31.05. − 3 Monate = 28./29.02.).
 */

export type NoticePeriodUnit = "days" | "weeks" | "months";

export interface ContractTerms {
  contractEndDate: string | null;
  noticePeriodValue: number | null;
  noticePeriodUnit: NoticePeriodUnit | null;
  renewalMonths: number | null;
}

export type ContractStatus =
  | {
      kind: "upcoming";
      /** Ende der Laufzeit, zu der die nächste Frist gehört */
      termEnd: string;
      /** letzter Tag, an dem die Kündigung eingehen muss */
      deadline: string;
      daysLeft: number;
    }
  | {
      kind: "passed";
      termEnd: string;
      deadline: string;
    };

/** Tage, in denen eine Frist auf dem Dashboard und per Push hervorgehoben wird */
export const CONTRACT_REMINDER_DAYS = 30;

const MAX_RENEWAL_STEPS = 600;

function parse(iso: string): [number, number, number] {
  const [y, m, d] = iso.split("-").map(Number);
  return [y, m, d];
}

function format(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Verschiebt um volle Monate; Monatsletzter bleibt Monatsletzter. */
export function shiftMonths(iso: string, months: number): string {
  const [y, m, d] = parse(iso);
  const total = y * 12 + (m - 1) + months;
  const ty = Math.floor(total / 12);
  const tm = (total % 12) + 1;
  const lastDay = daysInMonth(ty, tm);
  const day = d === daysInMonth(y, m) ? lastDay : Math.min(d, lastDay);
  return format(ty, tm, day);
}

export function shiftDays(iso: string, days: number): string {
  const [y, m, d] = parse(iso);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return format(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

export function daysBetween(from: string, to: string): number {
  const [fy, fm, fd] = parse(from);
  const [ty, tm, td] = parse(to);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86400000);
}

export function cancellationDeadline(termEnd: string, value: number, unit: NoticePeriodUnit): string {
  if (unit === "months") return shiftMonths(termEnd, -value);
  return shiftDays(termEnd, -(unit === "weeks" ? value * 7 : value));
}

/** Nur vollständige Angaben ergeben eine Frist. */
export function hasContractTerms(terms: ContractTerms): terms is ContractTerms & {
  contractEndDate: string;
  noticePeriodValue: number;
  noticePeriodUnit: NoticePeriodUnit;
} {
  return Boolean(terms.contractEndDate && terms.noticePeriodValue && terms.noticePeriodUnit);
}

/**
 * Nächste Kündigungsfrist ab `today`. Mit Verlängerung rückt die Laufzeit
 * weiter, bis ihre Frist nicht in der Vergangenheit liegt; ohne Verlängerung
 * bleibt eine verstrichene Frist „passed“.
 */
export function contractStatus(terms: ContractTerms, today: string): ContractStatus | null {
  if (!hasContractTerms(terms)) return null;
  const { noticePeriodValue: value, noticePeriodUnit: unit } = terms;
  const renewal = terms.renewalMonths && terms.renewalMonths > 0 ? terms.renewalMonths : null;

  let termEnd = terms.contractEndDate;
  let deadline = cancellationDeadline(termEnd, value, unit);
  for (let step = 0; deadline < today; step++) {
    if (!renewal || step >= MAX_RENEWAL_STEPS) return { kind: "passed", termEnd, deadline };
    // Frist dieser Laufzeit verstrichen: Der Vertrag verlängert sich
    termEnd = shiftMonths(termEnd, renewal);
    deadline = cancellationDeadline(termEnd, value, unit);
  }
  return { kind: "upcoming", termEnd, deadline, daysLeft: daysBetween(today, deadline) };
}

/** Einträge, deren nächste Kündigungsfrist in den nächsten `days` Tagen endet, früheste zuerst. */
export function upcomingDeadlines<T extends ContractTerms>(
  items: T[],
  today: string,
  days = CONTRACT_REMINDER_DAYS
): { item: T; status: Extract<ContractStatus, { kind: "upcoming" }> }[] {
  return items
    .map((item) => ({ item, status: contractStatus(item, today) }))
    .filter(
      (e): e is { item: T; status: Extract<ContractStatus, { kind: "upcoming" }> } =>
        e.status?.kind === "upcoming" && e.status.daysLeft <= days
    )
    .sort((a, b) => a.status.deadline.localeCompare(b.status.deadline));
}
