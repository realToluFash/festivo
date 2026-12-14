import i18next from 'i18next';
import { describe, expect, it } from 'vitest';

import { notAvailableLine } from './notAvailable.ts';

const LINE = 'Soirely isn’t available in this country.';

describe('the countries Soirely is not available in (sc-158854)', () => {
  it('says the same line for every country not sold, and nothing for one that is', () => {
    expect(notAvailableLine('CU', i18next.t)).toBe(LINE);
    expect(notAvailableLine(' ve ', i18next.t)).toBe(LINE);
    expect(notAvailableLine('IQ', i18next.t)).toBe(LINE);
    expect(notAvailableLine('NG', i18next.t)).toBeNull();
    expect(notAvailableLine('GH', i18next.t)).toBeNull();
  });
});
