import { numberFormat } from '@soirely/domain';

import type { Lang } from './credits.ts';
import type { DemoLink } from './settings.ts';

/** The three rates the view shows for a country, in sc-3934's names: "per message" is WhatsApp's utility category, and service is priced as utility. */
export const RATES = ['sms', 'utility', 'marketing'] as const;

export type RateKey = (typeof RATES)[number];

type Cells = Readonly<Record<string, number>>;

export interface Version {
  name: string;
  from: string;
  sms: Cells;
  utility: Cells;
  marketing: Cells;
}

export type Market = 'apac' | 'de';

/** A WhatsApp rate card (sc-149052): Meta's USD price per message by market, in micro-dollars, applying from Meta's date or from its load, whichever is later. */
export interface RateCard {
  name: string;
  applies: string;
  loaded: string;
  utility: Readonly<Partial<Record<Market, number>>>;
  marketing: Readonly<Partial<Record<Market, number>>>;
}

export interface World {
  now: string;
  versions: readonly Version[];
  cards: readonly RateCard[];
}

export const MICRO_PER_CREDIT = 6300;

export function creditsFor(microDollars: number): number {
  return Math.max(0, Math.ceil(microDollars / MICRO_PER_CREDIT));
}

export const IN_FORCE: Version = {
  name: '2026-10-19',
  from: '2026-10-19T00:00:00Z',
  sms: { US: 2, GB: 9, DE: 18, FR: 13, ES: 14, PT: 8, BR: 10, MX: 29, CO: 10, ZA: 22, NG: 62 },
  utility: { US: 1, GB: 5, DE: 9, FR: 5, ES: 4, PT: 3, BR: 2, MX: 2, CO: 1, ZA: 2, NG: 2 },
  marketing: { GB: 12, BR: 12, NG: 10 },
};

const MARKETS: Readonly<Record<string, Market>> = { AU: 'apac', DE: 'de' };

/** sc-149052's QA stand-in, in force from 1 Oct 2026: stand-in prices that give the AC's credits (Australia 2 and 14, Germany's marketing 22), not Meta's. */
export const STAND_IN: RateCard = {
  name: 'QA stand-in',
  applies: '2026-10-01T00:00:00Z',
  loaded: '2026-10-01T00:00:00Z',
  utility: { apac: 11_300, de: 52_000 },
  marketing: { apac: 84_200, de: 136_500 },
};

const NOW = '2026-12-11T10:00:00Z';

export const RISE_CARD: RateCard = {
  ...STAND_IN,
  name: 'Coming rise',
  applies: '2026-12-13T00:00:00Z',
  loaded: NOW,
  marketing: { ...STAND_IN.marketing, apac: 96_800 },
};

const BACK_CARD: RateCard = {
  ...STAND_IN,
  name: 'Back down',
  applies: '2027-01-01T00:00:00Z',
  loaded: NOW,
};

const DROPS_DE_SMS: Version = {
  ...IN_FORCE,
  name: '2026-12-15',
  from: '2026-12-15T00:00:00Z',
  sms: Object.fromEntries(Object.entries(IN_FORCE.sms).filter(([country]) => country !== 'DE')),
};

export const TODAY: World = { now: NOW, versions: [IN_FORCE], cards: [STAND_IN] };

const latest = <T>(all: readonly T[], from: (one: T) => string, at: string): T | null =>
  all
    .filter((one) => from(one) <= at)
    .sort((a, b) => from(a).localeCompare(from(b)))
    .at(-1) ?? null;

export const appliesFrom = (card: RateCard): string =>
  card.loaded > card.applies ? card.loaded : card.applies;

export type Source = 'version' | 'card' | 'rule';

/** What a send at `at` is charged for one part or message: the version's cell, else for WhatsApp the card's, else no figure (the rule). */
export function figureAt(
  world: World,
  country: string,
  rate: RateKey,
  at: string,
): { figure: number | null; source: Source } {
  const version = latest(world.versions, (one) => one.from, at);
  const listed = version?.[rate][country];
  if (listed != null) return { figure: listed, source: 'version' };
  const market = MARKETS[country];
  if (rate === 'sms' || market == null) return { figure: null, source: 'rule' };
  const loaded = world.cards.filter((card) => card.loaded <= world.now);
  const price = latest(loaded, appliesFrom, at)?.[rate][market];

  return price == null
    ? { figure: null, source: 'rule' }
    : { figure: creditsFor(price), source: 'card' };
}

export interface Change {
  from: string;
  figure: number | null;
  was: number | null;
  source: Source;
}

export interface Rate {
  key: RateKey;
  figure: number | null;
  changes: readonly Change[];
}

function changeDays(world: World): string[] {
  const days = [
    ...world.versions.map((one) => one.from),
    ...world.cards.filter((card) => card.loaded <= world.now).map(appliesFrom),
  ].filter((day) => day > world.now);

  return [...new Set(days)].sort();
}

/** A rate now, and each coming change to it, earliest first: a line only where its figure differs from the one before it. */
export function rateOf(world: World, country: string, key: RateKey): Rate {
  const { figure } = figureAt(world, country, key, world.now);
  const changes: Change[] = [];
  let was = figure;
  for (const day of changeDays(world)) {
    const next = figureAt(world, country, key, day);
    if (next.figure === was) continue;
    changes.push({ from: day, figure: next.figure, was, source: next.source });
    was = next.figure;
  }

  return { key, figure, changes };
}

export function ratesOf(world: World, country: string): Rate[] {
  return RATES.map((key) => rateOf(world, country, key));
}

function pricedCountries(world: World): string[] {
  const listed = world.versions.flatMap((one) => [
    ...Object.keys(one.utility),
    ...Object.keys(one.marketing),
  ]);

  return [...new Set([...listed, ...Object.keys(MARKETS)])];
}

/** The Credits card's line: the earliest day a loaded card starts to apply and raises a WhatsApp rate a send would be charged; null when cards only lower rates or change listed cells. */
export function whatsAppRiseDay(world: World): string | null {
  const cardDays = new Set(
    world.cards
      .filter((card) => card.loaded <= world.now)
      .map(appliesFrom)
      .filter((day) => day > world.now),
  );
  const days = pricedCountries(world).flatMap((country) =>
    (['utility', 'marketing'] as const).flatMap((key) =>
      rateOf(world, country, key)
        .changes.filter(
          (change) =>
            change.source === 'card' &&
            cardDays.has(change.from) &&
            change.was != null &&
            change.figure != null &&
            change.figure > change.was,
        )
        .map((change) => change.from),
    ),
  );

  return days.sort()[0] ?? null;
}

export const ORG_COUNTRY = 'GB';

export const ORG_ZONE = 'Europe/London';

export function longDay(at: string, locale: string, timeZone = ORG_ZONE): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone }).format(new Date(at));
}

const plural = (n: number, locale: string) => new Intl.PluralRules(locale).select(n);
const num = (n: number, locale: string) => numberFormat(locale).format(n);

function credits(n: number, lang: Lang, locale: string): string {
  if (lang === 'en')
    return `${num(n, locale)} ${plural(n, locale) === 'one' ? 'credit' : 'credits'}`;
  const form = plural(n, locale);

  return `${num(n, locale)} ${form === 'one' ? 'crédit' : form === 'many' ? 'de crédits' : 'crédits'}`;
}

/** The rule's figures, written for the reader's locale and never into the string. */
export function ruleFigures(lang: Lang, locale: string) {
  const divisor = numberFormat(locale, { minimumFractionDigits: 4 }).format(
    MICRO_PER_CREDIT / 1_000_000,
  );
  const price = numberFormat(locale, {
    style: 'currency',
    currency: 'USD',
    currencyDisplay: 'code',
    minimumFractionDigits: 4,
  }).format(84_200 / 1_000_000);

  return { divisor, price, credits: credits(creditsFor(84_200), lang, locale) };
}

export const PROVIDER_PAGES = {
  twilio: 'https://www.twilio.com/en-us/sms/pricing/us',
  meta: 'https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing',
} as const;

/** The board's English and, for length at 320 only, French; `[en]` owns the words and l10n the French. */
export const RATES_WORDS = {
  en: {
    title: 'Message rates',
    open: 'Message rates',
    close: 'Close',
    country: 'Country',
    rate: {
      sms: (country: string) => `SMS, ${country}, per part`,
      utility: (country: string) => `WhatsApp, ${country}, per message`,
      marketing: (country: string) => `WhatsApp, ${country}, per marketing message`,
    },
    credits: (n: number, locale: string) => credits(n, 'en', locale),
    byRule: 'Priced by the rule below',
    from: (date: string, figure: string) => `From ${date}: ${figure}`,
    fromRule: (date: string) => `From ${date}: priced by the rule below.`,
    rule: (divisor: string, price: string, count: string) =>
      `Countries not on our list are priced from the provider’s published price in US dollars: the price ÷ ${divisor}, rounded up to whole credits. For example, ${price} is ${count}. Texts follow Twilio’s list price when the text is priced. WhatsApp follows Meta’s rate card from the date each card applies. Rates go down as well as up. A message already reserved keeps its price.`,
    twilio: 'Twilio’s SMS prices',
    meta: 'Meta’s WhatsApp prices',
    newTab: '(opens in a new tab)',
    loading: 'Loading message rates…',
    failed: 'Message rates did not load.',
    whatsAppRise: (date: string) => `WhatsApp rates for some countries change on ${date}.`,
    packsCountry: 'What a message costs depends on the country.',
  },
  fr: {
    title: 'Tarifs des messages',
    open: 'Tarifs des messages',
    close: 'Fermer',
    country: 'Pays',
    rate: {
      sms: (country: string) => `SMS, ${country}, par segment`,
      utility: (country: string) => `WhatsApp, ${country}, par message`,
      marketing: (country: string) => `WhatsApp, ${country}, par message marketing`,
    },
    credits: (n: number, locale: string) => credits(n, 'fr', locale),
    byRule: 'Tarifé selon la règle ci-dessous',
    from: (date: string, figure: string) => `À partir du ${date}\u00a0: ${figure}`,
    fromRule: (date: string) => `À partir du ${date}\u00a0: tarifé selon la règle ci-dessous.`,
    rule: (divisor: string, price: string, count: string) =>
      `Les pays absents de notre liste sont tarifés à partir du prix publié par le prestataire en dollars américains\u00a0: le prix ÷ ${divisor}, arrondi au crédit entier supérieur. Par exemple, ${price} donne ${count}. Les SMS suivent le prix catalogue de Twilio au moment où le SMS est tarifé. WhatsApp suit la grille tarifaire de Meta à partir de la date où chaque grille s’applique. Les tarifs peuvent baisser comme augmenter. Un message déjà réservé garde son prix.`,
    twilio: 'Tarifs SMS de Twilio',
    meta: 'Tarifs WhatsApp de Meta',
    newTab: '(s’ouvre dans un nouvel onglet)',
    loading: 'Chargement des tarifs des messages…',
    failed: 'Les tarifs des messages n’ont pas pu être chargés.',
    whatsAppRise: (date: string) => `Les tarifs WhatsApp de certains pays changent le ${date}.`,
    packsCountry: 'Le coût d’un message dépend du pays.',
  },
} as const;

export type Load = 'loading' | 'failed' | 'loaded';

export interface RatesStart {
  world: World;
  country: string;
  load: Load;
  typed: string | null;
  focus: 'picker' | 'link';
}

export const RATES_STATES = [
  'rates',
  'rates-ng',
  'rates-de',
  'rates-au',
  'rates-no-card',
  'rates-rise',
  'rates-fall',
  'rates-two',
  'rates-no-figure',
  'rates-search',
  'rates-loading',
  'rates-failed',
  'rates-keys',
  'a-wa-rise',
  'a-wa-both',
  'a-wa-fall',
  'a-wa-two',
] as const;

export type RatesState = (typeof RATES_STATES)[number];

export function ratesStateOf(raw: string | null): RatesState | null {
  return RATES_STATES.find((state) => state === raw) ?? null;
}

const RISE: World = { ...TODAY, cards: [STAND_IN, RISE_CARD] };
const TWO: World = { ...TODAY, cards: [STAND_IN, RISE_CARD, BACK_CARD] };
const FALL: World = {
  ...TODAY,
  cards: [{ ...RISE_CARD, applies: STAND_IN.applies, loaded: STAND_IN.loaded }, BACK_CARD],
};
const NO_CARD: World = { ...TODAY, cards: [] };
const NO_FIGURE: World = { ...TODAY, versions: [IN_FORCE, DROPS_DE_SMS] };

export function worldOf(state: string | null): World {
  switch (state) {
    case 'rates-rise':
    case 'a-wa-rise':
    case 'a-wa-both':
      return RISE;
    case 'rates-fall':
    case 'a-wa-fall':
      return FALL;
    case 'rates-two':
    case 'a-wa-two':
      return TWO;
    case 'rates-no-card':
      return NO_CARD;
    case 'rates-no-figure':
      return NO_FIGURE;
    default:
      return TODAY;
  }
}

export function ratesStartOf(state: string | null): RatesStart | null {
  const world = worldOf(state);
  const start = (country: string, more: Partial<RatesStart> = {}): RatesStart => ({
    world,
    country,
    load: 'loaded',
    typed: null,
    focus: 'picker',
    ...more,
  });
  switch (state) {
    case 'rates':
      return start(ORG_COUNTRY);
    case 'rates-ng':
      return start('NG');
    case 'rates-de':
    case 'rates-no-card':
    case 'rates-no-figure':
      return start('DE');
    case 'rates-au':
    case 'rates-rise':
    case 'rates-fall':
    case 'rates-two':
      return start('AU');
    case 'rates-search':
      return start(ORG_COUNTRY, { typed: 'aus' });
    case 'rates-loading':
      return start(ORG_COUNTRY, { load: 'loading' });
    case 'rates-failed':
      return start(ORG_COUNTRY, { load: 'failed' });
    case 'rates-keys':
      return start('AU', { focus: 'link' });
    default:
      return null;
  }
}

const at = (state: RatesState | 'a', name: string, more = ''): DemoLink => ({
  to: `/demo/settings/plan-and-billing?state=${state}${more}`,
  name,
});

export const RATES_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'The Message rates view',
    states: [
      at('rates', 'Opened from the Credits card: the United Kingdom, the organisation’s country'),
      at('rates-ng', 'Nigeria: every rate from the unit-cost version (62, 2, 10)'),
      at('rates-de', 'Germany: WhatsApp 9 from the version, marketing 22 from the card'),
      at('rates-au', 'Australia: SMS by the rule, WhatsApp 2 and marketing 14 from the card'),
      at('rates-no-card', 'No card in force: Germany’s marketing by the rule'),
      at('rates-search', 'The picker open, “aus” typed'),
      at('rates-keys', 'Keyboard: focus on Twilio’s link (Tab to Meta’s, Shift+Tab to the picker)'),
      at('rates', 'An Administrator sees it too', '&as=julien'),
    ],
  },
  {
    name: 'Coming changes',
    states: [
      at('rates-rise', 'A coming rise: Australia’s marketing 14, from 13 December 16'),
      at('rates-fall', 'A coming fall: Australia’s marketing 16, from 1 January 14'),
      at('rates-two', 'Two coming changes to one rate, earliest first'),
      at('rates-no-figure', 'A coming change that leaves no figure: Germany’s SMS'),
    ],
  },
  {
    name: 'Loading and failure',
    states: [
      at('rates-loading', 'Loading message rates…'),
      at('rates-failed', 'Message rates did not load, the page untouched'),
    ],
  },
  {
    name: 'The Credits card',
    states: [
      at('a', 'Message rates on the Credits card, no coming WhatsApp rise'),
      at('a-wa-rise', 'A card raises a WhatsApp rate: the line with Message rates'),
      at('a-wa-both', 'Beside sc-3934’s “Credit costs change on…”'),
      at('a-wa-fall', 'A card that only lowers rates: no line'),
      at('a-wa-two', 'Two coming cards: the rise’s date, the earliest'),
      at('a', 'An Administrator: Message rates, no Add credits', '&as=julien'),
    ],
  },
  {
    name: 'Before buying a pack',
    states: [
      {
        to: '/demo/settings/plan-and-billing?state=packs',
        name: 'The packs’ note ends with Message rates',
      },
      {
        to: '/demo/settings/plan-and-billing?state=packs_rates',
        name: 'Message rates opened from the packs',
      },
    ],
  },
  {
    name: 'At 320 px, in French length',
    states: [
      at('rates-au', 'Australia in French', '&lang=fr'),
      at('rates-two', 'Two coming changes in French', '&lang=fr'),
      at('rates-failed', 'Did not load, in French', '&lang=fr'),
      at('a-wa-both', 'The Credits card’s two lines in French', '&lang=fr'),
    ],
  },
];
