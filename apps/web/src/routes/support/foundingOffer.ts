function monthsOn(iso: string, months: number): { date: Date; clamped: boolean } {
  const [year, month, day] = iso.split('-').map(Number) as [number, number, number];
  const target = new Date(0);
  target.setUTCFullYear(year, month - 1 + months, 1);
  const lastDay = new Date(target);
  lastDay.setUTCMonth(lastDay.getUTCMonth() + 1, 0);
  const last = lastDay.getUTCDate();
  target.setUTCDate(Math.min(day, last));

  return { date: target, clamped: day > last };
}

function stamp(date: Date): string {
  return date.toISOString().split('T')[0] ?? '';
}

export function addMonths(iso: string, months: number): string {
  return stamp(monthsOn(iso, months).date);
}

/** If the target month has no matching day, keep its last day (31 January to 28 February). */
export function termEnd(start: string, months: number): string {
  const { date, clamped } = monthsOn(start, months);

  if (!clamped) date.setUTCDate(date.getUTCDate() - 1);
  return stamp(date);
}

export type Catalogue = { months: 1 | 12; amount: number } | null;

export type FoundingNo = 'no_cutoff' | 'after_cutoff' | 'too_long' | 'had_contract';

export type Founding =
  | { kind: 'no_dates' }
  | { kind: 'applies'; catalogue: Catalogue }
  | { kind: 'not'; reasons: readonly FoundingNo[]; catalogue: Catalogue };

const ISO = /^\d{4}-\d{2}-\d{2}$/;

type StandardPrices = { monthlyPrice: number | null; annualPrice: number | null };

export function catalogueFor(start: string, end: string, prices: StandardPrices): Catalogue {
  if (prices.monthlyPrice != null && end === termEnd(start, 1))
    return { months: 1, amount: prices.monthlyPrice };
  if (prices.annualPrice != null && end === termEnd(start, 12))
    return { months: 12, amount: prices.annualPrice };

  return null;
}

function isDay(iso: string): boolean {
  if (!ISO.test(iso)) return false;
  const date = new Date(`${iso}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && stamp(date) === iso;
}

export function foundingFor({
  start,
  end,
  prices,
  hadContract,
  lastStart,
}: {
  start: string;
  end: string;
  prices: StandardPrices;
  hadContract: boolean;
  lastStart: string | null;
}): Founding {
  if (!isDay(start) || !isDay(end) || end <= start) return { kind: 'no_dates' };
  const catalogue = catalogueFor(start, end, prices);
  const reasons: FoundingNo[] = [];
  if (lastStart == null) reasons.push('no_cutoff');
  if (lastStart != null && start > lastStart) reasons.push('after_cutoff');
  if (Date.parse(end) > Date.parse(termEnd(start, 12))) reasons.push('too_long');
  if (hadContract) reasons.push('had_contract');

  return reasons.length === 0
    ? { kind: 'applies', catalogue }
    : { kind: 'not', reasons, catalogue };
}
