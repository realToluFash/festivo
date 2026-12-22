import { describe, expect, it } from 'vitest';

import { barAwayForSearch, searchRest } from './searchBar.ts';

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

describe('Where Search rests while it is typed in (sc-201410)', () => {
  it('goes to the top of the list, the gap above it, with room to get there', () => {
    expect(searchRest(300, 18, { y: 24, height: 616 }, 341)).toEqual({
      to: 282,
      minHeight: 282 + 616,
      covered: 24 + 616 - 341,
    });
  });

  it('has nothing covered where the window has shrunk above the keyboard', () => {
    expect(searchRest(300, 18, { y: 24, height: 317 }, 341).covered).toBe(0);
  });

  it('never scrolls above the top of the list', () => {
    expect(searchRest(4, 18, { y: 24, height: 616 }, 341).to).toBe(0);
  });
});
