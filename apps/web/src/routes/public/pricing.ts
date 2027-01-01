import type { FoundingOffer, PricedPlan, TaxName } from '@soirely/api-client';
import { COUNTRY_CODES, countryChoices, isNotSold } from '@soirely/domain';

export const SUPPORT = 'support@soirely.com';

/** The countries whose prices show before tax, followed by the tax's name, as the AC names them: what a loading plan knows before the prices arrive. */
export const TAX_ADDED_IN: Readonly<Record<string, TaxName>> = { US: 'sales_tax', CA: 'gst' };

/** What countries.yaml calls the tax in each country sold to with it, where that is not sales tax. */
const TAX_INCLUDED_IN: Readonly<Partial<Record<TaxName, readonly string[]>>> = {
  vat: [
    ...['AT', 'BE', 'BG', 'CY', 'CZ', 'DE', 'DK', 'EE', 'FI', 'FR', 'GR', 'HR', 'HU'],
    ...['IE', 'LT', 'LU', 'LV', 'MT', 'NG', 'NL', 'PL', 'RO', 'SE', 'SI', 'SK'],
  ],
  gst: ['AU', 'IN', 'NZ', 'SG'],
  iva: ['ES', 'IT', 'PT'],
};

/** The tax a price may turn out to be with or before, which only the response says: before it when the provider gives no rate (sc-219436). Null where the page knows, and in GB, which has its own treatment (sc-197107). */
export function taxInDoubt(country: string): TaxName | null {
  if (isNotSold(country) || country in TAX_ADDED_IN || country === 'GB') return null;

  return (
    (['vat', 'gst', 'iva'] as const).find((name) => TAX_INCLUDED_IN[name]?.includes(country)) ??
    'sales_tax'
  );
}

/** Where a sentence of copy takes its amount, and where it takes its prices. */
export const AMOUNT = '\u2063';
export const PRICES = '\u2064';
export const GAP = '\u00a0';
/** The width of a price not yet known. */
export const FIGURES = '\u2007'.repeat(7);

/** A price before tax sets its long words on a line of their own, under its amount. */
export const wordsUnder = (beforeTax: boolean) => (beforeTax ? 'pr-words-under' : undefined);

export function offerEndsAt(offer: FoundingOffer): number {
  return Date.parse(`${offer.lastStart}T00:00:00Z`) + 86_400_000;
}

/** Prices that have not arrived by then count as not loaded (sc-131639). */
export const PRICES_WAIT_MS = 10_000;

/** Where the Country picker starts: the region subtag of the browser's first language (RFC 5646 §2.2.4), else United States. Never the IP, and never a region guessed from the language. */
export function startCountry(languages: readonly string[]): string {
  const first = languages[0];
  let region: string | undefined;

  try {
    region = first == null ? undefined : new Intl.Locale(first).region;
  } catch {
    region = undefined;
  }

  return region != null && COUNTRY_CODES.includes(region) ? region : 'US';
}

export function browserPricingCountry(): string {
  return startCountry(navigator.languages.length > 0 ? navigator.languages : [navigator.language]);
}

export function isEnterpriseContract(plan: PricedPlan): boolean {
  return plan.plan === 'enterprise' && plan.sales === 'contract';
}

export function countryName(country: string, locale: string): string {
  return countryChoices(locale).find((one) => one.code === country)?.name ?? country;
}

function folded(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

/** Every country by its name in the page's language, A to Z in it; typing narrows by name, ignoring accents and case, or finds a two-letter code. */
export function countryOptions(
  locale: string,
  typed: string,
): readonly { code: string; name: string }[] {
  const all = countryChoices(locale);
  const wanted = folded(typed.trim());
  if (wanted === '') return all;

  return all.filter(
    ({ name, code }) => folded(name).includes(wanted) || code === typed.trim().toUpperCase(),
  );
}

/** Talk to us: an email with no body (RFC 6068), its subject in the page's language. */
export function talkHref(subject: string): string {
  return `mailto:${SUPPORT}?subject=${encodeURIComponent(subject)}`;
}

/** The offer's last start date, a calendar day, written as the page's language writes a date. */
export function lastStartWords(lastStart: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(
    new Date(`${lastStart}T00:00:00Z`),
  );
}
