import { describe, expect, it } from 'vitest';

import { CLEARED_GUARD_MS, guardOnClear, lastBounds, placedIn } from './offlineBandBounds.ts';

describe('the area the band leaves (sc-197443)', () => {
  const band = { x: 0, y: 59, width: 402, height: 57 };

  it('is guarded for half a second', () => {
    expect(CLEARED_GUARD_MS).toBe(500);
  });

  it('is where the band last showed, wrapped lines included', () => {
    const wrapped = { ...band, height: 191 };

    expect(lastBounds(band, wrapped)).toEqual(wrapped);
  });

  it('is never the band still measuring its words', () => {
    expect(lastBounds(band, { ...band, height: 0 })).toBe(band);
    expect(lastBounds(null, { ...band, width: 0 })).toBeNull();
  });

  it('keeps the same box when laid out again in the same place', () => {
    expect(lastBounds(band, { ...band })).toBe(band);
  });

  it('is placed in the layer the guard is drawn in', () => {
    expect(placedIn({ x: 20, y: 100, width: 300, height: 57 }, { x: 20, y: 40 })).toEqual({
      x: 0,
      y: 60,
      width: 300,
      height: 57,
    });
  });

  it('is guarded only as a drawn band goes', () => {
    expect(guardOnClear(true, false, band)).toEqual({ at: band, held: 0, open: false });
    expect(guardOnClear(false, true, band)).toBeNull();
    expect(guardOnClear(true, true, band)).toBeNull();
    expect(guardOnClear(true, false, null)).toBeNull();
  });
});
