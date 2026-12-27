import { describe, expect, it } from 'vitest';

import { barTitlePlace, guestTitleSides, nameUnderBar } from './barTitlePlace.ts';

const GAP = 16;
const INSET = 14;

describe('barTitlePlace', () => {
  it('centres a title that keeps the gap on both sides', () => {
    expect(barTitlePlace({ nav: 402, left: 110, right: 0, title: 122 }, false, GAP, INSET)).toEqual(
      { left: 140, right: 140, centred: true, moved: false },
    );
  });

  it('starts a title one unit too wide to centre a full gap after Back (sc-204989)', () => {
    const place = barTitlePlace({ nav: 402, left: 110, right: 0, title: 123 }, false, GAP, INSET);
    expect(place).toEqual({ left: 140, right: GAP, centred: false, moved: false });
    expect(place.left - (INSET + 110)).toBe(GAP);
  });

  it('gives a title too long to centre the room to the bar’s end, not a cut at the mirror', () => {
    const place = barTitlePlace({ nav: 375, left: 110, right: 0, title: 140 }, false, GAP, INSET);
    expect(375 - place.left - place.right).toBeGreaterThanOrEqual(140);
  });

  it('moves the right item under the bar before it cuts the title', () => {
    expect(barTitlePlace({ nav: 375, left: 110, right: 90, title: 140 }, true, GAP, INSET)).toEqual(
      { left: 140, right: GAP, centred: false, moved: true },
    );
  });

  it('centres in the bar, clear of a right item wider than Back', () => {
    expect(barTitlePlace({ nav: 402, left: 80, right: 120, title: 90 }, true, GAP, INSET)).toEqual({
      left: 150,
      right: 150,
      centred: true,
      moved: false,
    });
  });

  it('centres before the bar is measured', () => {
    expect(barTitlePlace({ nav: 0, left: 0, right: 0, title: 0 }, true, GAP, INSET).centred).toBe(
      true,
    );
  });
});

describe('guestTitleSides', () => {
  it.each([
    { nav: 375, left: 110, right: 0, hasAction: false, widest: 219 },
    { nav: 375, left: 110, right: 44, hasAction: true, widest: 161 },
    { nav: 402, left: 80, right: 120, hasAction: true, widest: 142 },
  ])(
    'keeps the gap after Back and before any action, $left and $right on $nav (sc-204989)',
    ({ hasAction, widest, ...bar }) => {
      const place = guestTitleSides({ ...bar, title: widest }, hasAction, GAP, INSET);
      expect(place.left - (INSET + bar.left)).toBe(GAP);
      expect(place.right - (hasAction ? INSET + bar.right : 0)).toBe(GAP);
      expect(bar.nav - place.left - place.right).toBe(widest);
      expect(nameUnderBar({ ...bar, title: widest }, GAP, INSET, hasAction)).toBe(false);
      expect(nameUnderBar({ ...bar, title: widest + 1 }, GAP, INSET, hasAction)).toBe(true);
    },
  );
});
