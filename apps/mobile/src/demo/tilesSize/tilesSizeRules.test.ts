import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { frameTitleCap } from '../frameTitleCap.ts';
import { tileRoom, tileSizes, tileStarts, tilesStacked } from './tilesSizeRules.ts';

// A 320dp phone's page: 16 each side.
const ROOM = 288;
const SIDE = (ROOM - 10) / 2;
const capAt = (scale: number) => frameTitleCap(false, 320, scale);
const fitting = { name: 60, line: 60, figure: 60 };

describe('Events’ guest tiles on a 320dp phone at Android’s largest sizes (sc-131078)', () => {
  it('starts each label at main’s size × the scale, the figure no larger than the title', () => {
    expect(tileStarts(1, capAt(1))).toEqual({ name: 14, line: 14, figure: 28 });
    expect(tileStarts(2, capAt(2))).toEqual({ name: 28, line: 28, figure: capAt(2) });
    expect(tileStarts(1.8, capAt(1.8)).figure).toBe(capAt(1.8));
  });

  it('keeps the tick’s room beside the name whether or not the tile is chosen', () => {
    expect(tileRoom(SIDE)).toEqual({ inside: SIDE - 34, name: SIDE - 34 - 22 });
  });

  it('keeps the tiles side by side at the default size, whatever their words', () => {
    expect(tilesStacked(1, ROOM, [{ ...fitting, name: 400 }, fitting])).toBe(false);
  });

  it('keeps them side by side at 180% while every word fits whole', () => {
    expect(tilesStacked(1.8, ROOM, [fitting, fitting])).toBe(false);
  });

  it('stands them one above the other once a word in either would not fit side by side', () => {
    const respostas = { ...fitting, name: tileRoom(SIDE).name + 1 };
    const figure = { ...fitting, figure: tileRoom(SIDE).inside + 1 };

    expect(tilesStacked(2, ROOM, [fitting, respostas])).toBe(true);
    expect(tilesStacked(1.8, ROOM, [figure, fitting])).toBe(true);
  });

  it('measures its labels through the hook Events measures with', () => {
    const screen = readFileSync(join(import.meta.dirname, 'TilesSizeScreen.tsx'), 'utf8');

    expect(screen.match(/useDrawnWidths\(/gu)).toHaveLength(3);
    expect(screen).not.toMatch(/\bwordsIn\b|\buseWidths\b/u);
  });

  it('draws each label at its start where its widest word fits', () => {
    expect(tileSizes(2, capAt(2), ROOM, fitting)).toEqual(tileStarts(2, capAt(2)));
  });

  it('steps a label down alone, never under main’s size', () => {
    const name = tileRoom(ROOM).name;
    const drawn = tileSizes(2, capAt(2), ROOM, { ...fitting, name: name * 2 });

    expect(drawn.name).toBe(14);
    expect(drawn.line).toBe(28);
    expect(tileSizes(2, capAt(2), ROOM, { ...fitting, name: name * 1.5 }).name).toBe(18);
    expect(tileSizes(2, capAt(2), ROOM, { ...fitting, name: name * 9 }).name).toBe(14);
  });

  it('draws as main at the default size', () => {
    expect(tileSizes(1, capAt(1), SIDE, { name: 999, line: 999, figure: 999 })).toEqual({
      name: 14,
      line: 14,
      figure: 28,
    });
  });
});
