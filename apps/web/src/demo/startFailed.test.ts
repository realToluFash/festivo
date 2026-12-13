import { describe, expect, it } from 'vitest';

import { EN, WORDS, openingOf } from './startFailed.ts';

describe('the states the board draws', () => {
  it('opens on the message, in English', () => {
    expect(openingOf(null)).toMatchObject({ trying: false, again: false, words: EN, lang: 'en' });
  });

  it('holds Try again busy, with focus where the press left it', () => {
    expect(openingOf('trying')).toMatchObject({ trying: true, focused: true });
    expect(openingOf('es-trying')).toMatchObject({ trying: true, words: WORDS.es, lang: 'es' });
  });

  it('has a state for each language, Spanish the longest line', () => {
    for (const lang of ['es', 'fr', 'pt'] as const) {
      expect(openingOf(lang)).toMatchObject({ words: WORDS[lang], lang });
    }

    const longest = Object.values(WORDS).reduce((a, b) => (b.line.length > a.line.length ? b : a));
    expect(longest).toBe(WORDS.es);
  });

  it('writes no em dash', () => {
    for (const words of Object.values(WORDS)) {
      expect(Object.values(words).join(' ')).not.toContain('—');
    }
  });
});
