import { tokens } from '../theme/tokens.ts';
import { atAccessibilitySizes } from './textSize.ts';

/** Events' guest tile: its name and line at 14, its figure at 28, the tick at 16 a gap from the name. */
export const TILE = { name: 14, line: 14, figure: 28, tick: 16 } as const;

export const TILE_PAD = 16;
export const TILE_RING = 1;
export const TILES_GAP = tokens.spaceMd;

/** One tile's widest word in each label, as drawn at its start. */
export interface TileWidest {
  name: number;
  line: number;
  figure: number;
}

/** The words' room inside a tile `width` wide, and the name's room with the tick kept beside it, chosen or not (sc-131078). */
export function tileRoom(width: number): { inside: number; name: number } {
  const inside = width - 2 * (TILE_PAD + TILE_RING);

  return { inside, name: inside - TILE.tick - tokens.spaceXs };
}

/** A tile's width: the row's whole `room` stacked, half of it less the gap side by side. */
export function tileWidth(room: number, stacked: boolean): number {
  return stacked ? room : (room - TILES_GAP) / 2;
}

function fitsWhole(widest: TileWidest, width: number): boolean {
  const room = tileRoom(width);

  return widest.name <= room.name && widest.line <= room.inside && widest.figure <= room.inside;
}

/** Side by side as on main; from the accessibility sizes, one above the other once a word in either tile would not fit whole side by side (sc-131078). */
export function tilesStacked(scale: number, room: number, tiles: readonly TileWidest[]): boolean {
  const side = tileWidth(room, false);

  return atAccessibilitySizes(scale) && !tiles.every((tile) => fitsWhole(tile, side));
}
