import { TILE, type TileWidest, tileRoom } from '../../layout/guestTilesFit.ts';
import { atAccessibilitySizes, fitWidest, labelStart } from '../../layout/textSize.ts';

export type TilesWidth = 'narrow' | 'phone';
export type TilesSize = 'device' | 'default' | 'android180' | 'android200';
export type TilesLanguage = 'en' | 'pt';
export type TilesChosen = 'none' | 'invited' | 'replied';
export type TilesCount = 'one' | 'three' | 'many';

export const TILES_WIDTHS: readonly { key: TilesWidth; label: string }[] = [
  { key: 'narrow', label: '320dp' },
  { key: 'phone', label: 'This phone' },
];

export const TILES_SIZES: readonly { key: TilesSize; label: string }[] = [
  { key: 'device', label: 'This device' },
  { key: 'default', label: 'Default' },
  { key: 'android180', label: '180%' },
  { key: 'android200', label: '200%' },
];

export const TILES_LANGUAGES: readonly { key: TilesLanguage; label: string }[] = [
  { key: 'en', label: 'English' },
  { key: 'pt', label: 'Portuguese' },
];

export const TILES_CHOSEN: readonly { key: TilesChosen; label: string }[] = [
  { key: 'none', label: 'None chosen' },
  { key: 'invited', label: 'The first chosen' },
  { key: 'replied', label: 'The second chosen' },
];

export const TILES_COUNTS: readonly { key: TilesCount; label: string }[] = [
  { key: 'one', label: 'One guest, no reply' },
  { key: 'three', label: 'Three guests' },
  { key: 'many', label: '1,250 guests' },
];

export interface TileFigures {
  invited: number;
  coming: number;
  replied: number;
  notReplied: number;
}

export const TILE_FIGURES: Readonly<Record<TilesCount, TileFigures>> = {
  one: { invited: 1, coming: 0, replied: 0, notReplied: 1 },
  three: { invited: 3, coming: 1, replied: 2, notReplied: 1 },
  many: { invited: 1250, coming: 1060, replied: 1180, notReplied: 70 },
};

const PICKED_WIDTH: Readonly<Record<Exclude<TilesWidth, 'phone'>, number>> = { narrow: 320 };

// Android's Font size at its largest and one step below.
const PICKED_SCALE: Readonly<Record<Exclude<TilesSize, 'device'>, number>> = {
  default: 1,
  android180: 1.8,
  android200: 2,
};

export function tilesWidth(choice: TilesWidth, phoneWidth: number): number {
  return choice === 'phone' ? phoneWidth : PICKED_WIDTH[choice];
}

export function tilesScale(choice: TilesSize, phoneScale: number): number {
  return choice === 'device' ? phoneScale : PICKED_SCALE[choice];
}

export { TILE, tileRoom, tilesStacked, type TileWidest } from '../../layout/guestTilesFit.ts';

/** Each label's start: main's size × the scale, no larger than the frame's title `cap`. */
export function tileStarts(
  scale: number,
  cap: number,
): { name: number; line: number; figure: number } {
  return {
    name: labelStart(TILE.name, scale, cap),
    line: labelStart(TILE.line, scale, cap),
    figure: labelStart(TILE.figure, scale, cap),
  };
}

export interface TileDrawn {
  name: number;
  line: number;
  figure: number;
}

/** A tile's labels: each at its start while its widest word fits; from the accessibility sizes, else alone at the largest size at which it fits, never under main's. */
export function tileSizes(
  scale: number,
  cap: number,
  width: number,
  widest: TileWidest,
): TileDrawn {
  const start = tileStarts(scale, cap);
  if (!atAccessibilitySizes(scale)) return start;
  const room = tileRoom(width);

  return {
    name: fitWidest(TILE.name, start.name, widest.name, room.name),
    line: fitWidest(TILE.line, start.line, widest.line, room.inside),
    figure: fitWidest(TILE.figure, start.figure, widest.figure, room.inside),
  };
}

export function tilesKeyOf<Key extends string>(
  options: readonly { key: Key }[],
  given: string | undefined,
  fallback: Key,
): Key {
  return options.find((each) => each.key === given)?.key ?? fallback;
}
