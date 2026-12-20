import i18next from 'i18next';

import { OFFER, type PricingLang } from './pricing.ts';
import type { DemoLink } from './settings.ts';

export interface FrontSupport {
  heading: string;
  proof: string;
}

export interface FrontWords {
  headline: string;
  line: string;
  supports: readonly [FrontSupport, FrontSupport, FrontSupport];
  getStarted: string;
  pricing: string;
  founding: (date: string) => string;
  secondHeading: string;
  secondOrder: readonly [string, string, string];
  signIn: string;
  status: string;
  language: string;
  automatic: string;
}

/** The production catalogue's words, the same keys the front page (/) reads in Home.tsx, so the demo shows l10n's es, fr and pt as they land. */
export function frontWords(lang: PricingLang): FrontWords {
  const t = i18next.getFixedT(lang);
  return {
    headline: t('frontPage.headline'),
    line: t('frontPage.line'),
    supports: [
      { heading: t('frontPage.answersHeading'), proof: t('frontPage.answersProof') },
      { heading: t('frontPage.seatingHeading'), proof: t('frontPage.seatingProof') },
      { heading: t('frontPage.doorHeading'), proof: t('frontPage.doorProof') },
    ],
    getStarted: t('public.getStarted'),
    pricing: t('public.pricing'),
    founding: (date) => t('frontPage.founding', { date }),
    secondHeading: t('frontPage.secondHeading'),
    secondOrder: [t('frontPage.budget'), t('frontPage.returningClient'), t('frontPage.languages')],
    signIn: t('public.signIn'),
    status: t('status.title'),
    language: t('language.label'),
    automatic: t('language.automatic'),
  };
}

/** 13 Dec 2026 at noon UTC, the day the story was drawn. */
export const FRONT_TODAY = Date.UTC(2026, 11, 13, 12);

export interface FrontState {
  key: string;
  name: string;
  /** The sample browser's language, which Automatic follows and Pricing's dates are written for; `?browser=` overrides it. */
  browser: string;
  today: number;
  askUp?: boolean;
}

export const FRONT_STATES: readonly FrontState[] = [
  {
    key: 'en',
    name: 'English: at 1280 × 800 the supports sit above the ask; at 390 and 320 the ask sits under the line',
    browser: 'en-GB',
    today: FRONT_TODAY,
  },
  {
    key: 'fr',
    name: 'French, about 30% longer: the fold at 1280 × 800, 390 and 320',
    browser: 'fr-FR',
    today: FRONT_TODAY,
  },
  {
    key: 'es',
    name: 'Spanish, as Automatic gives an es-ES browser',
    browser: 'es-ES',
    today: FRONT_TODAY,
  },
  {
    key: 'pt',
    name: 'Portuguese, as Automatic gives a pt-PT browser',
    browser: 'pt-PT',
    today: FRONT_TODAY,
  },
  {
    key: 'after-offer',
    name: 'From 16 Apr 2027 (UTC): the founding line gone, nothing in its place, the ask unchanged',
    browser: 'en-GB',
    today: OFFER.endsBefore,
  },
  {
    key: 'no-room',
    name: 'Where the supports do not fit above the ask, at any width (the AC’s rule): the ask under the line, the supports after it. The demo does this by itself in any window too short for them',
    browser: 'fr-FR',
    today: FRONT_TODAY,
    askUp: true,
  },
  {
    key: 'signed-in',
    name: 'Signed in: the same page, as / does not read the session',
    browser: 'en-GB',
    today: FRONT_TODAY,
  },
];

export function frontStateOf(key: string | null): FrontState {
  return FRONT_STATES.find((one) => one.key === key) ?? FRONT_STATES[0]!;
}

export const FRONT_PAGE_PATH = '/demo/front-page';

export const FRONT_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'The front page: what Soirely does for a planner’s guest list, with the price a click away (sc-166422). Get started, then Back, plays sc-23146’s arrival',
    states: FRONT_STATES.map(({ key, name }) => ({
      to: `${FRONT_PAGE_PATH}?state=${key}`,
      name,
    })),
  },
];
