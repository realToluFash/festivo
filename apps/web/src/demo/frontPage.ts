import i18next from 'i18next';

import type { FrontPageWords } from '../routes/public/FrontPageContent.tsx';
import { frontPageWords } from '../routes/public/frontPageWords.ts';
import { REFUND_POLICY } from './legal.ts';
import { OFFER, type PricingLang } from './pricing.ts';
import type { DemoLink } from './settings.ts';

export interface FrontWords extends FrontPageWords {
  founding: (date: string) => string;
  signIn: string;
  status: string;
  contact: string;
  terms: string;
  privacy: string;
  refund: string;
  footerLinks: string;
  language: string;
  automatic: string;
}

/** The footer's Contact (sc-201508), [bracketed] until l10n writes it. */
const CONTACT: Record<PricingLang, string> = {
  en: 'Contact',
  es: '[Contacto]',
  fr: '[Contact]',
  pt: '[Contacto]',
};

/** What a screen reader calls the footer's links (sc-201508), [bracketed] until l10n writes it. */
const FOOTER_LINKS: Record<PricingLang, string> = {
  en: 'Policies and service status',
  es: '[Políticas y estado del servicio]',
  fr: '[Politiques et état du service]',
  pt: '[Políticas e estado do serviço]',
};

/** The front page's words as / maps them (frontPageWords), plus the header and founding line the demo draws around them. */
export function frontWords(lang: PricingLang): FrontWords {
  const t = i18next.getFixedT(lang);
  return {
    ...frontPageWords(t),
    founding: (date) => t('frontPage.founding', { date }),
    signIn: t('public.signIn'),
    status: t('status.title'),
    contact: CONTACT[lang],
    terms: t('legal.terms'),
    privacy: t('legal.privacy'),
    refund: REFUND_POLICY[lang],
    footerLinks: FOOTER_LINKS[lang],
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
