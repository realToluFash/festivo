import { describe, expect, it } from 'vitest';

import { barAwayForSearch } from './searchBar.ts';

const UPRIGHT = { width: 360, height: 640 };
const ON_ITS_SIDE = { width: 640, height: 360 };

describe('The bottom navigation while Search is typed in (sc-201410)', () => {
  it('hides on an Android phone in portrait while Search has the keyboard', () => {
    expect(barAwayForSearch('android', 'phone', UPRIGHT, true)).toBe(true);
  });

  it('is there with the keyboard down', () => {
    expect(barAwayForSearch('android', 'phone', UPRIGHT, false)).toBe(false);
  });

  it('stays on an Android phone on its side, on an iPhone and on a tablet', () => {
    expect(barAwayForSearch('android', 'phone', ON_ITS_SIDE, true)).toBe(false);
    expect(barAwayForSearch('ios', 'phone', UPRIGHT, true)).toBe(false);
    expect(barAwayForSearch('android', 'portrait', { width: 800, height: 1280 }, true)).toBe(false);
  });
});
