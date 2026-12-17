import { describe, expect, it } from 'vitest';

import {
  SCREEN_CHIP_FLOOR,
  SCREEN_CHIP_LINE,
  SCREEN_CHIP_MOST,
  CHIP_NAMES,
  SCREEN_CHIP_PAD,
  chipLayout,
  screenChipLines,
  estimate,
  lineRoom,
} from './featureChip.ts';

const WALLS = { x0: 0, y0: 0, x1: 1200, y1: 900 };
const O = 'Ọ̀';

describe('a feature chip (sc-112629)', () => {
  it('is as wide as its measured name plus 8 px of white each side', () => {
    const measure = (text: string) => (text === 'Cake table' ? 57.5 : 0);
    const chip = chipLayout('Cake table', 600, 450, WALLS, measure);

    expect(chip.lines).toEqual(['Cake table']);
    expect(chip.w).toBe(57.5 + 2 * SCREEN_CHIP_PAD);
    expect(chip.h).toBe(SCREEN_CHIP_LINE + 4);
  });

  it('counts a letter with its marks as one letter wide', () => {
    expect(estimate(O)).toBe(estimate('O'));
    expect(estimate(O.repeat(40))).toBeCloseTo(40 * estimate('O'));
  });

  it.each([
    ['40 × W', CHIP_NAMES.wide],
    ['40 × Ọ̀', CHIP_NAMES.marks],
  ])('wraps %s inside 160 px, every grapheme kept', (_, name) => {
    const lines = screenChipLines(name, SCREEN_CHIP_MOST, estimate);

    expect(lines.length).toBeGreaterThan(1);
    expect(lines.every((line) => estimate(line) <= SCREEN_CHIP_MOST)).toBe(true);
    expect(lines.join('')).toBe(name);
  });

  it('breaks a Spanish name at its spaces', () => {
    const lines = screenChipLines(CHIP_NAMES.spaced, SCREEN_CHIP_MOST, estimate);

    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join(' ')).toBe(CHIP_NAMES.spaced);
    expect(lines.every((line) => !line.startsWith(' ') && !line.endsWith(' '))).toBe(true);
  });

  it('breaks a word with no space between graphemes, never inside Ọ̀', () => {
    const lines = screenChipLines(`Ab${O.repeat(30)}`, 80, estimate);

    for (const line of lines) {
      expect(line.normalize('NFD').startsWith('̣')).toBe(false);
      expect(line.normalize('NFD').startsWith('̀')).toBe(false);
      expect(/O$/u.test(line.normalize('NFD'))).toBe(false);
    }
    expect(lines.join('')).toBe(`Ab${O.repeat(30)}`);
  });

  it('keeps a short name on one line, as narrow as the name', () => {
    expect(screenChipLines('Bar', SCREEN_CHIP_MOST, estimate)).toEqual(['Bar']);
  });

  it('narrows the line to a room under 176 px on screen, down to the 64 px floor', () => {
    expect(lineRoom({ x0: 0, x1: 400, y0: 0, y1: 100 })).toBe(SCREEN_CHIP_MOST);
    expect(lineRoom({ x0: 0, x1: 125, y0: 0, y1: 100 })).toBe(125 - 8 - 16);
    expect(lineRoom({ x0: 0, x1: 25, y0: 0, y1: 25 })).toBe(SCREEN_CHIP_FLOOR);
    const lines = screenChipLines(
      CHIP_NAMES.wide,
      lineRoom({ x0: 0, x1: 125, y0: 0, y1: 75 }),
      estimate,
    );

    expect(lines.every((line) => estimate(line) <= 101)).toBe(true);
  });

  it('centres a chip larger than its room on it, crossing the walls', () => {
    const walls = { x0: 100, x1: 125, y0: 200, y1: 225 };
    const chip = chipLayout(CHIP_NAMES.wide, 104, 220, walls, estimate);

    expect(chip.cx).toBe(112.5);
    expect(chip.cy).toBe(212.5);
    expect(chip.w).toBeGreaterThan(25);
    expect(chip.lines.join('')).toBe(CHIP_NAMES.wide);
  });

  it('keeps a chip that fits 4 px inside the walls, as near its feature as they allow', () => {
    const chip = chipLayout('Cake table', 1195, 2, WALLS, estimate);

    expect(chip.cx + chip.w / 2).toBe(1196);
    expect(chip.cy - chip.h / 2).toBe(4);
  });
});
