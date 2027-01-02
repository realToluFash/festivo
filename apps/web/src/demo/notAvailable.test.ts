import { describe, expect, it } from 'vitest';

import {
  CUBAN_BROWSER,
  changeLine,
  isNotAvailable,
  notAvailableLine,
  startingCountry,
} from './notAvailable.ts';

const LINE = 'Soirely isn’t available in this country.';

describe('a country Soirely is not available in (sc-150613, sc-158854)', () => {
  it('refuses every not-sold row in any case, with spaces around it, in one line naming none', () => {
    for (const code of ['CU', ' cu ', 'Iq', 'VE', 'AQ', 'BQ', 'CW', 'SX', 'RU', 'SY'])
      expect(notAvailableLine(code)).toBe(LINE);
    expect(isNotAvailable('ve')).toBe(true);
  });

  it('refuses no other country, Nigeria and Ukraine included, and nothing chosen', () => {
    for (const code of ['NG', 'GB', 'PT', 'FR', 'US', 'UA', 'BR', 'GH', 'KE', 'ZA'])
      expect(notAvailableLine(code)).toBeNull();
    expect(notAvailableLine(null)).toBeNull();
    expect(notAvailableLine('')).toBeNull();
  });

  it('refuses a change to Cuba in General, never Cuba kept as it was, and lets Nigeria through', () => {
    expect(changeLine('GB', 'CU')).toBe(LINE);
    expect(changeLine('CU', 'CU')).toBeNull();
    expect(changeLine('CU', 'GB')).toBeNull();
    expect(changeLine('GB', 'NG')).toBeNull();
  });

  it('starts on Cuba in a Spanish (Cuba) browser, and on the sample elsewhere, Nigeria included', () => {
    expect(startingCountry(CUBAN_BROWSER, 'GB')).toBe('CU');
    expect(startingCountry(['es-VE'], 'GB')).toBe('VE');
    expect(startingCountry(['en-NG'], 'GB')).toBe('GB');
    expect(startingCountry(['en-US'], 'GB')).toBe('GB');
    expect(startingCountry([], 'GB')).toBe('GB');
  });
});
