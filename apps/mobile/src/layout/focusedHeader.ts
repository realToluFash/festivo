import { titleFitsBeside } from '@soirely/domain';

import { besideGlyph, capUnderTitle, fitWidest, wholePixelRoom } from './textSize.ts';
import { tokens } from '../theme/tokens.ts';

/** (a) one row, as main; (b) Cancel and the verb on a row, the title under them; (c) Cancel, the title and the verb each on a row. */
export type HeaderForm = 'row' | 'under' | 'stacked';

export const HEADER_TEXT = 17;
export const NAV_LEAST = 52;
export const NAV_SIDE = tokens.spaceSm;
export const NAV_BUTTON_SIDE = tokens.spaceLg;
export const TITLE_ROW_SIDE = tokens.spaceXxl;
export const BACK_GLYPH = 20;
export const PILL_TEXT = 15;
export const PILL_GLYPH = 18;
export const PILL_LEFT = tokens.spaceMd;
export const PILL_RIGHT = tokens.spaceXl;
export const PILL_GAP = tokens.spaceXxs;
export const PILL_ABOVE = tokens.spaceXs;

export function buttonWidth(word: number): number {
  return Math.max(tokens.sizeHit, word + 2 * NAV_BUTTON_SIDE);
}

/** A back label in Cancel's place: 6, the ‹, 2, the word and 12. */
export function backWidth(word: number, scale: number): number {
  return 6 + BACK_GLYPH * scale + tokens.spaceHair + word + NAV_BUTTON_SIDE;
}

export function titleSlot(width: number, left: number, verb: number): number {
  return width - left - verb - 2 * NAV_BUTTON_SIDE;
}

export interface HeaderMeasures {
  width: number;
  left: number;
  verb: number;
  words: readonly number[];
  space: number;
  /** Given on Android only, which breaks a word as wide as its room (sc-131074). */
  pixelRatio?: number | undefined;
}

function drawnRoom(room: number, pixelRatio: number | undefined): number {
  return pixelRatio == null ? room : wholePixelRoom(room, pixelRatio);
}

/** (a) holds when the title, every word whole at its full size, takes at most `lines` lines between the sides. */
export function fitsOneRow(
  { width, left, verb, words, space, pixelRatio }: HeaderMeasures,
  lines: 1 | 2 = 2,
): boolean {
  return titleFitsBeside(words, space, drawnRoom(titleSlot(width, left, verb), pixelRatio), lines);
}

/** The first form that holds every word whole; `lefts` are Cancel's widths to try in turn, a back label before Back, and only the last may sit beside a two-line title (as main's FocusNav). */
export function headerForm(measures: Omit<HeaderMeasures, 'left'> & { lefts: readonly number[] }): {
  form: HeaderForm;
  at: number;
} {
  const { lefts, ...rest } = measures;
  const last = lefts.length - 1;
  const fits = lefts.findIndex((left, index) =>
    fitsOneRow({ ...rest, left }, index === last ? 2 : 1),
  );
  if (fits >= 0) return { form: 'row', at: fits };
  const across = (lefts[last] ?? 0) + rest.verb;

  return { form: across <= rest.width - 2 * NAV_SIDE ? 'under' : 'stacked', at: last };
}

/** The title on its own row: its full size unless its widest word is wider than the row, never below 17 (sc-13496). */
export function titleOnItsRow(
  scale: number,
  widest: number,
  width: number,
  pixelRatio?: number,
): number {
  const room = drawnRoom(width - 2 * TITLE_ROW_SIDE, pixelRatio);

  return fitWidest(HEADER_TEXT, HEADER_TEXT * scale, widest, room);
}

/** A back's word: `full` and the `least` it steps down to, the ‹ at `glyph` beside `least`, and its `sides`. */
export interface BackSizing {
  full: number;
  least: number;
  glyph: number;
  sides: number;
}

export function pillBack(scale: number): BackSizing {
  return {
    full: PILL_TEXT * scale,
    least: PILL_TEXT,
    glyph: PILL_GLYPH,
    sides: PILL_LEFT + PILL_GAP + PILL_RIGHT,
  };
}

/** The word at `full` while it and its ‹ fit `room`, else the size that fits, never below `least`; a point of slack keeps `full` for a word measured hidden a hair wider than it lays out. */
export function backWordSize(back: BackSizing, word: number, room: number): number {
  const { full, least, glyph, sides } = back;
  if (pillWidth(back, word, full) <= room + 1) return full;

  return besideGlyph(least, full, word, glyph / least, room - sides);
}

/** A screen's name on ‹ while its pill at `full` sits whole in `room`, else Back: a name is never stepped down or cut, as the iOS navigation bar reads Back where the previous title will not fit (sc-108272). Judged by width, since at the default text size `full` is `least` and a size never steps down (sc-110944); the name is drawn until its width and room are known, to learn the room. */
export function nameOrBack(
  back: BackSizing,
  word: number | null,
  room: number | null,
): 'name' | 'back' {
  return word == null || room == null || pillWidth(back, word, back.full) <= room + 1
    ? 'name'
    : 'back';
}

/** The pill's laid width with its word, measured at `back.full`, drawn at `size`. */
export function pillWidth(back: BackSizing, word: number, size: number): number {
  return back.sides + (back.glyph / back.least) * size + (word * size) / back.full;
}

/** The back's laid width is its room while its word draws at `full`, or once something beside it squeezes it narrower than its words. */
export function backRoomIsLaid(
  back: BackSizing,
  word: number,
  size: number,
  laid: number,
): boolean {
  return size === back.full || laid < pillWidth(back, word, size) - 1;
}

/** A room laid at `full` is the true room whatever the word measured; one laid stepped down holds only for the width it was stepped for (sc-74113). */
export function backRoomStands(
  back: BackSizing,
  room: { size: number; word: number | null },
  word: number | null,
): boolean {
  return room.size === back.full || room.word === word;
}

/** The pill's word at its full size unless the pill would be wider than its room, then the size that fits; never below 15. */
export function pillTextSize(scale: number, word: number, room: number): number {
  return backWordSize(pillBack(scale), word, room);
}

/** How much a back's word grows: with the text, and no further than a title drawn at `titleCap` (sc-28812). */
export function backScale(fontScale: number, titleCap: number | null): number {
  return capUnderTitle(titleCap ?? Infinity, PILL_TEXT, fontScale);
}
