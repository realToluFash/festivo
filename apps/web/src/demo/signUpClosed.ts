import { FRONT_PAGE_PATH } from './frontPage.ts';
import { PRICING_PATH, type PricingLang } from './pricing.ts';
import type { DemoLink } from './settings.ts';

/** The site is public but nobody can create an account yet (sc-202137): Get started, /register and a refused sign-up all come here. */

export interface ClosedWords {
  title: string;
  body: string;
  pricing: string;
  /** Before the address, which is the link. */
  questions: string;
}

/** Proposed; [bracketed] until l10n writes them. No date, no offer, nothing to fill in. */
export const CLOSED_WORDS: Record<PricingLang, ClosedWords> = {
  en: {
    title: 'Soirely is not open yet',
    body: 'You can’t create an account for now. Pricing shows what each plan includes.',
    pricing: 'See Pricing',
    questions: 'Questions? Email',
  },
  es: {
    title: '[Soirely todavía no está abierto]',
    body: '[Por ahora no puedes crear una cuenta. En Precios verás qué incluye cada plan.]',
    pricing: '[Ver Precios]',
    questions: '[¿Tienes preguntas? Escribe a]',
  },
  fr: {
    title: '[Soirely n’est pas encore ouvert]',
    body: '[Vous ne pouvez pas créer de compte pour le moment. La page Tarifs montre ce que comprend chaque formule.]',
    pricing: '[Voir les Tarifs]',
    questions: '[Des questions\u00a0? Écrivez à]',
  },
  pt: {
    title: '[O Soirely ainda não está aberto]',
    body: '[Por agora, não é possível criar uma conta. Em Preços pode ver o que cada plano inclui.]',
    pricing: '[Ver Preços]',
    questions: '[Tem perguntas? Escreva para]',
  },
};

export const CLOSED_PATH = '/demo/sign-up-closed';

export function closedPath(lang: PricingLang = 'en'): string {
  return lang === 'en' ? CLOSED_PATH : `${CLOSED_PATH}?state=${lang}`;
}

/** Where Get started leads: the closed page while `?signUp=closed` is on the address, the form otherwise. */
export function getStartedPath(params: URLSearchParams, lang: PricingLang): string {
  return params.get('signUp') === 'closed' ? closedPath(lang) : '/demo/create-account';
}

/** Pricing in the page's language, its Get started still closed. */
export function pricingFromClosed(lang: PricingLang): string {
  return `${PRICING_PATH}?state=${lang === 'en' ? 'gb' : lang}&signUp=closed`;
}

/** Where the front page's Pricing leads: still closed while `?signUp=closed` is on the address. */
export function pricingPathFrom(params: URLSearchParams, lang: PricingLang): string {
  return params.get('signUp') === 'closed' ? pricingFromClosed(lang) : PRICING_PATH;
}

export const CLOSED_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'Sign-up closed, in place of Create your account',
    states: [
      { to: closedPath(), name: 'English' },
      { to: closedPath('es'), name: 'Spanish' },
      { to: closedPath('fr'), name: 'French' },
      { to: closedPath('pt'), name: 'Portuguese' },
    ],
  },
  {
    name: 'The ways to it, each pressed from its own page',
    states: [
      { to: `${FRONT_PAGE_PATH}?state=en&signUp=closed`, name: 'The front page’s Get started' },
      { to: pricingFromClosed('en'), name: 'Pricing’s Get started' },
      {
        to: '/demo/create-account?page=register&state=closed',
        name: 'The form was already open: Create account, Google or Apple is refused',
      },
    ],
  },
];
