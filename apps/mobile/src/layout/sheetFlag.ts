import type { PlatformOSType } from 'react-native';

import { wholePixelRoom } from './textSize.ts';

export const FLAG_MARK = 13;
export const FLAG_GAP = 4;

/** The room a flag's words have on a table's sheet: the line less main's mark and its gap, cut to whole pixels less one on every platform, as `useWholeWords` already cuts it on Android. A word fitted within a fraction of a point is measured on a line of its own though drawn whole, and its box keeps the empty line (sc-146172). */
export function flagRoom(line: number, os: PlatformOSType, pixelRatio: number): number {
  const slot = Math.max(0, line - FLAG_MARK - FLAG_GAP);

  return os === 'android' ? slot : wholePixelRoom(slot, pixelRatio);
}
