import i18next from 'i18next';
import { describe, expect, it } from 'vitest';

import { notAvailableLine } from './notAvailable.ts';

describe('the countries Soirely is not available in (sc-150613)', () => {
  it('says why Nigeria is refused, and nothing for another country', () => {
    expect(notAvailableLine('NG', 'en', i18next.t)).toBe('Soirely isn’t available in Nigeria.');
    expect(notAvailableLine(' ng ', 'en', i18next.t)).toBe('Soirely isn’t available in Nigeria.');
    expect(notAvailableLine('GH', 'en', i18next.t)).toBeNull();
  });
});
