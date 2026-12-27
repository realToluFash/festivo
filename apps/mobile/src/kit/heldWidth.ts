import { tokens } from '../theme/tokens.ts';

/** The turning mark's side in a button that is sending. */
export const TURNING_SIDE = 16;

/** What a mark and the gap after it take beside a button's words. */
export function markRoom(mark: number): number {
  return mark > 0 ? mark + tokens.spaceSm : 0;
}

/** The widest of a pill's faces on one line, its mark and the gap counted and a point over for rounding. Null until every one is measured. */
export function heldWidth(
  faces: readonly { words: string; mark: number }[],
  widthOf: (words: string) => number | undefined,
): number | null {
  let widest: number | null = null;
  for (const { words, mark } of faces) {
    const width = widthOf(words);
    if (width == null) return null;
    widest = Math.max(widest ?? 0, Math.ceil(width) + 1 + markRoom(mark));
  }

  return widest;
}
