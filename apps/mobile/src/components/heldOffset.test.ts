import { describe, expect, it } from 'vitest';

import {
  anchorsUnderBand,
  demoAnchorsUnderBand,
  endKept,
  heldAcross,
  heldOffset,
  viewportFloor,
} from './heldOffset.ts';

it('anchors opted-in Android phone and landscape tablet pages under the Offline band (sc-188919)', () => {
  for (const layout of ['phone', 'tabletLandscape'] as const) {
    expect(anchorsUnderBand('android', layout, true)).toBe(true);
    expect(anchorsUnderBand('android', layout, false)).toBe(false);
    expect(anchorsUnderBand('ios', layout, true)).toBe(false);
  }
  expect(anchorsUnderBand('android', 'tabletPortrait', true)).toBe(false);
});

it.each([
  ['ios', 'phone', true, true],
  ['ios', 'tabletPortrait', true, false],
  ['ios', 'tabletLandscape', true, false],
  ['ios', 'phone', false, false],
  ['android', 'phone', true, true],
  ['android', 'tabletPortrait', true, false],
  ['android', 'tabletLandscape', true, true],
  ['android', 'phone', false, false],
] as const)('anchors demo pages on %s in %s (opted in: %s) → %s', (os, layout, opted, expected) => {
  expect(demoAnchorsUnderBand(os, layout, opted)).toBe(expected);
});

describe('scroll room for a page shorter than its viewport', () => {
  it('preserves the prior floor when a short page resizes before the band is measured', () => {
    const before = viewportFloor(800, 0, false);
    const during = viewportFloor(743, 0, true) ?? before;

    expect(during).toBe(743 + 57);
    expect(viewportFloor(743, 57, true)).toBe(800);
  });

  it('waits for a stale band measurement to clear when the band is hidden', () => {
    expect(viewportFloor(800, 57, false)).toBeUndefined();
    expect(viewportFloor(800, 0, false)).toBe(800);
  });

  it('keeps the full viewport height as the band appears, wraps and clears', () => {
    expect(viewportFloor(800, 0)).toBe(800);
    expect(viewportFloor(743, 57)).toBe(800);
    expect(viewportFloor(609, 191)).toBe(800);
    expect(viewportFloor(800, 0)).toBe(800);
  });

  it('waits for the viewport to be measured', () => {
    expect(viewportFloor(undefined, 57)).toBeUndefined();
  });

  it('uses the offset from before the expanding viewport clamped it', () => {
    const shown = new Map([['band', 57]]);

    expect(heldAcross(555, shown, 'band', 0, { offset: 609, growth: 57 }).y).toBe(552);
  });

  it('uses the current offset when viewport growth is unrelated to the band', () => {
    const shown = new Map([['band', 57]]);

    expect(heldAcross(555, shown, 'band', 0, { offset: 609, growth: 80 }).y).toBe(498);
  });
});

describe('what stays in place as the band comes and goes', () => {
  it('scrolls on by the band’s height as it comes', () => {
    expect(heldOffset(640, 0, 52)).toBe(692);
  });

  it('scrolls back by it as it goes', () => {
    expect(heldOffset(692, 52, 0)).toBe(640);
  });

  it('follows the band as its copy wraps or unwraps', () => {
    expect(heldOffset(692, 52, 118)).toBe(758);
    expect(heldOffset(758, 118, 52)).toBe(692);
  });

  it('stops at the page’s top when the page was scrolled up under the band', () => {
    expect(heldOffset(20, 52, 0)).toBe(0);
  });

  it('leaves a page at its top alone with no band', () => {
    expect(heldOffset(0, 0, 0)).toBe(0);
  });
});

describe('room for the top controls', () => {
  it.each([0, 20, 47])(
    'keeps the scroll at %i while Back still shows and through recovery',
    (y) => {
      const heights = new Map([['band', 0]]);
      const controlsEnd = 48;

      const shown = heldAcross(y, heights, 'band', 57, null, { controlsEnd, skippedHeight: 0 });
      const wrapped = heldAcross(shown.y, heights, 'band', 191, null, { ...shown, controlsEnd });
      const cleared = heldAcross(wrapped.y, heights, 'band', 0, null, { ...wrapped, controlsEnd });

      expect(shown).toEqual({ y, skippedHeight: 57 });
      expect(wrapped).toEqual({ y, skippedHeight: 191 });
      expect(cleared).toEqual({ y, skippedHeight: 0 });
    },
  );

  it.each([48, 320])('holds the page at scroll %i after Back has scrolled away', (y) => {
    const heights = new Map([['band', 0]]);
    const top = { controlsEnd: 48, skippedHeight: 0 };

    const shown = heldAcross(y, heights, 'band', 57, null, top);

    expect(shown).toEqual({ y: y + 57, skippedHeight: 0 });
    expect(heldAcross(shown.y, heights, 'band', 0, null, top).y).toBe(y);
  });

  it('undoes only the scroll applied after the user scrolled past Back', () => {
    const heights = new Map([['band', 0]]);
    const controlsEnd = 48;

    const shown = heldAcross(0, heights, 'band', 57, null, { controlsEnd, skippedHeight: 0 });
    const wrapped = heldAcross(200, heights, 'band', 191, null, { ...shown, controlsEnd });
    const cleared = heldAcross(wrapped.y, heights, 'band', 0, null, { ...wrapped, controlsEnd });

    expect(shown).toEqual({ y: 0, skippedHeight: 57 });
    expect(wrapped).toEqual({ y: 334, skippedHeight: 57 });
    expect(cleared).toEqual({ y: 200, skippedHeight: 0 });
  });

  it('holds a pane without top controls and restores its offset', () => {
    const heights = new Map([['band', 0]]);
    const top = { controlsEnd: null, skippedHeight: 0 };

    const shown = heldAcross(0, heights, 'band', 57, null, top);

    expect(shown).toEqual({ y: 57, skippedHeight: 0 });
    expect(heldAcross(shown.y, heights, 'band', 0, null, top).y).toBe(0);
  });
});

describe('what stays in place as the page changes above its rows with the band', () => {
  const heights = () => new Map([['band', 0]]);

  it('records the line above the rows when first heard, moving nothing', () => {
    const shown = heights();

    expect(heldAcross(640, shown, 'above', 96).y).toBe(640);
    expect(shown.get('above')).toBe(96);
  });

  it('scrolls on by the band and the Search is off line together as both come', () => {
    const shown = heights();
    heldAcross(640, shown, 'above', 96);

    const banded = heldAcross(640, shown, 'band', 52);

    expect(heldAcross(banded.y, shown, 'above', 120).y).toBe(716);
  });

  it('scrolls back by both as they go', () => {
    const shown = new Map([
      ['band', 52],
      ['above', 120],
    ]);

    const cleared = heldAcross(716, shown, 'band', 0);

    expect(heldAcross(cleared.y, shown, 'above', 96).y).toBe(640);
  });

  it('holds by the heights at the text size in use, both ways, at AX4 on an upright phone', () => {
    const shown = heights();
    heldAcross(640, shown, 'above', 168);

    const banded = heldAcross(640, shown, 'band', 191);
    const offline = heldAcross(banded.y, shown, 'above', 288);
    const cleared = heldAcross(offline.y, shown, 'band', 0);

    expect(offline.y).toBe(640 + 191 + 120);
    expect(heldAcross(cleared.y, shown, 'above', 168).y).toBe(640);
  });

  it('leaves a list still at its top there as a banner loads above its rows (sc-196444)', () => {
    const shown = heights();
    heldAcross(0, shown, 'above', 0);

    expect(heldAcross(0, shown, 'above', 53).y).toBe(0);
    expect(heldAcross(0, shown, 'above', 0).y).toBe(0);
  });

  it('keeps a list read to its end at its end as a banner lands above its rows (sc-196444)', () => {
    const shown = heights();
    heldAcross(900, shown, 'above', 0);

    expect(heldAcross(900, shown, 'above', 53).y).toBe(953);
  });

  it('keeps the rows in place for a reader halfway down as a banner lands above them (sc-196444)', () => {
    const shown = heights();
    heldAcross(400, shown, 'above', 0);

    expect(heldAcross(400, shown, 'above', 53).y).toBe(453);
  });

  it('moves nothing when a height is heard again unchanged', () => {
    const shown = new Map([['above', 96]]);

    expect(heldAcross(640, shown, 'above', 96).y).toBe(640);
  });
});

describe('a list at its end as something outside it takes height (sc-196444)', () => {
  it('keeps the end in view when the header above grows', () => {
    expect(endKept(1200, 1900, 700, 656)).toBe(1244);
  });

  it('leaves a reader above the end where they are', () => {
    expect(endKept(900, 1900, 700, 656)).toBeNull();
  });

  it('leaves the list alone when its frame grows', () => {
    expect(endKept(1200, 1900, 656, 700)).toBeNull();
  });

  it('keeps a list shorter than its frame at its top', () => {
    expect(endKept(0, 500, 700, 656)).toBeNull();
  });
});
