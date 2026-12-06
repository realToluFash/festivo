import { COUNTRY_CODES, countryChoices, formattingLocale } from '@soirely/domain';

import type { Currency } from './billing.ts';
import {
  CATALOGUE,
  FEATURE_ORDER,
  LIMIT_ORDER,
  type Feature,
  type LimitKey,
  type PlanKey,
  type TaxName,
} from './comparePlans.ts';
import { count } from './credits.ts';
import { size } from './planBillingA.ts';
import type { DemoLink } from './settings.ts';

export type PricingLang = 'en' | 'es' | 'fr' | 'pt';

const PAGE_LANGS: readonly PricingLang[] = ['en', 'es', 'fr', 'pt'];

export interface CountryRow {
  currency: Currency;
  tax: TaxName;
  withTax: boolean;
  sold: boolean;
}

const row = (currency: Currency, tax: TaxName, withTax = true, sold = true): CountryRow => ({
  currency,
  tax,
  withTax,
  sold,
});

export const DEFAULT_ROW: CountryRow = row('USD', 'sales_tax');

/** countries.yaml as of 6 Dec 2026, copied as sample data: the product reads it from the API. */
const ROWS: Readonly<Record<string, CountryRow>> = {
  AT: row('EUR', 'vat'),
  BE: row('EUR', 'vat'),
  BG: row('EUR', 'vat'),
  CY: row('EUR', 'vat'),
  DE: row('EUR', 'vat'),
  EE: row('EUR', 'vat'),
  ES: row('EUR', 'iva'),
  FI: row('EUR', 'vat'),
  FR: row('EUR', 'vat'),
  GR: row('EUR', 'vat'),
  HR: row('EUR', 'vat'),
  IE: row('EUR', 'vat'),
  IT: row('EUR', 'iva'),
  LT: row('EUR', 'vat'),
  LU: row('EUR', 'vat'),
  LV: row('EUR', 'vat'),
  MT: row('EUR', 'vat'),
  NL: row('EUR', 'vat'),
  PT: row('EUR', 'iva'),
  SI: row('EUR', 'vat'),
  SK: row('EUR', 'vat'),
  CZ: row('USD', 'vat'),
  DK: row('USD', 'vat'),
  HU: row('USD', 'vat'),
  PL: row('USD', 'vat'),
  RO: row('USD', 'vat'),
  SE: row('USD', 'vat'),
  GB: row('GBP', 'vat'),
  AU: row('USD', 'gst'),
  IN: row('USD', 'gst'),
  NZ: row('USD', 'gst'),
  SG: row('USD', 'gst'),
  CA: row('USD', 'gst', false),
  NG: row('USD', 'vat'),
  US: row('USD', 'sales_tax', false),
  BY: row('USD', 'vat', true, false),
  CU: row('USD', 'sales_tax', true, false),
  IR: row('USD', 'vat', true, false),
  KP: row('USD', 'vat', true, false),
  RU: row('USD', 'vat', true, false),
  SY: row('USD', 'sales_tax', true, false),
};

export function rowOf(country: string): CountryRow {
  return ROWS[country] ?? DEFAULT_ROW;
}

function regionOf(tag: string): string | undefined {
  try {
    return new Intl.Locale(tag).region;
  } catch {
    return undefined;
  }
}

/** Where the picker starts: the region subtag of the browser's first language (RFC 5646 §2.2.4), else United States. Never the IP, never the language alone, never a likely region. */
export function startCountry(languages: readonly string[]): string {
  const region = languages[0] == null ? undefined : regionOf(languages[0]);

  return region != null && COUNTRY_CODES.includes(region) ? region : 'US';
}

export function pageLangOf(tag: string): PricingLang {
  const language = tag.split('-')[0]?.toLowerCase();

  return PAGE_LANGS.find((one) => one === language) ?? 'en';
}

export function pricingLang(code: string): PricingLang {
  return pageLangOf(code);
}

/** How amounts and dates are written: the page's language, in the browser's region while the browser speaks it. The country never changes it. */
export function writtenIn(lang: PricingLang, browser: string): string {
  return formattingLocale(lang, browser);
}

export function countryName(country: string, lang: PricingLang): string {
  return countryChoices(lang).find((one) => one.code === country)?.name ?? country;
}

export function countryOptions(
  lang: PricingLang,
  typed: string,
): readonly { code: string; name: string }[] {
  const all = countryChoices(lang);
  const wanted = folded(typed.trim());
  if (wanted === '') return all;

  return all.filter(
    ({ name, code }) => folded(name).includes(wanted) || code === typed.trim().toUpperCase(),
  );
}

function folded(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

/** The owner's founding offer (sc-127912, #131616): 40% off Enterprise, a contract of up to 12 months starting on or before 31 Mar 2027 (UTC), for GB and NG. */
export const OFFER = {
  countries: ['GB', 'NG'] as readonly string[],
  off: 0.4,
  months: 12,
  lastStart: Date.UTC(2027, 2, 31),
  endsBefore: Date.UTC(2027, 3, 1),
};

export function offerShows(country: string, now: number): boolean {
  return OFFER.countries.includes(country) && now < OFFER.endsBefore;
}

export function founding(amount: number): number {
  return Math.round(amount * 100 * (1 - OFFER.off)) / 100;
}

export const SUPPORT = 'support@soirely.com';

/** Talk to us: an email, no form (pm, 6 Dec). The subject stays English: support reads it. */
export function talkHref(offer: boolean): string {
  const subject = offer ? 'Soirely Enterprise, founding offer' : 'Soirely Enterprise';

  return `mailto:${SUPPORT}?subject=${encodeURIComponent(subject)}`;
}

export const LIMIT_KEYS: Readonly<Record<LimitKey, string>> = {
  liveEvents: 'liveEvents',
  peoplePerEvent: 'peoplePerEvent',
  seats: 'teamSeats',
  emails: 'email',
  assistant: 'assistantDrafts',
  storageGb: 'storageBytes',
  credits: 'credits',
};

export { FEATURE_ORDER, LIMIT_ORDER };
export type { Feature, LimitKey, PlanKey };

export const PLANS: readonly PlanKey[] = ['free', 'enterprise'];

/** A limit as the row says it; null when the catalogue sets none, which the row says as Unlimited. */
export function limitText(plan: PlanKey, key: LimitKey, locale: string): string | null {
  const amount = CATALOGUE[plan].limits[key];
  if (amount === 'unlimited') return null;
  if (key === 'storageGb') return size(amount * 1e9, locale);

  return count(amount, locale);
}

export function hasFeature(plan: PlanKey, feature: Feature): boolean {
  return CATALOGUE[plan].features.includes(feature);
}

/** An amount in the country's currency, in the page's pattern with the browser's region kept: en-NG writes US$249 where a bare en would write $249. */
export function amount(value: number, currency: Currency, locale: string): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    maximumFractionDigits: Number.isInteger(value) ? 0 : 2,
  }).format(value);
}

export interface PlanPrice {
  month: string;
  year: string;
}

export function planPrice(
  plan: PlanKey,
  currency: Currency,
  locale: string,
  published: boolean,
): PlanPrice | null {
  if (plan === 'enterprise' && !published) return null;
  const price = CATALOGUE[plan].prices[currency];

  return {
    month: amount(price.month, currency, locale),
    year: amount(price.year, currency, locale),
  };
}

export function foundingPrice(currency: Currency, locale: string): PlanPrice {
  const price = CATALOGUE.enterprise.prices[currency];

  return {
    month: amount(founding(price.month), currency, locale),
    year: amount(founding(price.year), currency, locale),
  };
}

export function percentOff(locale: string): string {
  return new Intl.NumberFormat(locale, { style: 'percent' }).format(OFFER.off);
}

export function lastStartDate(locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(
    OFFER.lastStart,
  );
}

/** The page's own words, proposals for [en] and l10n. The rows, the tax line, Sold by contract, Talk to us and Get started are the product's, read from its catalogue. */
export const PRICING_WORDS = {
  en: {
    title: 'Pricing',
    country: 'Country',
    countries: 'Countries',
    noCountry: (typed: string) => `No country matches “${typed}”.`,
    aMonth: 'a month',
    aYear: (price: string) => `${price} a year`,
    offerTitle: (off: string) => `Founding offer: ${off} off`,
    offerPrice: (month: string, year: string) => `${month} a month · ${year} a year`,
    offerTerm: (date: string) =>
      `For a contract of up to 12 months that starts on or before ${date}.`,
    notSold: (country: string) => `Soirely’s plans are not sold in ${country}.`,
    failed: 'The plans did not load. Reload the page to try again.',
    loading: 'Loading the plans…',
    pricing: 'Pricing',
  },
  es: {
    title: 'Precios',
    country: 'País',
    countries: 'Países',
    noCountry: (typed: string) => `Ningún país coincide con «${typed}».`,
    aMonth: 'al mes',
    aYear: (price: string) => `${price} al año`,
    offerTitle: (off: string) => `Oferta fundacional: ${off} de descuento`,
    offerPrice: (month: string, year: string) => `${month} al mes · ${year} al año`,
    offerTerm: (date: string) =>
      `Para un contrato de hasta 12 meses que empiece el ${date} o antes.`,
    notSold: (country: string) => `Los planes de Soirely no se venden en ${country}.`,
    failed: 'Los planes no se cargaron. Vuelva a cargar la página para intentarlo de nuevo.',
    loading: 'Cargando los planes…',
    pricing: 'Precios',
  },
  fr: {
    title: 'Tarifs',
    country: 'Pays',
    countries: 'Pays',
    noCountry: (typed: string) => `Aucun pays ne correspond à « ${typed} ».`,
    aMonth: 'par mois',
    aYear: (price: string) => `${price} par an`,
    offerTitle: (off: string) => `Offre fondateurs : ${off} de réduction`,
    offerPrice: (month: string, year: string) => `${month} par mois · ${year} par an`,
    offerTerm: (date: string) =>
      `Pour un contrat de 12 mois maximum qui commence au plus tard le ${date}.`,
    notSold: (country: string) =>
      `Les forfaits Soirely ne sont pas vendus dans ce pays : ${country}.`,
    failed: 'Les forfaits n’ont pas pu être chargés. Rechargez la page pour réessayer.',
    loading: 'Chargement des forfaits…',
    pricing: 'Tarifs',
  },
  pt: {
    title: 'Preços',
    country: 'País',
    countries: 'Países',
    noCountry: (typed: string) => `Nenhum país corresponde a «${typed}».`,
    aMonth: 'por mês',
    aYear: (price: string) => `${price} por ano`,
    offerTitle: (off: string) => `Oferta de fundador: ${off} de desconto`,
    offerPrice: (month: string, year: string) => `${month} por mês · ${year} por ano`,
    offerTerm: (date: string) =>
      `Para um contrato de até 12 meses que comece até ${date}, inclusive.`,
    notSold: (country: string) => `Os planos da Soirely não são vendidos neste país: ${country}.`,
    failed: 'Não foi possível carregar os planos. Recarregue a página para tentar de novo.',
    loading: 'A carregar os planos…',
    pricing: 'Preços',
  },
} satisfies Record<PricingLang, unknown>;

export const SAMPLE_TODAY = Date.UTC(2026, 11, 6, 12);

export type PricingLoad = 'loaded' | 'loading' | 'failed';

export interface PricingState {
  key: string;
  name: string;
  browser: string;
  load?: PricingLoad;
  today?: number;
  published?: boolean;
  picker?: boolean;
}

export const PRICING_STATES: readonly PricingState[] = [
  { key: 'gb', name: 'en-GB: United Kingdom, £, VAT, the founding offer', browser: 'en-GB' },
  { key: 'ng', name: 'en-NG: Nigeria, US$, VAT, the founding offer', browser: 'en-NG' },
  { key: 'us', name: 'en, no region: United States, US$, no tax line, no offer', browser: 'en' },
  { key: 'es-419', name: 'es-419: United States in Spanish', browser: 'es-419' },
  { key: 'fr', name: 'fr-FR: France in French, €, TVA, no offer', browser: 'fr-FR' },
  { key: 'es', name: 'es-ES: Spain in Spanish, €, IVA', browser: 'es-ES' },
  {
    key: 'pt',
    name: 'pt-BR: Brazil, no row so default, in Portuguese (try it at 320 px)',
    browser: 'pt-BR',
  },
  { key: 'not-sold', name: 'ru-RU: Russia, not sold', browser: 'ru-RU' },
  {
    key: 'after-offer',
    name: 'en-GB on 1 Apr 2027: no offer, nothing in its place',
    browser: 'en-GB',
    today: Date.UTC(2027, 3, 1),
  },
  {
    key: 'unpublished',
    name: 'en-GB, Enterprise with no published list price',
    browser: 'en-GB',
    published: false,
  },
  { key: 'loading', name: 'Loading, the Country picker usable', browser: 'en-GB', load: 'loading' },
  { key: 'failed', name: 'The plans did not load', browser: 'en-GB', load: 'failed' },
  { key: 'picker', name: 'The Country picker open', browser: 'en-GB', picker: true },
];

export function pricingStateOf(key: string | null): PricingState {
  return PRICING_STATES.find((one) => one.key === key) ?? PRICING_STATES[0]!;
}

export const PRICING_PATH = '/demo/pricing';
export const FRONT_PATH = '/demo/front-pricing';

export const PRICING_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'The front page’s header with Pricing',
    states: [
      { to: FRONT_PATH, name: 'Signed out' },
      {
        to: `${FRONT_PATH}?state=signed-in`,
        name: 'Signed in: the same page, as / does not read the session',
      },
    ],
  },
  {
    name: 'Pricing at /pricing, by the browser’s first language (?browser= takes any tag)',
    states: PRICING_STATES.map(({ key, name }) => ({
      to: `${PRICING_PATH}?state=${key}`,
      name,
    })),
  },
];
