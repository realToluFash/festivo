import { describe, expect, it } from 'vitest';

import { CLOSED_LANGS, CLOSED_WORDS, SUPPORT, closedLang, closedLinkNote } from './signUpClosed.ts';

describe('sign-up closed (sc-202137)', () => {
  it.each(CLOSED_LANGS)('gives the address and no date or number in %s', (lang) => {
    const words = CLOSED_WORDS[lang];

    expect(words.questions).toContain(SUPPORT);
    expect(Object.values(words).join(' ')).not.toMatch(/\d/u);
  });

  it('marks every word l10n has yet to write', () => {
    for (const lang of ['es', 'fr', 'pt'] as const) {
      const { title, body, pricing, questions } = CLOSED_WORDS[lang];
      for (const words of [title, body, pricing, questions]) expect(words).toMatch(/^\[.+\]$/u);
    }
  });

  it('reads the board’s language, then the app’s, then English', () => {
    expect(closedLang('fr', 'es')).toBe('fr');
    expect(closedLang(undefined, 'es')).toBe('es');
    expect(closedLang('de', 'de')).toBe('en');
  });

  it('names what each link opens on each system', () => {
    expect(closedLinkNote('pricing', 'android')).toMatch(/Chrome Custom Tab/u);
    expect(closedLinkNote('pricing', 'ios')).toMatch(/Safari’s in-app browser/u);
    expect(closedLinkNote('email', 'ios')).toContain(SUPPORT);
  });
});
