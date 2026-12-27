import { describe, expect, it } from 'vitest';

import { NO_WIDTHS, stripShown, widthLaid } from './seatingStrip.ts';

describe('the strip above the tablet’s room (sc-204115)', () => {
  it('stays away while the views and Print fit side by side with the gap between them', () => {
    expect(stripShown(1.5, { views: 300, print: 92, room: 432 })).toBe(false);
  });

  it('comes in as soon as they do not fit, at the same text size', () => {
    expect(stripShown(1.5, { views: 300, print: 92, room: 431 })).toBe(true);
    expect(stripShown(1, { views: 300, print: 92, room: 431 })).toBe(true);
  });

  it('is always there from the accessibility text sizes', () => {
    expect(stripShown(1.7, NO_WIDTHS)).toBe(true);
    expect(stripShown(2, { views: 300, print: 92, room: 900 })).toBe(true);
  });

  it('waits for all three widths', () => {
    expect(stripShown(1.5, { views: 300, print: 0, room: 200 })).toBe(false);
  });

  it('keeps a width that only rounded differently, and takes a new one', () => {
    const laid = { views: 300, print: 92, room: 432 };

    expect(widthLaid(laid, 'views', 300.6)).toBe(laid);
    expect(widthLaid(laid, 'views', 340)).toEqual({ ...laid, views: 340 });
  });
});
