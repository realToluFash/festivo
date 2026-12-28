import { describe, expect, it } from 'vitest';

import { TURNED_MS, cutFrom, placeLeft } from './turnedPlace.ts';

describe('the place a turned page was left at', () => {
  it('is where the scroll stands when nothing cut it', () => {
    expect(placeLeft(175, null, 1000)).toBe(175);
  });

  it('is what the turn cut it from, however often it cut', () => {
    const cut = cutFrom(71, null, 1000);

    expect(cutFrom(20, cut, 1040)).toBe(cut);
    expect(placeLeft(0, cut, 1050)).toBe(71);
  });

  it('forgets a cut that no turn followed', () => {
    const later = 1000 + TURNED_MS;
    const cut = cutFrom(71, null, 1000);

    expect(placeLeft(30, cut, later)).toBe(30);
    expect(cutFrom(30, cut, later)).toEqual({ from: 30, at: later });
  });
});
