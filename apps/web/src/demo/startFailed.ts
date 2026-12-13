import type { LocaleCode } from '@soirely/domain';

import type { Scheme } from '../scheme.ts';
import { type StartWords, startWords } from '../startLanguage.ts';

import type { DemoLink } from './settings.ts';

/** [l10n]'s words (#162399, #162400), the catalogues' `startFailed` block, as the product shows them. */
export const WORDS: Record<'en' | 'es' | 'fr' | 'pt', StartWords> = {
  en: startWords('en'),
  es: startWords('es'),
  fr: startWords('fr'),
  pt: startWords('pt'),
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
