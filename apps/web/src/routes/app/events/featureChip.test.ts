import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  CHIP_FLOOR,
  CHIP_FONT,
  CHIP_LINE,
  CHIP_MOST,
  CHIP_PAD,
  chipLayout,
  chipLines,
  estimate,
  lineRoom,
} from './featureChip.ts';

const WALLS = { x0: 0, y0: 0, x1: 1200, y1: 900 };
const O = 'Ọ̀';
const WIDE = 'W'.repeat(40);
const MARKS = O.repeat(40);
const SPANISH = 'Zona de fotografía con los novios';

describe('a feature chip on the Seating plan (sc-112629)', () => {
  it('is as wide as its measured name plus 8 px of white each side, on one line', () => {
    const measure = (text: string) => text.length * 5.75;
    const chip = chipLayout('Cake table', 600, 450, WALLS, measure);

    expect(chip.lines).toEqual(['Cake table']);
    expect(chip.w).toBe(57.5 + 2 * CHIP_PAD);
    expect(chip.h).toBe(22);
  });

  it('keeps a short name on one line, as narrow as the name', () => {
    const chip = chipLayout('Bar', 600, 450, WALLS, estimate);

    expect(chip.lines).toEqual(['Bar']);
    expect(chip.w).toBe(estimate('Bar') + 2 * CHIP_PAD);
  });

  it('counts a letter with its marks as one letter wide', () => {
    expect(estimate(O)).toBe(estimate('O'));
  });

  it.each([
    ['40 × W', WIDE],
    ['40 × Ọ̀', MARKS],
  ])('wraps %s inside 160 px, every grapheme kept', (_, name) => {
    const chip = chipLayout(name, 600, 450, WALLS, estimate);

    expect(chip.lines.length).toBeGreaterThan(1);
    expect(chip.lines.every((line) => estimate(line) <= CHIP_MOST)).toBe(true);
    expect(chip.lines.join('')).toBe(name);
    expect(chip.w).toBeLessThanOrEqual(CHIP_MOST + 2 * CHIP_PAD);
    expect(chip.h).toBe(chip.lines.length * CHIP_LINE + 4);
  });

  it('breaks a Spanish name at its spaces', () => {
    const lines = chipLines(SPANISH, CHIP_MOST, estimate);

    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join(' ')).toBe(SPANISH);
    expect(lines.every((line) => line === line.trim())).toBe(true);
  });

  it('breaks a word with no space between graphemes, never inside Ọ̀', () => {
    const word = `Ab${O.repeat(30)}`;
    const lines = chipLines(word, 80, estimate);

    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines) {
      expect(/^[̀-ͯ]/u.test(line.normalize('NFD'))).toBe(false);
      expect(/O$/u.test(line.normalize('NFD'))).toBe(false);
    }
    expect(lines.join('')).toBe(word);
  });

  it('narrows the line to a room under 176 px on screen, down to the 64 px floor', () => {
    expect(lineRoom({ x0: 0, x1: 400, y0: 0, y1: 100 })).toBe(CHIP_MOST);
    expect(lineRoom({ x0: 0, x1: 125, y0: 0, y1: 100 })).toBe(125 - 8 - 16);
    expect(lineRoom({ x0: 0, x1: 25, y0: 0, y1: 25 })).toBe(CHIP_FLOOR);

    const narrow = chipLayout(WIDE, 60, 50, { x0: 0, x1: 125, y0: 0, y1: 900 }, estimate);

    expect(narrow.lines.every((line) => estimate(line) <= 101)).toBe(true);
    expect(narrow.lines.join('')).toBe(WIDE);
  });

  it('centres a chip larger than its room on it, crossing the walls', () => {
    const walls = { x0: 100, x1: 125, y0: 200, y1: 225 };
    const chip = chipLayout(WIDE, 104, 220, walls, estimate);

    expect(chip.cx).toBe(112.5);
    expect(chip.cy).toBe(212.5);
    expect(chip.w).toBeGreaterThan(25);
    expect(chip.cy - chip.h / 2).toBeLessThan(walls.y0);
    expect(chip.lines.every((line) => estimate(line) <= CHIP_FLOOR)).toBe(true);
    expect(chip.lines.join('')).toBe(WIDE);
  });

  it('keeps a chip that fits 4 px inside the walls, as near its feature as they allow', () => {
    const chip = chipLayout('Cake table', 1195, 2, WALLS, estimate);

    expect(chip.cx + chip.w / 2).toBe(1196);
    expect(chip.cy - chip.h / 2).toBe(4);
  });

  it('measures in the font .rf-chip text is drawn in', () => {
    const read = (path: string) => readFileSync(join(import.meta.dirname, path), 'utf8');
    const font = /\.rf-chip text\s*\{[^}]*?\bfont:\s*([^;]+);/.exec(read('roomFeatures.css'))?.[1];
    const family = /--fontFamily:\s*([^;]+);/.exec(read('../../../tokens.css'))?.[1];

    expect(
      font?.replace('/1', '').replace('var(--fontFamily)', family!).replaceAll("'", '"').trim(),
    ).toBe(CHIP_FONT);
  });
});
