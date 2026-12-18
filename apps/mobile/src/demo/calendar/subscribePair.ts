import { tokens } from '../../theme/tokens.ts';

const PILL_SIDE = tokens.spaceXxl;
const RING = 1.5;
const GLYPH = 18;

export type PairLayout = 'row' | 'stack';

/** What a pill `width` wide leaves its label: less its sides, its ring, its glyph and the gap beside it. */
export function labelRoom(width: number): number {
  return width - 2 * (PILL_SIDE + RING) - GLYPH - tokens.spaceSm;
}

export function halfOf(width: number): number {
  return (width - tokens.spaceMd) / 2;
}

/** Decided once for the pair, on the widest label either pill can show, so Copied never moves it; stacked until every label is measured. */
export function pairLayout(
  labels: readonly (number | undefined)[],
  width: number | null,
): PairLayout {
  if (width == null || labels.some((label) => label == null)) return 'stack';

  const widest = Math.max(...labels.map((label) => label ?? 0));

  return widest <= labelRoom(halfOf(width)) ? 'row' : 'stack';
}
