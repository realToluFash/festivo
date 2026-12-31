import { COUNTRY_CODES, countryChoices, narrowLocale, pluralLocale } from '@soirely/domain';

import { type Currency, money } from './billing.ts';
import {
  type Buyer,
  CATALOGUE,
  SHOWN_FEATURES,
  LIMIT_ORDER,
  type Feature,
  type LimitKey,
  type PlanKey,
  type TaxName,
  taxed,
} from './comparePlans.ts';
import { count } from './credits.ts';
import { CEILING } from './eventCeiling.ts';
import { size } from './planBillingA.ts';
import { type CountryRow, rowOf } from './countryRows.ts';
import { tieredPlan } from './priceTier.ts';
import type { DemoLink } from './settings.ts';

export { type CountryRow, DEFAULT_ROW, rowOf } from './countryRows.ts';

export type PricingLang = 'en' | 'es' | 'fr' | 'pt';

const PAGE_LANGS: readonly PricingLang[] = ['en', 'es', 'fr', 'pt'];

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

/** The language Automatic gives a browser, as the header's picker does: its own where Soirely speaks it, else English. */
export function pageLangOf(tag: string): PricingLang {
  const language = narrowLocale(tag);

  return PAGE_LANGS.find((one) => one === language) ?? 'en';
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

const DAY = 86_400_000;

/** QA's fixture for the public release date R (sc-197107): the owner records the real one on sc-127742. */
export const RELEASE_FIXTURE = Date.UTC(2027, 0, 15);

/** The last day an introductory contract may start: R plus 90 calendar days, inclusive, in UTC (sc-127912, #197094). */
export function lastStartFrom(release: number): number {
  return release + 90 * DAY;
}

/** The introductory offer: 40% off an organisation's first Enterprise contract of up to 12 months, in every country plans are sold in (sc-158800). */
export const OFFER = {
  off: 0.4,
  months: 12,
  release: RELEASE_FIXTURE,
  lastStart: lastStartFrom(RELEASE_FIXTURE),
  endsBefore: lastStartFrom(RELEASE_FIXTURE) + DAY,
};

/** No offer until R is recorded; then through the last start date in UTC, gone at 00:00 UTC the day after. */
export function offerShows(
  country: string,
  now: number,
  release: number | null = OFFER.release,
): boolean {
  return release != null && rowOf(country).sold && now < lastStartFrom(release) + DAY;
}

/** The front page's founding-offer line (sc-166422), which names no country: until the offer ends, then gone with nothing in its place. */
export function foundingLineShows(now: number): boolean {
  return now < OFFER.endsBefore;
}

export const SUPPORT = 'support@soirely.com';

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

export { LIMIT_ORDER, SHOWN_FEATURES };
export type { Feature, LimitKey, PlanKey };

/** Lowest first (sc-181851): Solo and Agency between Free and Enterprise. */
export const PLANS: readonly PlanKey[] = ['free', 'solo', 'agency', 'enterprise'];

/** Solo and Agency are names, the same in every locale (sc-181851); Free and Enterprise keep their translated names. */
export const NAMED_PLANS: Readonly<Partial<Record<PlanKey, string>>> = {
  solo: 'Solo',
  agency: 'Agency',
};

export function limitText(plan: PlanKey, key: LimitKey, locale: string): string | null {
  const own = CATALOGUE[plan].limits[key];
  const amount = key === 'peoplePerEvent' && own === 'unlimited' ? CEILING : own;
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

/** Whether every amount is withheld here: euro prices are held and this country is billed in EUR. */
export function amountsHeld(row: CountryRow, eurHeld: boolean): boolean {
  return eurHeld && row.currency === 'EUR';
}

export function planPrice(
  plan: PlanKey,
  row: CountryRow,
  rate: number | null,
  published: boolean,
  country = 'US',
): PlanPrice | null {
  if (plan === 'enterprise' && !published) return null;
  const price = tieredPlan(CATALOGUE[plan], country).prices[row.currency];
  const buyer = buyerIn(row, rate);

  return { month: shown(price.month, buyer), year: shown(price.year, buyer) };
}

export function introductory(shown: Shown): Shown {
  return {
    value: Math.round(Math.round(shown.value * 100) * (1 - OFFER.off)) / 100,
    plus: shown.plus,
  };
}

export function introductoryPrice(price: PlanPrice): PlanPrice {
  return { month: introductory(price.month), year: introductory(price.year) };
}

export type Period = 'month' | 'year';

export const PERIODS: readonly Period[] = ['month', 'year'];

/** Where Enterprise shows only totals with tax (sc-197107): a period the provider gives no total for shows no Enterprise amount. */
const TOTALS_ONLY: readonly string[] = ['GB'];

/** What the Enterprise card shows (sc-197107). `now` is the price block: introductory amounts during the offer, else standard. `after` is the standard price new contracts pay after the offer, for the same periods. The percentage shows only when every period has both. */
export interface EnterpriseView {
  offer: 'none' | 'percent' | 'standalone';
  now: Partial<Record<Period, Shown>>;
  after: Partial<Record<Period, Shown>>;
}

function only(price: PlanPrice | null, periods: readonly Period[]): Partial<Record<Period, Shown>> {
  return price == null ? {} : Object.fromEntries(periods.map((period) => [period, price[period]]));
}

export function enterpriseView({
  country,
  rate,
  published,
  missing = [],
  offer,
}: {
  country: string;
  rate: number | null;
  published: boolean;
  missing?: readonly Period[];
  offer: boolean;
}): EnterpriseView {
  const price = planPrice('enterprise', rowOf(country), rate, published, country);
  const totalsOnly = TOTALS_ONLY.includes(country);
  const periods = PERIODS.filter(
    (period) => price != null && !(totalsOnly && (rate == null || missing.includes(period))),
  );

  if (!offer) return { offer: 'none', now: only(price, periods), after: {} };

  return {
    offer: periods.length === PERIODS.length ? 'percent' : 'standalone',
    now: only(price == null ? null : introductoryPrice(price), periods),
    after: only(price, periods),
  };
}

/** Where only the prices themselves say whether they come with tax: sold with tax, but shown before it when the provider gives no rate (sc-219436). GB is not one: it has its own treatment (sc-197107). */
export function mayLackRate(country: string): boolean {
  const { sold, withTax } = rowOf(country);

  return sold && withTax && !TOTALS_ONLY.includes(country);
}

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

export const PRICING_WORDS = {
  en: {
    title: 'Pricing',
    subject: 'Soirely Enterprise',
    subjectOffer: 'introductory offer',
    country: 'Country',
    billingLine: 'Prices depend on the country of your billing address.',
    countries: 'Countries',
    noCountry: (typed: string) => `No country matches “${typed}”.`,
    offerTitle: 'Introductory offer',
    offerTitleOff: (off: string) => `Introductory offer: ${off} off`,
    offerTerm: (date: string) =>
      `For an organisation’s first Enterprise contract, of up to 12 months, that starts on or before ${date}.`,
    aYear: (price: string) => `${price} a year`,
    offerAfter: (date: string, prices: string) => `After ${date}, new contracts are ${prices}.`,
    notSold: (country: string) => `Soirely’s plans are not sold in ${country}.`,
    failed: 'The plans did not load. Reload the page to try again.',
    loading: 'Loading the plans…',
    pricing: 'Pricing',
  },
  es: {
    title: 'Precios',
    subject: 'Soirely Enterprise',
    subjectOffer: 'oferta de lanzamiento',
    country: 'País',
    billingLine: 'Los precios dependen del país de su dirección de facturación.',
    countries: 'Países',
    noCountry: (typed: string) => `Ningún país coincide con «${typed}».`,
    offerTitle: 'Oferta de lanzamiento',
    offerTitleOff: (off: string) => `Oferta de lanzamiento: ${off} de descuento`,
    offerTerm: (date: string) =>
      `Para el primer contrato Enterprise de una organización, de hasta 12 meses, que empiece el ${date} o antes.`,
    aYear: (price: string) => `${price} al año`,
    offerAfter: (date: string, prices: string) =>
      `Después del ${date}, los contratos nuevos cuestan ${prices}.`,
    notSold: (country: string) => `Los planes de Soirely no se venden en ${country}.`,
    failed: 'Los planes no se cargaron. Vuelva a cargar la página para intentarlo de nuevo.',
    loading: 'Cargando los planes…',
    pricing: 'Precios',
  },
  fr: {
    title: 'Tarifs',
    subject: 'Soirely Enterprise',
    subjectOffer: 'offre de lancement',
    country: 'Pays',
    billingLine: 'Les prix dépendent du pays de votre adresse de facturation.',
    countries: 'Pays',
    noCountry: (typed: string) => `Aucun pays ne correspond à « ${typed} ».`,
    offerTitle: 'Offre de lancement',
    offerTitleOff: (off: string) => `Offre de lancement : ${off} de réduction`,
    offerTerm: (date: string) =>
      `Pour le premier contrat Enterprise d’une organisation, de 12 mois maximum, qui commence au plus tard le ${date}.`,
    aYear: (price: string) => `${price} par an`,
    offerAfter: (date: string, prices: string) =>
      `Après le ${date}, les nouveaux contrats coûtent ${prices}.`,
    notSold: (country: string) =>
      `Les forfaits Soirely ne sont pas vendus dans ce pays : ${country}.`,
    failed: 'Les forfaits n’ont pas pu être chargés. Rechargez la page pour réessayer.',
    loading: 'Chargement des forfaits…',
    pricing: 'Tarifs',
  },
  pt: {
    title: 'Preços',
    subject: 'Soirely Enterprise',
    subjectOffer: 'oferta de lançamento',
    country: 'País',
    billingLine: 'Os preços dependem do país do seu endereço de faturação.',
    countries: 'Países',
    noCountry: (typed: string) => `Nenhum país corresponde a «${typed}».`,
    offerTitle: 'Oferta de lançamento',
    offerTitleOff: (off: string) => `Oferta de lançamento: ${off} de desconto`,
    offerTerm: (date: string) =>
      `Para o primeiro contrato Enterprise de uma organização, de até 12 meses, que comece até ${date}, inclusive.`,
    aYear: (price: string) => `${price} por ano`,
    offerAfter: (date: string, prices: string) =>
      `Depois de ${date}, os novos contratos custam ${prices}.`,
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
  /** The owner has not cleared live euro prices (sc-127742): a country billed in EUR shows no amount on any plan, Free included. */
  eurHeld?: boolean;
  providerSays?: boolean;
  /** The provider's rate for the chosen country, in basis points, where the sample rates have none. */
  suppliedRate?: number;
  missing?: readonly Period[];
  unreleased?: boolean;
  picker?: boolean;
  /** The offer's own request when the prices failed: answered, or still pending for the chosen country. */
  offer?: 'loaded' | 'pending';
}

export const PRICING_STATES: readonly PricingState[] = [
  {
    key: 'gb',
    name: 'en-GB: United Kingdom, the introductory offer: £143.28 a month or £1,432.80 a year with VAT, then £238.80 or £2,388',
    browser: 'en-GB',
  },
  {
    key: 'ng',
    name: 'en-NG: Nigeria, $ with VAT as the provider charges it (7.5% as sample), the introductory offer',
    browser: 'en-NG',
  },
  {
    key: 'us',
    name: 'en, no region: United States, plus sales tax, no tax line, the introductory offer',
    browser: 'en',
  },
  { key: 'es-419', name: 'es-419: United States in Spanish', browser: 'es-419' },
  {
    key: 'fr',
    name: 'fr-FR: France in French, € with TVA, the introductory offer',
    browser: 'fr-FR',
  },
  { key: 'es', name: 'es-ES: Spain in Spanish, € with IVA', browser: 'es-ES' },
  {
    key: 'pt',
    name: 'pt-BR: Brazil in Portuguese, the default row, plus sales tax (try it at 320 px)',
    browser: 'pt-BR',
  },
  {
    key: 'ng-tier',
    name: 'en-NG: Nigeria, Tier C: Solo $25 and Agency $65 a month before VAT (sc-181855)',
    browser: 'en-NG',
  },
  {
    key: 'br-tier',
    name: 'pt-BR: Brazil, Tier B: Solo $34 and Agency $89 a month (sc-181855)',
    browser: 'pt-BR',
  },
  { key: 'not-sold', name: 'ru-RU: Russia, not sold', browser: 'ru-RU' },
  {
    key: 'not-sold-iq',
    name: 'en-IQ: Iraq, not sold on Paddle’s list (sc-158854)',
    browser: 'en-IQ',
  },
  {
    key: 'last-day',
    name: 'en-GB on 15 Apr 2027 at 23:59 UTC: the offer’s last day, R fixed at 15 Jan 2027',
    browser: 'en-GB',
    today: Date.UTC(2027, 3, 15, 23, 59),
  },
  {
    key: 'after-offer',
    name: 'en-GB on 16 Apr 2027 at 00:00 UTC: the standard Enterprise card, nothing in the offer’s place',
    browser: 'en-GB',
    today: Date.UTC(2027, 3, 16),
  },
  {
    key: 'unreleased',
    name: 'en-GB, no release date recorded yet: the standard Enterprise card and Talk to us subject',
    browser: 'en-GB',
    unreleased: true,
  },
  {
    key: 'unpublished',
    name: 'en-GB, no published list price: Introductory offer and its terms, no percentage, no amounts',
    browser: 'en-GB',
    published: false,
  },
  {
    key: 'eur-held',
    name: 'fr-FR: France while euro prices are held, before sign-up opens: every plan keeps its rows and its button, with no amount, no tax line and no offer. Choose United Kingdom to see prices. Add &signUp=closed for the preview’s Get started, or &browser=en-FR for English',
    browser: 'fr-FR',
    eurHeld: true,
    unreleased: true,
  },
  {
    key: 'no-rate',
    name: 'en-GB, no total with VAT for either period: Introductory offer and its terms, no Enterprise amounts',
    browser: 'en-GB',
    providerSays: false,
  },
  {
    key: 'no-rate-year',
    name: 'en-GB, no annual total with VAT: Introductory offer, the monthly amounts only',
    browser: 'en-GB',
    missing: ['year'],
  },
  {
    key: 'no-rate-month',
    name: 'en-GB, no monthly total with VAT: Introductory offer, the annual amounts only',
    browser: 'en-GB',
    missing: ['month'],
  },
  {
    key: 'no-rate-after',
    name: 'en-GB on 16 Apr 2027, no total with VAT: the standard card with no Enterprise amounts',
    browser: 'en-GB',
    providerSays: false,
    today: Date.UTC(2027, 3, 16),
  },
  { key: 'loading', name: 'Loading, the Country picker usable', browser: 'en-GB', load: 'loading' },
  {
    key: 'loading-after',
    name: 'Loading on 16 Apr 2027 at 00:00 UTC: the standard Enterprise card, no offer',
    browser: 'en-GB',
    load: 'loading',
    today: Date.UTC(2027, 3, 16),
  },
  {
    key: 'br-loading',
    name: 'pt-BR: Brazil, loading: whether its prices come with tax is not known yet (sc-219436)',
    browser: 'pt-BR',
    load: 'loading',
  },
  {
    key: 'br-no-rate',
    name: 'pt-BR: Brazil, the provider gives no rate: prices before tax, no tax line, the introductory offer (sc-219436)',
    browser: 'pt-BR',
  },
  {
    key: 'br-loading-after',
    name: 'pt-BR: Brazil, loading on 16 Apr 2027 at 00:00 UTC: no offer (sc-219436)',
    browser: 'pt-BR',
    load: 'loading',
    today: Date.UTC(2027, 3, 16),
  },
  {
    key: 'br-no-rate-after',
    name: 'pt-BR: Brazil on 16 Apr 2027, the provider gives no rate: standard prices before tax (sc-219436)',
    browser: 'pt-BR',
    today: Date.UTC(2027, 3, 16),
  },
  {
    key: 'br-rate',
    name: 'pt-BR: Brazil, the provider gives a rate (10% as sample): prices with tax and the tax line (sc-219436)',
    browser: 'pt-BR',
    suppliedRate: 1000,
  },
  {
    key: 'br-rate-after',
    name: 'pt-BR: Brazil on 16 Apr 2027, the provider gives a rate (10% as sample): standard prices with tax (sc-219436)',
    browser: 'pt-BR',
    suppliedRate: 1000,
    today: Date.UTC(2027, 3, 16),
  },
  { key: 'failed', name: 'The plans did not load', browser: 'en-GB', load: 'failed' },
  {
    key: 'failed-offer',
    name: 'en-GB, the plans did not load but the offer did (prices 429): Enterprise’s offer terms and Talk to us under the alert, no amounts',
    browser: 'en-GB',
    load: 'failed',
    offer: 'loaded',
  },
  {
    key: 'failed-offer-pending',
    name: 'en-GB, the plans did not load and the chosen country’s offer is still pending (after a country change): the alert alone, no earlier country’s offer, until the offer answers',
    browser: 'en-GB',
    load: 'failed',
    offer: 'pending',
  },
  { key: 'picker', name: 'The Country picker open', browser: 'en-GB', picker: true },
];

export function pricingStateOf(key: string | null): PricingState {
  return PRICING_STATES.find((one) => one.key === key) ?? PRICING_STATES[0]!;
}

export const PRICING_PATH = '/demo/pricing';
export const FRONT_PATH = '/demo/front-pricing';

/** Each loading frame and the loaded one it becomes, for the same country, language and offer (sc-218500). */
export const STEADY_PAIRS = [
  { offer: 'Offer active', loading: 'loading', loaded: 'gb' },
  { offer: 'Offer ended', loading: 'loading-after', loaded: 'after-offer' },
] as const;

/** The same pairs where the provider gives no rate (sc-219436). */
export const NO_RATE_PAIRS = [
  { offer: 'Offer active', loading: 'br-loading', loaded: 'br-no-rate' },
  { offer: 'Offer ended', loading: 'br-loading-after', loaded: 'br-no-rate-after' },
] as const;

export function steadyPath(state: string, lang: PricingLang, region: 'GB' | 'BR' = 'GB'): string {
  return `${PRICING_PATH}?state=${state}&browser=${lang}-${region}`;
}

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
  {
    name: 'Pricing, loading and loaded in the United Kingdom: every row holds still (sc-218500)',
    states: STEADY_PAIRS.flatMap(({ offer, loading, loaded }) =>
      PAGE_LANGS.flatMap((lang) => [
        { to: steadyPath(loading, lang), name: `${offer}, ${lang}: loading` },
        { to: steadyPath(loaded, lang), name: `${offer}, ${lang}: loaded` },
      ]),
    ),
  },
  {
    name: 'Pricing, loading and loaded in Brazil, where the provider gives no rate: every row holds still (sc-219436)',
    states: NO_RATE_PAIRS.flatMap(({ offer, loading, loaded }) =>
      PAGE_LANGS.flatMap((lang) => [
        { to: steadyPath(loading, lang, 'BR'), name: `${offer}, ${lang}: loading` },
        { to: steadyPath(loaded, lang, 'BR'), name: `${offer}, ${lang}: loaded` },
      ]),
    ),
  },
];
