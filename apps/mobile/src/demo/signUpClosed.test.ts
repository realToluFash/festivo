import { describe, expect, it } from 'vitest';

import {
  CLOSED_LANGS,
  CLOSED_WORDS,
  SUPPORT,
  closedLang,
  closedPath,
  signInFromClosed,
} from './signUpClosed.ts';

describe('sign-up closed (sc-202137)', () => {
  it.each(CLOSED_LANGS)('gives the address and no date or number in %s', (lang) => {
    const words = CLOSED_WORDS[lang];

    expect(words.questions).toContain(SUPPORT);
    expect(Object.values(words).join(' ')).not.toMatch(/\d/u);
  });

  it('marks every word l10n has yet to write', () => {
    for (const lang of ['es', 'fr', 'pt'] as const) {
      const { title, body, questions } = CLOSED_WORDS[lang];
      for (const words of [title, body, questions]) expect(words).toMatch(/^\[.+\]$/u);
    }
  });

  it('reads the board’s language, then the app’s, then English', () => {
    expect(closedLang('fr', 'es')).toBe('fr');
    expect(closedLang(undefined, 'es')).toBe('es');
    expect(closedLang('de', 'de')).toBe('en');
  });

  it('keeps a join link’s way back through to Sign in', () => {
    const { searchParams } = new URL(closedPath('join'), 'https://demo.test');

    expect(signInFromClosed(searchParams.get('after') ?? undefined)).toBe(
      '/demo/sign-in?after=join',
    );
    expect(closedPath(undefined)).toBe('/demo/sign-up-closed');
    expect(signInFromClosed(undefined)).toBe('/demo/sign-in');
  });

  it('names no plan, price or web page, as the app may not (sc-3948)', () => {
    for (const lang of CLOSED_LANGS) {
      expect(Object.values(CLOSED_WORDS[lang]).join(' ')).not.toMatch(
        /pric|plan|preci|preço|tarif|formule|web/iu,
      );
    }
  });
});
