import { describe, expect, it } from 'vitest';

import { countryInSentence } from './countryInSentence.ts';

describe('countryInSentence', () => {
  it.each([
    ['US', 'en', 'the United States'],
    ['GB', 'en-GB', 'the United Kingdom'],
    ['CA', 'en', 'Canada'],
    ['NG', 'en', 'Nigeria'],
    ['US', 'es', 'Estados Unidos'],
    ['US', 'fr', 'États-Unis'],
    ['ZZ', 'en', 'ZZ'],
  ])('names %s in %s as %s', (code, locale, named) => {
    expect(countryInSentence(code, locale)).toBe(named);
  });
});
