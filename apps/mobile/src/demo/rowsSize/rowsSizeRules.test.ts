import { describe, expect, it } from 'vitest';

import { labelGrowth, labelSize } from './rowsSizeRules.ts';

describe('labelSize', () => {
  it('keeps the start while the widest word fits', () => {
    expect(labelSize(16, 43, 200, 246)).toBe(43);
  });

  it('steps down to the largest size at which the widest word fits', () => {
    // Notifications measures about 300 at 43 in a 246 room.
    expect(labelSize(16, 43, 300, 246)).toBe(35);
  });

  it('never draws a label under its default size, so a word too wide even there breaks alone', () => {
    expect(labelSize(16, 43, 1400, 246)).toBe(16);
  });
});

describe('labelGrowth', () => {
  it("draws a row's title on an Android device as its curve does at 200%: 16 sp at 28 dp, not 32", () => {
    expect(16 * labelGrowth('device', 'android', 2, 16)).toBeCloseTo(28);
    expect(13.5 * labelGrowth('device', 'android', 2, 13.5)).toBeCloseTo(25.5);
  });

  it('grows linearly on an iPhone and at a step the board chooses', () => {
    expect(labelGrowth('device', 'ios', 3.571, 16)).toBe(3.571);
    expect(labelGrowth('twelfth', 'android', 2, 16)).toBe(3.571);
  });
});
