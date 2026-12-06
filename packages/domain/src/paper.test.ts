import { describe, expect, it } from 'vitest';

import { countryName, usualPaper } from './paper.ts';

describe('usualPaper', () => {
  it('is Letter in each of CLDR’s fourteen US-Letter countries', () => {
    for (const code of [
      'BZ',
      'CA',
      'CL',
      'CO',
      'CR',
      'GT',
      'MX',
      'NI',
      'PA',
      'PH',
      'PR',
      'SV',
      'US',
      'VE',
    ])
      expect(usualPaper(code)).toBe('letter');
  });

  it('is A4 in the United Kingdom, Nigeria, France and Brazil', () => {
    for (const code of ['GB', 'NG', 'FR', 'BR']) expect(usualPaper(code)).toBe('a4');
  });

  it('reads the code case-blind', () => {
    expect(usualPaper('us')).toBe('letter');
    expect(usualPaper('Ca')).toBe('letter');
  });

  it('is A4 for a code CLDR does not know, and for none', () => {
    expect(usualPaper('XX')).toBe('a4');
    expect(usualPaper('')).toBe('a4');
  });
});

describe('countryName', () => {
  it('names the country in the reader’s language', () => {
    expect(countryName('GB', 'en')).toBe('United Kingdom');
    expect(countryName('us', 'en')).toBe('United States');
    expect(countryName('GB', 'fr')).toBe('Royaume-Uni');
  });

  it('shows a code it cannot name as the settings hold it', () => {
    expect(countryName('not a code', 'en')).toBe('not a code');
  });
});
