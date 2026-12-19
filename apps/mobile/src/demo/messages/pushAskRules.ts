import { fitWidest } from '../../layout/textSize.ts';

/** Turn on push?'s heading and its explanation at the default text size, as main draws them. */
export const PUSH_TITLE = 16;
export const PUSH_REASON = 14;

/** sc-192307, sc-94028's rule at every text size: `size` × the text size while the widest word fits `room`, else the largest at which it fits whole, never under `size`. */
export function pushAskSize(size: number, scale: number, widest: number, room: number): number {
  return fitWidest(size, size * scale, widest, Math.max(room, 1));
}
