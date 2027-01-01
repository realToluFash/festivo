import { tokens } from '../theme/tokens.ts';

export const CAMERA_TOP = 56;
export const UPRIGHT_FINDER = 340;
export const PHONE_FINDER = 248;
export const PHONE_FINDER_LEAST = 200;
export const FINDER_GAP = 18;
export const HINT = 36;
export const UPRIGHT_HEAD_TOP = 10;
const WARNING_MOST = 0.36;

/** The viewfinder under a stacked top: its full size, or 30% of the window's height where that is less. */
export function stackedFinder(height: number): number {
  return Math.min(UPRIGHT_FINDER, Math.round(height * 0.3));
}

/** A phone's viewfinder under a stacked top: the room it is left, between its least and its full size. */
export function phoneStackedFinder(room: number): number {
  return Math.max(PHONE_FINDER_LEAST, Math.min(PHONE_FINDER, Math.floor(room)));
}

/** Where the viewfinder starts on an upright iPad, centred with its hint in the room under the top bar. */
export function uprightFinderTop(height: number, insetTop: number): number {
  const top = insetTop + CAMERA_TOP;

  return top + (height - top - UPRIGHT_FINDER - FINDER_GAP - HINT) / 2;
}

/** How tall the count, the offline strip and the warning may stand together before they reach the viewfinder on an upright iPad. */
export function uprightHeadMost(height: number, insetTop: number): number {
  return uprightFinderTop(height, insetTop) - insetTop - UPRIGHT_HEAD_TOP - tokens.spaceMd;
}

/** How tall the warning may stand on a phone before it scrolls inside, so large text leaves the viewfinder on screen. */
export function phoneWarningMost(height: number): number {
  return Math.round(height * WARNING_MOST);
}
