import { LOCALE_CODES, type LocaleCode } from '@soirely/domain';

import type { Scheme } from '../scheme.ts';

import type { DemoLink } from './settings.ts';

/** The words, bundled: they show with no connection, so nothing about them is fetched (sc-162066). */
export interface StartWords {
  line: string;
  tryAgain: string;
  trying: string;
}

/** [l10n]'s words (#162399, #162400), the catalogue's `startFailed` block; the buttons are its `tryAgain` and `tryingAgain`. */
export const WORDS: Record<'en' | 'es' | 'fr' | 'pt', StartWords> = {
  en: {
    line: 'Soirely could not open. Check your connection, then try again.',
    tryAgain: 'Try again',
    trying: 'Trying again…',
  },
  es: {
    line: 'Soirely no se ha podido abrir. Compruebe su conexión y vuelva a intentarlo.',
    tryAgain: 'Reintentar',
    trying: 'Intentándolo de nuevo…',
  },
  fr: {
    line: 'Soirely n’a pas pu s’ouvrir. Vérifiez votre connexion, puis réessayez.',
    tryAgain: 'Réessayer',
    trying: 'Nouvelle tentative…',
  },
  pt: {
    line: 'Não foi possível abrir a Soirely. Verifique a ligação e tente novamente.',
    tryAgain: 'Tentar novamente',
    trying: 'A tentar novamente…',
  },
};

export const EN = WORDS.en;

/** One try's sample length: the product's waits up to 15 seconds for config.json. */
export const TRY_MS = 2500;

export const STATE_KEYS = [
  'failed',
  'trying',
  'again',
  'focus',
  'violet',
  'garden',
  'es',
  'es-trying',
  'fr',
  'pt',
] as const;
export type StateKey = (typeof STATE_KEYS)[number];

export interface Opening {
  trying: boolean;
  /** Tried once already and failed: the status says the line again. */
  again: boolean;
  focused: boolean;
  /** The palette this browser last showed; null wears whatever the demo has. Light only, as all of Soirely is. */
  scheme: Scheme | null;
  words: StartWords;
  lang: LocaleCode;
}

export function openingOf(key: string | null): Opening {
  const base: Opening = {
    trying: false,
    again: false,
    focused: false,
    scheme: null,
    words: EN,
    lang: 'en',
  };

  switch (key) {
    case 'trying':
      return { ...base, trying: true, focused: true };
    case 'again':
      return { ...base, again: true, focused: true };
    case 'focus':
      return { ...base, focused: true };
    case 'violet':
      return { ...base, scheme: 'violet' };
    case 'garden':
      return { ...base, scheme: 'garden' };
    case 'es':
    case 'fr':
    case 'pt':
      return { ...base, words: WORDS[key], lang: key };
    case 'es-trying':
      return { ...base, words: WORDS.es, lang: 'es', trying: true, focused: true };
    default:
      return base;
  }
}

/** A tag Soirely offers, by its language: `pt-BR` is Portuguese; `de` is none. */
export function offered(tag: string | null | undefined): LocaleCode | null {
  const language = tag?.trim().toLowerCase().split(/[-_]/)[0] ?? '';

  return LOCALE_CODES.find((code) => code === language) ?? null;
}

/** The AC's order: `lang` in the address on /terms and /privacy, Soirely's own choice on this browser, the browser's, then English. */
export function startLanguage({
  path,
  search,
  chosen,
  browser,
}: {
  path: string;
  search: string;
  chosen: string | null;
  browser: readonly string[];
}): LocaleCode {
  const legal = /^\/(terms|privacy)\/?$/.test(path);
  const fromAddress = legal ? offered(new URLSearchParams(search).get('lang')) : null;
  const fromBrowser = browser.map(offered).find((code) => code != null) ?? null;

  return fromAddress ?? offered(chosen) ?? fromBrowser ?? 'en';
}

const NAMES: Record<StateKey, string> = {
  failed: 'The message',
  trying: 'Try again pressed: busy',
  again: 'Failed again after trying',
  focus: 'Keyboard focus on Try again',
  violet: 'Violet, as on a browser that has shown no palette',
  garden: 'Garden, the palette this browser last showed',
  es: 'Spanish, the longest line',
  'es-trying': 'Spanish, busy',
  fr: 'French',
  pt: 'Portuguese',
};

export const START_FAILED_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'Soirely could not open',
    states: STATE_KEYS.map((key) => ({
      to: `/demo/start-failed?state=${key}`,
      name: NAMES[key],
    })),
  },
];
