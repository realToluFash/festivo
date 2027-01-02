import { describe, expect, it } from 'vitest';

import { tileRoom, tileWidth, tilesStacked } from './guestTilesFit.ts';

// A 320dp phone's page: 16 each side.
const ROOM = 288;
const SIDE = tileWidth(ROOM, false);
const fitting = { name: 60, line: 60, figure: 60 };

describe('Events’ guest tiles at the largest sizes (sc-131078)', () => {
  it('halves the row less the gap side by side, and takes it whole stacked', () => {
    expect(SIDE).toBe(139);
    expect(tileWidth(ROOM, true)).toBe(ROOM);
  });

  it('keeps the tick’s room beside the name whether or not the tile is chosen', () => {
    expect(tileRoom(SIDE)).toEqual({ inside: SIDE - 34, name: SIDE - 34 - 22 });
  });

  it('keeps the tiles side by side below the accessibility sizes, whatever their words', () => {
    expect(tilesStacked(1, ROOM, [{ ...fitting, name: 400 }, fitting])).toBe(false);
    expect(tilesStacked(1.3, ROOM, [{ ...fitting, figure: 400 }, fitting])).toBe(false);
  });

  it('keeps them side by side at 180% while every word fits whole', () => {
    expect(tilesStacked(1.8, ROOM, [fitting, fitting])).toBe(false);
  });

  it('stacks both once a name with the tick’s room, a line or a figure in either would not fit', () => {
    const room = tileRoom(SIDE);

    expect(tilesStacked(2, ROOM, [fitting, { ...fitting, name: room.name + 1 }])).toBe(true);
    expect(tilesStacked(1.8, ROOM, [{ ...fitting, figure: room.inside + 1 }, fitting])).toBe(true);
    expect(tilesStacked(1.8, ROOM, [fitting, { ...fitting, line: room.inside + 1 }])).toBe(true);
    expect(tilesStacked(2, ROOM, [fitting, { ...fitting, name: room.name }])).toBe(false);
  });
});
