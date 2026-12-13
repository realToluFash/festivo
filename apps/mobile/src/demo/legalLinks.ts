import { LOCALES } from '@soirely/domain';

import { tokens } from '../theme/tokens.ts';

/** The web's Terms and Privacy pages (sc-28982), which the app links from Welcome, Create account and Settings (sc-29938). */
export type LegalDoc = 'terms' | 'privacy';

/** The words the web's footer uses (sc-28982). */
export const LEGAL_WORDS: Record<LegalDoc, string> = { terms: 'Terms', privacy: 'Privacy' };

/** The app's own words for a link (`legal.terms`, `legal.privacy`, sc-162095) when given its translator, else the web footer's English. */
export function legalWord(doc: LegalDoc, t: ((key: `legal.${LegalDoc}`) => string) | null) {
  return t == null ? LEGAL_WORDS[doc] : t(`legal.${doc}`);
}

/** Whether Terms · Privacy no longer fits on one line in `room`, as French does at the largest text sizes, and so sits as one link above the other with no dot (sc-74249). */
export function legalStacks(widths: { terms: number; dot: number; privacy: number }, room: number) {
  return room > 0 && widths.terms + widths.dot + widths.privacy > room;
}

/** The width a link's word has on a line of `line`, less the link's padding at each end: a word wider than it steps down rather than break (sc-74249). */
export function legalWordRoom(line: number) {
  return Math.max(0, line - 2 * tokens.spaceLg);
}

export function legalDoc(asked: string | undefined): LegalDoc {
  return asked === 'privacy' ? 'privacy' : 'terms';
}

/** What the demo's note says a link would open: the page, from this build's environment, in the app's language. */
export function linkNote(doc: LegalDoc, locale: string, environment: string, os: string) {
  const language = LOCALES.find((each) => each.code === locale)?.name ?? 'English';
  const browser = os === 'android' ? 'a Chrome Custom Tab' : 'Safari’s in-app browser';

  return {
    title: `Demo: ${LEGAL_WORDS[doc]} opens in the in-app browser`,
    address: `The web app’s /${doc}, from the place this build talks to (${environment}), in ${language}, the app’s language.`,
    browser: `In the app, ${browser} opens over the screen, and closing it comes back to the screen as it was. The page is not built yet.`,
  };
}
