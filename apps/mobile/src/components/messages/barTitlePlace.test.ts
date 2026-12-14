import { describe, expect, it } from 'vitest';

import { barTitlePlace } from './barTitlePlace.ts';

const GAP = 16;

describe('barTitlePlace', () => {
  it('centres a title that fits between the back and its mirror', () => {
    expect(barTitlePlace({ nav: 402, left: 110, right: 0, title: 100 }, false, GAP)).toEqual({
      left: 126,
      right: 126,
      centred: true,
      moved: false,
    });
  });

  it('gives a title too long to centre the room to the bar’s end, not a cut at the mirror', () => {
    const place = barTitlePlace({ nav: 375, left: 110, right: 0, title: 140 }, false, GAP);
    expect(place).toEqual({ left: 126, right: GAP, centred: false, moved: false });
    expect(375 - place.left - place.right).toBeGreaterThanOrEqual(140);
  });

  it('moves the right item under the bar before it cuts the title', () => {
    expect(barTitlePlace({ nav: 375, left: 110, right: 90, title: 140 }, true, GAP)).toEqual({
      left: 126,
      right: GAP,
      centred: false,
      moved: true,
    });
  });

  it('keeps a wide right item’s side when the title still fits centred', () => {
    expect(barTitlePlace({ nav: 402, left: 80, right: 120, title: 90 }, true, GAP).right).toBe(136);
  });

  it('centres before the bar is measured', () => {
    expect(barTitlePlace({ nav: 0, left: 0, right: 0, title: 0 }, true, GAP).centred).toBe(true);
  });
});
