import { describe, expect, it } from 'vitest';

import { phoneGrid, timeWhole, timeWidth, wordsRoom } from './ConsultationMonthModel.ts';

const UPRIGHT_EDGE = 32;
const SIDE_EDGE = 30;

describe('the month keeps a consultation’s start time whole', () => {
  it('measures the time as qa7’s cut one was measured', () => {
    expect(timeWidth(12)).toBeCloseTo(31.98, 2);
    expect(timeWidth(12.5)).toBeCloseTo(33.31, 2);
  });

  it.each([
    [360, 'a 360 dp Android'],
    [375, 'an iPhone SE or mini'],
    [390, 'an iPhone'],
    [440, 'the largest iPhone'],
  ])('on a %i phone, %s', (screen) => {
    expect(timeWhole(phoneGrid(screen), false)).toBe(true);
  });

  it('holds from 355 across, and no narrower', () => {
    expect(timeWhole(phoneGrid(355), false)).toBe(true);
    expect(timeWhole(phoneGrid(354), false)).toBe(false);
  });

  it('leaves 360 with room to spare once the cell drops its insets', () => {
    expect(wordsRoom(phoneGrid(360) / 7, false)).toBeCloseTo(32.71, 2);
  });

  it.each([
    [744 - 2 * UPRIGHT_EDGE, 'the narrowest iPad upright'],
    [964 - 2 * SIDE_EDGE, 'the narrowest iPad on its side'],
  ])('on the iPad, a %i grid: %s, with room for the ellipsis after it', (grid) => {
    expect(timeWhole(grid, true)).toBe(true);
  });

  it('would cut in the 520 task column the month used to sit in', () => {
    expect(timeWhole(520, true)).toBe(false);
  });
});
