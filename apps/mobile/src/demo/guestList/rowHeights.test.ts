import { describe, expect, it } from 'vitest';

import { type Shaped, rowHeightsOf } from './rowHeights.ts';

const ROWS: Shaped[] = [
  { key: 'heading.coming', shape: 'heading' },
  { key: 'g1', shape: 'plain' },
  { key: 'g2', shape: 'rich' },
  { key: 'g3', shape: 'plain' },
  { key: 'g4', shape: 'plain' },
];
const topsOf = (heights: ReturnType<typeof rowHeightsOf>, rows = ROWS) =>
  rows.map((_, index) => heights.layout(rows, index).offset);

describe('the heights the guest list is laid out by', () => {
  it('stands its rows under the header, on a guess until one is measured', () => {
    const heights = rowHeightsOf(60);
    heights.headed(200);

    expect(topsOf(heights)).toEqual([200, 260, 320, 380, 440]);
  });

  it('takes the first row of a shape for the others of that shape', () => {
    const heights = rowHeightsOf(60);
    heights.measured(ROWS[1]!, 55, 390);

    expect(topsOf(heights)).toEqual([0, 60, 115, 175, 230]);
  });

  it('does not move the rest when one more row is measured as guessed, or drawn again', () => {
    const heights = rowHeightsOf(60);
    heights.measured(ROWS[1]!, 55, 390);
    heights.measured(ROWS[2]!, 63, 390);
    const before = topsOf(heights);
    heights.measured(ROWS[3]!, 55, 390);
    heights.measured(ROWS[1]!, 55, 390);

    expect(topsOf(heights)).toEqual(before);
  });

  it('moves the rows below a taller one by the difference, once, and keeps the guess', () => {
    const heights = rowHeightsOf(60);
    heights.measured(ROWS[1]!, 55, 390);
    heights.measured(ROWS[3]!, 77, 390);

    expect(topsOf(heights)).toEqual([0, 60, 115, 175, 252]);
    expect(heights.layout(ROWS, 4).length).toBe(55);
  });

  it('forgets what it measured when the list changes its width', () => {
    const heights = rowHeightsOf(60);
    heights.measured(ROWS[1]!, 55, 390);
    heights.measured(ROWS[2]!, 63, 744);

    expect(heights.layout(ROWS, 1).length).toBe(60);
    expect(heights.layout(ROWS, 2).length).toBe(63);
  });

  it('keeps an opened row apart from the same row closed', () => {
    const heights = rowHeightsOf(60);
    heights.measured(ROWS[2]!, 63, 390);
    heights.measured({ key: 'g2', shape: 'rich open 2' }, 170, 390);

    expect(heights.layout(ROWS, 2).length).toBe(63);
    expect(topsOf(heights, [{ key: 'g2', shape: 'rich open 2' }, ROWS[1]!])).toEqual([0, 170]);
  });
});
