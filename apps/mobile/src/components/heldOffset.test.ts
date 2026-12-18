import { describe, expect, it } from 'vitest';

import { heldAcross, heldOffset } from './heldOffset.ts';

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

describe('what stays in place as the page changes above its rows with the band', () => {
  const heights = () => new Map([['band', 0]]);

  it('records the line above the rows when first heard, moving nothing', () => {
    const shown = heights();

    expect(heldAcross(640, shown, 'above', 96)).toBe(640);
    expect(shown.get('above')).toBe(96);
  });

  it('scrolls on by the band and the Search is off line together as both come', () => {
    const shown = heights();
    heldAcross(640, shown, 'above', 96);

    const banded = heldAcross(640, shown, 'band', 52);

    expect(heldAcross(banded, shown, 'above', 120)).toBe(716);
  });

  it('scrolls back by both as they go', () => {
    const shown = new Map([
      ['band', 52],
      ['above', 120],
    ]);

    expect(heldAcross(heldAcross(716, shown, 'band', 0), shown, 'above', 96)).toBe(640);
  });

  it('holds by the heights at the text size in use, both ways, at AX4 on an upright phone', () => {
    const shown = heights();
    heldAcross(640, shown, 'above', 168);

    const banded = heldAcross(heldAcross(640, shown, 'band', 191), shown, 'above', 288);

    expect(banded).toBe(640 + 191 + 120);
    expect(heldAcross(heldAcross(banded, shown, 'band', 0), shown, 'above', 168)).toBe(640);
  });

  it('moves nothing when a height is heard again unchanged', () => {
    const shown = new Map([['above', 96]]);

    expect(heldAcross(640, shown, 'above', 96)).toBe(640);
  });
});
