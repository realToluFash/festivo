import {
  catalogueFor as catalogueForPrices,
  foundingFor as foundingForPrices,
  type Catalogue,
  type Founding,
  type FoundingNo,
} from '../routes/support/foundingOffer.ts';
import type { Currency } from './billing.ts';
import { CATALOGUE } from './comparePlans.ts';
import {
  BLANK_FORM,
  type ContractForm,
  FILLED_FORM,
  INVALID_FORM,
  type StaffState,
} from './contract.ts';
import { OFFER } from './pricing.ts';

export { addMonths, termEnd, type Founding } from '../routes/support/foundingOffer.ts';

/** sc-197107: the staff form judges the founding offer from the proposed start, the term and the organisation's history, and names the catalogue price only for exactly one month or 12 months (pm, #197499). */
export const FOUNDING_REASON = 'Founding customer';

/** The fixture's inclusive last start date, from the same constant the public Pricing page reads. */
export const LAST_START = new Date(OFFER.lastStart).toISOString().slice(0, 10);

function cataloguePrices(currency: Currency) {
  const { month, year } = CATALOGUE.enterprise.prices[currency];
  return { monthlyPrice: month, annualPrice: year };
}

export function catalogueFor(start: string, end: string, currency: Currency): Catalogue {
  return catalogueForPrices(start, end, cataloguePrices(currency));
}

export function foundingFor({
  currency,
  ...term
}: Omit<Parameters<typeof foundingForPrices>[0], 'prices'> & { currency: Currency }): Founding {
  return foundingForPrices({ ...term, prices: cataloguePrices(currency) });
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
  reasons: {
    had_contract: (organisation: string) => `${organisation} has had an Enterprise contract.`,
    too_long: () => 'The term is longer than 12 months.',
    after_cutoff: (_organisation: string, lastStart: string | null) =>
      `It starts after ${dayWords(lastStart ?? '')}, the last start date for the founding offer.`,
    no_cutoff: () => 'No last start date is set for the founding offer here.',
  } satisfies Record<FoundingNo, (organisation: string, lastStart: string | null) => string>,
  refused: (why: string) =>
    `The founding offer does not apply, so ${FOUNDING_REASON} cannot be the reason. ${why}`,
  notForty: `The founding offer is ${FOUNDING_PERCENT}% off. Enter ${FOUNDING_PERCENT} in Discount, or give this discount another reason.`,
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
