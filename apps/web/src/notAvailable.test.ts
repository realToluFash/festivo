import i18next from 'i18next';
import { describe, expect, it } from 'vitest';

import { isNotAvailable, notAvailableLine } from './notAvailable.ts';

describe('the countries Soirely is not available in (sc-150613)', () => {
  it('refuses Nigeria in any case and with spaces, and no other country', () => {
    expect(isNotAvailable(' ng ')).toBe(true);
    expect(isNotAvailable('GB')).toBe(false);
    expect(isNotAvailable(null)).toBe(false);
    expect(notAvailableLine('NG', 'en', i18next.t)).toBe('Soirely isn’t available in Nigeria.');
    expect(notAvailableLine('GH', 'en', i18next.t)).toBeNull();
  });
});
