import { describe, expect, it } from 'vitest';

import { isNotReleased, refusedMove } from './notReleased.ts';

describe('a country Soirely is not released in (sc-150613)', () => {
  it('is Nigeria, in any case and with spaces around it', () => {
    expect([
      isNotReleased('NG'),
      isNotReleased(' ng '),
      isNotReleased('GB'),
      isNotReleased(null),
    ]).toEqual([true, true, false, false]);
  });

  it('refuses a move there, but never an organisation already there', () => {
    expect(refusedMove('GB', 'NG')).toBe(true);
    expect(refusedMove('NG', ' ng ')).toBe(false);
    expect(refusedMove('NG', 'GB')).toBe(false);
    expect(refusedMove('GB', 'FR')).toBe(false);
  });
});
