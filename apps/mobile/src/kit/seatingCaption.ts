import { tokens } from '../theme/tokens.ts';
import { PAD_UNDER_TOOLS, type Pad, type RoomView } from './seatingRoom.ts';

const TOOLS_HEIGHT = tokens.sizeHitPhonePrimary + 2 * tokens.spaceXxs;

/** The room's name and dimensions as drawn, without the card behind them. */
export interface CaptionSize {
  w: number;
  h: number;
}

/** The first line clear of the view switch and Print, where the caption goes when it does not fit between them. */
export const CAPTION_ROW = tokens.spaceXl + TOOLS_HEIGHT + tokens.spaceXxs;
export const CAPTION_GAP = tokens.spaceSm;

/** The caption, once it is too wide for the space between the view switch and Print, null while it fits there or any of the three is still to be measured (sc-208108). */
export function captionOnRow(
  size: CaptionSize | null,
  viewsEnd: number,
  printStart: number,
): CaptionSize | null {
  if (size == null || viewsEnd === 0 || printStart === 0) return null;
  const card = size.w + 2 * tokens.spaceSm;

  return card > printStart - viewsEnd - 2 * tokens.spaceMd ? size : null;
}

/** Where the caption's card starts between the view switch and Print: over the room's left wall, and held clear of both once the plan is moved. */
export function besideLeft(
  size: CaptionSize | null,
  ox: number,
  viewsEnd: number,
  printStart: number,
): number {
  const first = viewsEnd + tokens.spaceMd;
  if (size == null) return first;
  const last = printStart - tokens.spaceMd - size.w - 2 * tokens.spaceSm;

  return Math.max(first, Math.min(ox, last));
}

/** The room's margins, with the caption's row kept above its wall when it has one. */
export function padFor(rowHeight: number | null): Pad {
  if (rowHeight == null) return PAD_UNDER_TOOLS;
  const [, right, bottom, left] = PAD_UNDER_TOOLS;

  return [CAPTION_ROW + rowHeight + CAPTION_GAP, right, bottom, left];
}

/** Where the caption's row is drawn: on the room's top left corner, and held under the tools and inside the drawing, on its card, once the plan is moved. */
export function rowPlace(
  size: CaptionSize,
  v: RoomView,
  width: number,
  bar: { top: number; bottom: number } | null,
): { left: number; top: number; maxWidth: number; over: boolean } {
  const maxWidth = width - 2 * tokens.spaceXl;
  const above = v.oy - CAPTION_GAP - size.h;
  const held = Math.max(above, CAPTION_ROW);
  const top =
    bar != null && held + size.h > bar.top && held < bar.bottom + tokens.spaceXxs
      ? bar.bottom + tokens.spaceXxs
      : held;
  const over = top - above > 0.5;
  const drawn = Math.min(maxWidth, size.w + (over ? 2 * tokens.spaceSm : 0));
  const furthest = width - tokens.spaceXl - drawn;

  return { left: Math.max(tokens.spaceXl, Math.min(v.ox, furthest)), top, maxWidth, over };
}
