import { describe, expect, it } from 'vitest';

import { halfOf, labelRoom, pairLayout } from './subscribePair.ts';

const PORTRAIT = 560 - 2 * 28;
const LANDSCAPE = 600 - 2 * 28;

describe('the Subscribe pair on a tablet (sc-189255)', () => {
  it('leaves a half 178 for its label upright and 198 on its side, and 435 and 475 stacked', () => {
    expect(labelRoom(halfOf(PORTRAIT))).toBe(178);
    expect(labelRoom(halfOf(LANDSCAPE))).toBe(198);
    expect(labelRoom(PORTRAIT)).toBe(435);
    expect(labelRoom(LANDSCAPE)).toBe(475);
  });

  it('keeps the row while the widest label fits its half', () => {
    expect(pairLayout([70, 64, 178], PORTRAIT)).toBe('row');
    expect(pairLayout([70, 64, 198], LANDSCAPE)).toBe('row');
  });

  it('stacks both once one label is wider than its half', () => {
    expect(pairLayout([70, 64, 179], PORTRAIT)).toBe('stack');
    expect(pairLayout([70, 64, 199], LANDSCAPE)).toBe('stack');
    expect(pairLayout([70, 64, 190], LANDSCAPE)).toBe('row');
    expect(pairLayout([70, 64, 190], PORTRAIT)).toBe('stack');
  });

  it('counts Copied as well as Copy link, so copying never moves the pair', () => {
    expect(pairLayout([150, 180, 170], PORTRAIT)).toBe('stack');
  });

  it('stacks until it has the room and every label measured', () => {
    expect(pairLayout([70, 64, 120], null)).toBe('stack');
    expect(pairLayout([70, undefined, 120], LANDSCAPE)).toBe('stack');
  });
});
