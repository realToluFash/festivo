import type { LayoutKind } from '../../layout/classify.ts';

/** The welcome screen's Language sheet as sc-77159 draws it: opened in English, opened in French, and French with Done on the row under the title. */
export const LANGUAGE_STATES = [
  'language',
  'languageFr',
  'languageFrUnder',
  'languageLineGoes',
] as const;

export type LanguageState = (typeof LANGUAGE_STATES)[number];

export interface LanguageStart {
  open: boolean;
  /** The language the demo starts in; null keeps the app's own. */
  locale: string | null;
  /** Done on the row under the title whatever the row measures, so a review sees the rule's second row where English and French never reach it. */
  doneUnder: boolean;
  /** The line under the title is there only the way up the tablet was when the demo opened, so TalkBack has an item that cannot be restored after a turn. */
  lineGoes: boolean;
}

export function languageStart(state: string | undefined): LanguageStart {
  switch (state) {
    case 'language':
      return { open: true, locale: 'en', doneUnder: false, lineGoes: false };
    case 'languageFr':
      return { open: true, locale: 'fr', doneUnder: false, lineGoes: false };
    case 'languageFrUnder':
      return { open: true, locale: 'fr', doneUnder: true, lineGoes: false };
    case 'languageLineGoes':
      return { open: false, locale: 'en', doneUnder: false, lineGoes: true };
    default:
      return { open: false, locale: null, doneUnder: false, lineGoes: false };
  }
}

export function lineShown(lineGoes: boolean, openedIn: LayoutKind, now: LayoutKind): boolean {
  return !lineGoes || openedIn === now;
}
