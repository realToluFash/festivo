import type { PricingLang } from './pricing.ts';
import { SAMPLE } from './rules.ts';
import type { DemoLink } from './settings.ts';

const SIGN_IN = '/demo/preview-sign-in';
const RESET = '/demo/preview-reset';

export interface Attempt {
  name: string;
  email: string;
  password: string;
}

export const REVIEWER: Attempt = {
  name: 'the prepared reviewer',
  email: 'reviewer@example.com',
  password: SAMPLE.password,
};

export const REFUSED: readonly Attempt[] = [
  { name: 'an account not approved', email: SAMPLE.email, password: SAMPLE.password },
  { name: 'an unknown email', email: 'nobody@example.com', password: SAMPLE.password },
  { name: 'a wrong password', email: REVIEWER.email, password: 'not the password' },
];

export type ComesBack = 'unapproved' | 'nobody' | 'reviewer';

/** Whose identity Google or Apple verifies, picked under the page. */
export const COMES_BACK: readonly { as: ComesBack; name: string }[] = [
  { as: 'unapproved', name: 'an account not approved' },
  { as: 'nobody', name: 'nobody’s account' },
  { as: 'reviewer', name: 'the prepared reviewer' },
];

export type PreviewState = 'refused' | 'provider-refused';

export function signsIn(email: string, password: string): boolean {
  return email.trim().toLowerCase() === REVIEWER.email && password === REVIEWER.password;
}

export function previewSignInPath(lang: PricingLang = 'en', state?: PreviewState): string {
  return address(SIGN_IN, lang, state);
}

export function previewResetPath(lang: PricingLang = 'en'): string {
  return address(RESET, lang);
}

export function signInPathFrom(params: URLSearchParams, lang: PricingLang): string {
  return params.get('signUp') === 'closed' ? previewSignInPath(lang) : '/demo/sign-in';
}

function address(path: string, lang: PricingLang, state?: string): string {
  const query = new URLSearchParams();
  if (state != null) query.set('state', state);
  if (lang !== 'en') query.set('lang', lang);

  return query.size === 0 ? path : `${path}?${query}`;
}

const LANGUAGES: readonly { lang: PricingLang; name: string }[] = [
  { lang: 'en', name: 'English' },
  { lang: 'es', name: 'Spanish' },
  { lang: 'fr', name: 'French' },
  { lang: 'pt', name: 'Portuguese' },
];

export const PREVIEW_SIGN_IN_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'Sign in, with no Forgot your password?',
    states: LANGUAGES.map(({ lang, name }) => ({ to: previewSignInPath(lang), name })),
  },
  {
    name: 'Sign in, refused: the same for every account, email and password',
    states: LANGUAGES.map(({ lang, name }) => ({ to: previewSignInPath(lang, 'refused'), name })),
  },
  {
    name: 'Back from Google or Apple, refused: an account not approved',
    states: LANGUAGES.map(({ lang, name }) => ({
      to: previewSignInPath(lang, 'provider-refused'),
      name,
    })),
  },
  {
    name: 'Reset your password, opened directly',
    states: LANGUAGES.map(({ lang, name }) => ({ to: previewResetPath(lang), name })),
  },
];
