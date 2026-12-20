import { type Currency, money } from './billing.ts';
import { CATALOGUE } from './comparePlans.ts';
import {
  BLANK_FORM,
  type ContractForm,
  FILLED_FORM,
  INVALID_FORM,
  type StaffState,
  addDays,
} from './contract.ts';
import { OFFER } from './pricing.ts';

/** sc-197107: the staff form judges the founding offer from the proposed start, the term and the organisation's history, and names the catalogue price only for exactly one month or 12 months (pm, #197499). */
export const FOUNDING_REASON = 'Founding customer';

/** The fixture's inclusive last start date, from the same constant the public Pricing page reads. */
export const LAST_START = new Date(OFFER.lastStart).toISOString().slice(0, 10);

function monthsOn(iso: string, months: number): { date: string; clamped: boolean } {
  const [year, month, day] = iso.split('-').map(Number) as [number, number, number];
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const last = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(day, last));

  return { date: target.toISOString().slice(0, 10), clamped: day > last };
}

export function addMonths(iso: string, months: number): string {
  return monthsOn(iso, months).date;
}

/** The last day of a term of whole months, inclusive as sc-613 saves it: the day before the same date, or the target month's last day when that month has no such date (31 January to 28 February). */
export function termEnd(start: string, months: number): string {
  const { date, clamped } = monthsOn(start, months);

  return clamped ? date : addDays(date, -1);
}

export type Catalogue = { months: 1 | 12; amount: number } | null;

export type FoundingNo = 'no_cutoff' | 'after_cutoff' | 'too_long' | 'had_contract';

export type Founding =
  | { kind: 'no_dates' }
  | { kind: 'applies'; catalogue: Catalogue }
  | { kind: 'not'; reasons: readonly FoundingNo[]; catalogue: Catalogue };

const ISO = /^\d{4}-\d{2}-\d{2}$/;

export function catalogueFor(start: string, end: string, currency: Currency): Catalogue {
  const prices = CATALOGUE.enterprise.prices[currency];
  if (end === termEnd(start, 1)) return { months: 1, amount: prices.month };
  if (end === termEnd(start, 12)) return { months: 12, amount: prices.year };

  return null;
}

export function foundingFor({
  start,
  end,
  currency,
  hadContract,
  lastStart,
}: {
  start: string;
  end: string;
  currency: Currency;
  hadContract: boolean;
  lastStart: string | null;
}): Founding {
  if (!ISO.test(start) || !ISO.test(end) || end <= start) return { kind: 'no_dates' };
  const catalogue = catalogueFor(start, end, currency);
  const reasons: FoundingNo[] = [];
  if (lastStart == null) reasons.push('no_cutoff');
  if (lastStart != null && start > lastStart) reasons.push('after_cutoff');
  if (end > termEnd(start, 12)) reasons.push('too_long');
  if (hadContract) reasons.push('had_contract');

  return reasons.length === 0
    ? { kind: 'applies', catalogue }
    : { kind: 'not', reasons, catalogue };
}

export function isFoundingReason(reason: string): boolean {
  return reason.trim().toLowerCase() === FOUNDING_REASON.toLowerCase();
}

export const FOUNDING_PERCENT = '40';

/** The staff API refuses a founding discount the box says does not apply, naming only the first reason in its order (dev3, #197500, #197567); on a contract it covers, the founding discount is 40% and nothing else. A discount with any other reason stays a separately approved one. */
export function foundingRefusal(
  form: ContractForm,
  founding: Founding,
  organisation: string,
  lastStart: string | null,
): string | null {
  if (founding.kind === 'no_dates' || form.discount.trim() === '') return null;
  if (!isFoundingReason(form.discountReason)) return null;
  if (founding.kind === 'applies') {
    return Number(form.discount.trim()) === Number(FOUNDING_PERCENT)
      ? null
      : FOUNDING_WORDS.notForty;
  }
  const [first] = founding.reasons;

  return first == null
    ? null
    : FOUNDING_WORDS.refused(FOUNDING_WORDS.reasons[first](organisation, lastStart));
}

export function dayWords(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' }).format(
    new Date(`${iso}T00:00:00Z`),
  );
}

export const FOUNDING_WORDS = {
  title: 'Founding offer',
  noDates: 'Enter when the term starts and ends to see the catalogue price and the founding offer.',
  applies: 'Founding offer applies',
  not: 'No founding offer',
  rule: (lastStart: string) =>
    `A first Enterprise contract of 12 months or less, starting on or before ${dayWords(lastStart)}.`,
  record: `Record ${FOUNDING_PERCENT}% in Discount, with the reason ${FOUNDING_REASON}. It comes off the whole-term standard price, once.`,
  reasons: {
    had_contract: (organisation: string) => `${organisation} has had an Enterprise contract.`,
    too_long: () => 'The term is longer than 12 months.',
    after_cutoff: (_organisation: string, lastStart: string | null) =>
      `It starts after ${dayWords(lastStart ?? '')}, the last start date for the founding offer.`,
    no_cutoff: () => 'No last start date is set for the founding offer here.',
  } satisfies Record<FoundingNo, (organisation: string, lastStart: string | null) => string>,
  catalogueLabel: 'Standard catalogue price',
  refused: (why: string) =>
    `The founding offer does not apply, so ${FOUNDING_REASON} cannot be the reason. ${why}`,
  notForty: `The founding offer is ${FOUNDING_PERCENT}% off. Enter ${FOUNDING_PERCENT} in Discount, or give this discount another reason.`,
  catalogue: (catalogue: Catalogue, currency: Currency) =>
    catalogue == null
      ? 'None for this term. Enter the approved whole-term standard price.'
      : `${money(catalogue.amount, currency, 'en-GB')} for ${catalogue.months === 1 ? '1 month' : '12 months'}, before invoice tax.`,
};

export interface StaffSample {
  form: ContractForm;
  currency: Currency;
  hadContract: boolean;
  lastStart: string | null;
}

const FIRST: ContractForm = {
  ...FILLED_FORM,
  start: '2027-04-15',
  end: '2028-04-14',
  price: '2490',
  reason: 'First Enterprise contract, signed by Folake Adeyemi on 2 April 2027.',
};

const FOUNDING: ContractForm = { ...FIRST, discount: '40', discountReason: FOUNDING_REASON };

const sample = (form: ContractForm, more: Partial<StaffSample> = {}): StaffSample => ({
  form,
  currency: 'USD',
  hadContract: false,
  lastStart: LAST_START,
  ...more,
});

const RENEWAL = { hadContract: true };

export const STAFF_SAMPLES: Record<StaffState, StaffSample> = {
  blank: sample(BLANK_FORM, RENEWAL),
  filled: sample(FILLED_FORM, RENEWAL),
  invalid: sample(INVALID_FORM, RENEWAL),
  refused: sample(FILLED_FORM, RENEWAL),
  failed: sample(FILLED_FORM, RENEWAL),
  cancelled: sample(FILLED_FORM, RENEWAL),
  founding: sample({ ...FOUNDING, start: '2027-04-14', end: '2028-04-13' }),
  founding_last_day: sample(FIRST),
  founding_after: sample({ ...FIRST, start: '2027-04-16', end: '2028-04-15' }),
  founding_month_gb: sample({ ...FOUNDING, end: '2027-05-14', price: '199' }, { currency: 'GBP' }),
  founding_year_gb: sample({ ...FOUNDING, price: '1990' }, { currency: 'GBP' }),
  founding_partial: sample({ ...FOUNDING, end: '2027-05-31', price: '' }),
  founding_13: sample({ ...FIRST, end: '2028-05-14', price: '' }),
  founding_repeat: sample(FIRST, RENEWAL),
  founding_refused: sample(FOUNDING, RENEWAL),
  founding_not_forty: sample({ ...FOUNDING, discount: '30' }),
  founding_none: sample(FIRST, { lastStart: null }),
};

export const CURRENCY_NAMES: Record<Currency, string> = {
  USD: 'US dollars',
  EUR: 'euros',
  GBP: 'pounds sterling',
};
