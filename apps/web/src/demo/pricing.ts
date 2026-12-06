import { COUNTRY_CODES, countryChoices, formattingLocale, pluralLocale } from '@soirely/domain';

import { type Currency, money } from './billing.ts';
import {
  type Buyer,
  CATALOGUE,
  FEATURE_ORDER,
  LIMIT_ORDER,
  type Feature,
  type LimitKey,
  type PlanKey,
  type TaxName,
  taxed,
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

/** What the provider charges a buyer with no tax ID, in basis points: sample rates, as the product asks the provider for them. A country missing here is one the provider cannot say for. */
const PROVIDER_RATES: Readonly<Record<string, number>> = {
  AT: 2000,
  BE: 2100,
  BG: 2000,
  CY: 1900,
  DE: 1900,
  EE: 2400,
  ES: 2100,
  FI: 2550,
  FR: 2000,
  GR: 2400,
  HR: 2500,
  IE: 2300,
  IT: 2200,
  LT: 2100,
  LU: 1700,
  LV: 2100,
  MT: 1800,
  NL: 2100,
  PT: 2300,
  SI: 2200,
  SK: 2300,
  CZ: 2100,
  DK: 2500,
  HU: 2700,
  PL: 2300,
  RO: 2100,
  SE: 2500,
  GB: 2000,
  AU: 1000,
  IN: 1800,
  NZ: 1500,
  SG: 900,
  NG: 750,
};

export function providerRate(country: string, providerSays = true): number | null {
  return providerSays ? (PROVIDER_RATES[country] ?? null) : null;
}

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

/** How dates are written: the page's language, in the browser's region while the browser speaks it. The country never changes it. */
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

export const SUPPORT = 'support@soirely.com';

/** Talk to us: an email, no form, no body (pm, 6 Dec), its subject in the page language naming the country as the picker does. */
export function talkHref(offer: boolean, lang: PricingLang, country: string): string {
  const w = PRICING_WORDS[lang];
  const subject = [w.subject, ...(offer ? [w.subjectOffer] : []), countryName(country, lang)].join(
    ', ',
  );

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

/** The tag amounts are written in: the page language's number tag, never the browser's region (sc-39398), so en-NG writes $249. */
export function numberTag(lang: PricingLang): string {
  return pluralLocale(lang);
}

/** A price as the page shows it (sc-3940's Prices follow the buyer, for a buyer with no tax ID): with the provider's tax where the row has `with_tax`, else before tax and followed by "plus" the tax's name. */
export interface Shown {
  value: number;
  plus: TaxName | null;
}

export interface PlanPrice {
  month: Shown;
  year: Shown;
}

/** Compare plans' buyer for a visitor with no tax ID in this country: the row's tax, at the provider's rate; with no rate, the price stays before tax. */
export function buyerIn(row: CountryRow, rate: number | null): Buyer {
  return { tax: row.tax, rate: (rate ?? 0) / 10000, withTax: row.withTax && rate != null };
}

function shown(list: number, buyer: Buyer): Shown {
  if (list === 0) return { value: 0, plus: null };

  return buyer.withTax
    ? { value: taxed(list, buyer), plus: null }
    : { value: list, plus: buyer.tax };
}

export function planPrice(
  plan: PlanKey,
  row: CountryRow,
  rate: number | null,
  published: boolean,
): PlanPrice | null {
  if (plan === 'enterprise' && !published) return null;
  const price = CATALOGUE[plan].prices[row.currency];
  const buyer = buyerIn(row, rate);

  return { month: shown(price.month, buyer), year: shown(price.year, buyer) };
}

/** The founding price: 60% of the price shown above it, to the cent, in the same form. */
export function founding(shown: Shown): Shown {
  return {
    value: Math.round(Math.round(shown.value * 100) * (1 - OFFER.off)) / 100,
    plus: shown.plus,
  };
}

export function foundingPrice(price: PlanPrice): PlanPrice {
  return { month: founding(price.month), year: founding(price.year) };
}

/** "Prices include VAT." only where a price on the page carries the tax. */
export function taxLineShows(price: PlanPrice | null, row: CountryRow): boolean {
  return row.sold && price != null && price.month.plus == null && price.month.value !== 0;
}

export function amountText(value: number, currency: Currency, lang: PricingLang): string {
  return money(value, currency, numberTag(lang));
}

export function percentOff(locale: string): string {
  return new Intl.NumberFormat(locale, { style: 'percent' }).format(OFFER.off);
}

export function lastStartDate(locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(
    OFFER.lastStart,
  );
}

/** The page's own words, proposals for [en] and l10n. The prices' words, the rows, the tax line, Sold by contract, Talk to us and Get started are Compare plans', read from the product's copy. */
export const PRICING_WORDS = {
  en: {
    title: 'Pricing',
    subject: 'Soirely Enterprise',
    subjectOffer: 'founding offer',
    country: 'Country',
    countries: 'Countries',
    noCountry: (typed: string) => `No country matches “${typed}”.`,
    offerTitle: (off: string) => `Founding offer: ${off} off`,
    offerTerm: (date: string) =>
      `For a contract of up to 12 months that starts on or before ${date}.`,
    notSold: (country: string) => `Soirely’s plans are not sold in ${country}.`,
    failed: 'The plans did not load. Reload the page to try again.',
    loading: 'Loading the plans…',
    pricing: 'Pricing',
  },
  es: {
    title: 'Precios',
    subject: 'Soirely Enterprise',
    subjectOffer: 'oferta fundacional',
    country: 'País',
    countries: 'Países',
    noCountry: (typed: string) => `Ningún país coincide con «${typed}».`,
    offerTitle: (off: string) => `Oferta fundacional: ${off} de descuento`,
    offerTerm: (date: string) =>
      `Para un contrato de hasta 12 meses que empiece el ${date} o antes.`,
    notSold: (country: string) => `Los planes de Soirely no se venden en ${country}.`,
    failed: 'Los planes no se cargaron. Vuelva a cargar la página para intentarlo de nuevo.',
    loading: 'Cargando los planes…',
    pricing: 'Precios',
  },
  fr: {
    title: 'Tarifs',
    subject: 'Soirely Enterprise',
    subjectOffer: 'offre fondateurs',
    country: 'Pays',
    countries: 'Pays',
    noCountry: (typed: string) => `Aucun pays ne correspond à « ${typed} ».`,
    offerTitle: (off: string) => `Offre fondateurs : ${off} de réduction`,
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
    subject: 'Soirely Enterprise',
    subjectOffer: 'oferta de fundador',
    country: 'País',
    countries: 'Países',
    noCountry: (typed: string) => `Nenhum país corresponde a «${typed}».`,
    offerTitle: (off: string) => `Oferta de fundador: ${off} de desconto`,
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
  providerSays?: boolean;
  picker?: boolean;
}

export const PRICING_STATES: readonly PricingState[] = [
  {
    key: 'gb',
    name: 'en-GB: United Kingdom, £238.80 with VAT, the founding offer',
    browser: 'en-GB',
  },
  {
    key: 'ng',
    name: 'en-NG: Nigeria, $ with VAT as the provider charges it (7.5% as sample), the founding offer',
    browser: 'en-NG',
  },
  {
    key: 'us',
    name: 'en, no region: United States, $249 plus sales tax, no tax line, no offer',
    browser: 'en',
  },
  { key: 'es-419', name: 'es-419: United States in Spanish', browser: 'es-419' },
  { key: 'fr', name: 'fr-FR: France in French, € with TVA, no offer', browser: 'fr-FR' },
  { key: 'es', name: 'es-ES: Spain in Spanish, € with IVA', browser: 'es-ES' },
  {
    key: 'pt',
    name: 'pt-BR: Brazil in Portuguese, the default row, plus sales tax (try it at 320 px)',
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
    name: 'en-GB, no published list price: the offer’s title and term, no amounts, no tax line',
    browser: 'en-GB',
    published: false,
  },
  {
    key: 'no-rate',
    name: 'en-GB, the provider cannot say the tax: before tax, plus VAT, no tax line',
    browser: 'en-GB',
    providerSays: false,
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
