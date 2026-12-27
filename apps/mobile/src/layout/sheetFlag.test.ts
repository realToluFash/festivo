import { describe, expect, it } from 'vitest';

import { flagRoom } from './sheetFlag.ts';
import { fitWidest } from './textSize.ts';

describe('a flag’s room on a table’s sheet (sc-142320, sc-146172)', () => {
  it('is the line less the 13 pt mark and its 4 pt gap, in whole pixels less one on iOS', () => {
    expect(flagRoom(241, 'ios', 2)).toBe(223.5);
    expect(flagRoom(892, 'ios', 3)).toBeCloseTo(874.6667, 4);
    expect(flagRoom(10, 'ios', 2)).toBe(0);
  });

  it('leaves Android’s room for useWholeWords to cut, so it is cut once', () => {
    expect(flagRoom(241, 'android', 2.625)).toBe(224);
  });

  it('steps Allergie aux mollusques down past 41 on the iPad Pro 13 upright at AX5, where mollusques measured 223.8 in 224', () => {
    expect(fitWidest(14, 49.994, 273, 224)).toBe(41);
    expect(fitWidest(14, 49.994, 273, flagRoom(241, 'ios', 2))).toBe(40);
  });

  it('keeps the size of a flag whose widest word has a pixel to spare', () => {
    expect(fitWidest(14, 49.994, 223, flagRoom(241, 'ios', 2))).toBe(49.994);
  });
});
