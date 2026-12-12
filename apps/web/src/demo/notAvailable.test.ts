import { describe, expect, it } from 'vitest';

import {
  NIGERIAN_BROWSER,
  changeLine,
  isNotAvailable,
  notAvailableLine,
  startingCountry,
} from './notAvailable.ts';

const LINE = 'Soirely isn’t available in Nigeria.';

describe('a country Soirely is not available in (sc-150613)', () => {
  it('refuses Nigeria in any case, with spaces around it', () => {
    expect(notAvailableLine('NG')).toBe(LINE);
    expect(notAvailableLine(' ng ')).toBe(LINE);
    expect(isNotAvailable('Ng')).toBe(true);
  });

  it('refuses no other country, and nothing chosen', () => {
    for (const code of ['GB', 'PT', 'FR', 'US', 'BR', 'GH', 'ZA'])
      expect(notAvailableLine(code)).toBeNull();
    expect(notAvailableLine(null)).toBeNull();
    expect(notAvailableLine('')).toBeNull();
  });

  it('refuses a change to Nigeria in General, never Nigeria kept as it was', () => {
    expect(changeLine('GB', 'NG')).toBe(LINE);
    expect(changeLine('NG', 'NG')).toBeNull();
    expect(changeLine('NG', 'GB')).toBeNull();
  });

  it('starts on Nigeria in an English (Nigeria) browser, and on the sample elsewhere', () => {
    expect(startingCountry(NIGERIAN_BROWSER, 'GB')).toBe('NG');
    expect(startingCountry(['en-US'], 'GB')).toBe('GB');
    expect(startingCountry([], 'GB')).toBe('GB');
  });
});
