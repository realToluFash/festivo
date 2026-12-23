import { atAccessibilitySizes } from '../../layout/textSize.ts';
import { tokens } from '../../theme/tokens.ts';

/** The drawn widths of the view switch, Print and the room they share, 0 until each is laid out. */
export interface ControlWidths {
  views: number;
  print: number;
  room: number;
}

export const NO_WIDTHS: ControlWidths = { views: 0, print: 0, room: 0 };

/** Whether the view switch and Print leave the room for the strip above it: from the accessibility text sizes, and at any size where the two do not fit side by side (sc-204115). */
export function stripShown(fontScale: number, { views, print, room }: ControlWidths): boolean {
  if (atAccessibilitySizes(fontScale)) return true;
  if (views === 0 || print === 0 || room === 0) return false;

  return views + tokens.spaceSm + print > room - 2 * tokens.spaceXl;
}

/** `now` with one width laid out again. A change of a point or less is rounding, and is dropped so the layout never swings between the two. */
export function widthLaid(
  now: ControlWidths,
  part: keyof ControlWidths,
  width: number,
): ControlWidths {
  return Math.abs(now[part] - width) <= 1 ? now : { ...now, [part]: width };
}
