import type { TaxName } from '@soirely/api-client';
import { COUNTRY_CODES, countryChoices } from '@soirely/domain';

export const SUPPORT = 'support@soirely.com';

/** The features the API lists before any response has come (PlanFeature, in its order): the rows a loading plan holds on the first load. */
export const FEATURES_BEFORE_LOAD: readonly string[] = [
  'service_floor',
  'guest_list',
  'seating',
  'invitations',
  'budget',
  'vendors',
  'sms_channel',
  'whatsapp_channel',
  'assistant',
  'email_domains',
  'audit_log',
  'guest_data_deletion',
  'margin',
  'branding',
  'api',
  'enquiries',
];

/** The countries whose prices show before tax, followed by the tax's name, as the AC names them: what a loading plan knows before the prices arrive. */
export const TAX_ADDED_IN: Readonly<Record<string, TaxName>> = { US: 'sales_tax', CA: 'gst' };

/** The founding offer as the API's FoundingOffer has it, so a loading plan draws its inset where the response will. */
export const FOUNDING_OFFER = {
  countries: ['GB', 'NG'] as readonly string[],
  discountBasisPoints: 4000,
  months: 12,
  lastStart: '2027-03-31',
};

export function offerShowsIn(country: string, now: number): boolean {
  const endsBefore = Date.parse(`${FOUNDING_OFFER.lastStart}T00:00:00Z`) + 86_400_000;

  return FOUNDING_OFFER.countries.includes(country) && now < endsBefore;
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
