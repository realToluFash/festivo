import { describe, expect, it } from 'vitest';

import { type Shaped, guessedAt, rowHeightsOf } from './rowHeights.ts';

const ROWS: Shaped[] = [
  { key: 'heading.coming', shape: 'heading', guess: 60 },
  { key: 'g1', shape: 'plain', guess: 60 },
  { key: 'g2', shape: 'rich', guess: 60 },
  { key: 'g3', shape: 'plain', guess: 60 },
  { key: 'g4', shape: 'plain', guess: 60 },
];
const OPENED: Shaped = { key: 'g2', shape: 'rich open 2', guess: 160 };
const topsOf = (heights: ReturnType<typeof rowHeightsOf>, rows = ROWS) =>
  rows.map((_, index) => heights.layout(rows, index).offset);

describe('the heights the guest list is laid out by', () => {
  it('stands its rows under the header, on a guess until one is measured', () => {
    const heights = rowHeightsOf(8);
    expect(topsOf(heights)[0]).toBe(8);
    heights.headed(192);

    expect(topsOf(heights)).toEqual([200, 260, 320, 380, 440]);
  });

  it('takes the first row of a shape for the others of that shape', () => {
    const heights = rowHeightsOf(0);
    heights.measured(ROWS[1]!, 55, 390, 1);

    expect(topsOf(heights)).toEqual([0, 60, 115, 175, 230]);
  });

  it('does not move the rest when one more row is measured as guessed, or drawn again', () => {
    const heights = rowHeightsOf(0);
    heights.measured(ROWS[1]!, 55, 390, 1);
    heights.measured(ROWS[2]!, 63, 390, 1);
    const before = topsOf(heights);
    heights.measured(ROWS[3]!, 55, 390, 1);
    heights.measured(ROWS[1]!, 55, 390, 1);

    expect(topsOf(heights)).toEqual(before);
  });

  it('moves the rows below a taller one by the difference, once, and keeps the guess', () => {
    const heights = rowHeightsOf(0);
    heights.measured(ROWS[1]!, 55, 390, 1);
    heights.measured(ROWS[3]!, 77, 390, 1);

    expect(topsOf(heights)).toEqual([0, 60, 115, 175, 252]);
    expect(heights.layout(ROWS, 4).length).toBe(55);
  });

  it('says which row a line falls on, and none while the line is on the header', () => {
    const heights = rowHeightsOf(8);
    heights.headed(192);
    heights.measured(ROWS[1]!, 55, 390, 1);
    const at = (line: number) => heights.at(ROWS, line);

    expect([0, 198, 199, 200, 258].map(at)).toEqual([null, null, 0, 0, 0]);
    expect([260, 314, 315, 9000].map(at)).toEqual([1, 2, 2, 4]);
  });

  it('forgets what it measured when the list changes its width', () => {
    const heights = rowHeightsOf(0);
    heights.measured(ROWS[1]!, 55, 390, 1);
    heights.measured(ROWS[2]!, 63, 744, 1);

    expect(heights.layout(ROWS, 1).length).toBe(60);
    expect(heights.layout(ROWS, 2).length).toBe(63);
  });

  it('forgets what it measured when the text changes its size at the same width', () => {
    const heights = rowHeightsOf(0);
    heights.measured(ROWS[1]!, 65.5, 390, 1);
    heights.measured(ROWS[3]!, 82.5, 390, 1.35);

    expect(heights.layout(ROWS, 1).length).toBe(82.5);
    expect(heights.layout(ROWS, 4).length).toBe(82.5);
  });

  it('ends on the new heights when they come before the new text size, once the drawn rows report again', () => {
    const heights = rowHeightsOf(0);
    const drawn = (first: number, second: number, scale: number) => {
      heights.measured(ROWS[1]!, first, 390, scale);
      heights.measured(ROWS[3]!, second, 390, scale);
    };
    drawn(65, 90, 1);
    drawn(82, 120, 1);
    drawn(82, 120, 1.35);

    expect(topsOf(heights)).toEqual([0, 60, 142, 202, 322]);
    expect(heights.layout(ROWS, 4).length).toBe(82);
  });

  it('keeps an opened row apart from the same row closed', () => {
    const heights = rowHeightsOf(0);
    heights.measured(ROWS[2]!, 63, 390, 1);
    expect(heights.layout([OPENED], 0).length).toBe(160);
    heights.measured(OPENED, 170, 390, 1);

    expect(heights.layout(ROWS, 2).length).toBe(63);
    expect(topsOf(heights, [OPENED, ROWS[1]!])).toEqual([0, 170]);
  });

  it('guesses taller rows at a larger text size, without stretching their padding', () => {
    expect(guessedAt(65.5, 1)).toBe(65.5);
    expect(guessedAt(65.5, 1.2)).toBeCloseTo(75.2);
  });
});
