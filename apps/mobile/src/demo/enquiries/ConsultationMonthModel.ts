import { tokens } from '../../theme/tokens.ts';

/** "14:30" in Instrument Sans Medium with tabular figures: 2.665 em, so 31.98 at 12 and 33.31 at 12.5. */
export const TIME_EM = 2.665;
export const ELLIPSIS_EM = 0.7;

export const PHONE_EDGE = tokens.spaceXxl;
export const PHONE_SHAPE = 10;
export const WIDE_SHAPE = 12;

export interface MarkBox {
  left: number;
  width: number;
  inner: number;
}

/** A phone's mark has no fill and no outline, so it takes the whole cell bar the day's 1 px rule; the iPad's chip keeps 5 and 4 of air, its border and its padding. */
export function markBox(cw: number, wide: boolean): MarkBox {
  if (!wide) return { left: 1, width: cw - 1, inner: cw - 1 };

  const width = cw - 9;

  return { left: 5, width, inner: width - 2 - 2 * tokens.spaceXxs };
}

/** The room the words keep after the shape and its gap. */
export function wordsRoom(cw: number, wide: boolean): number {
  const box = markBox(cw, wide);

  return wide
    ? box.inner - WIDE_SHAPE - tokens.spaceXxs
    : box.inner - PHONE_SHAPE - tokens.spaceHair;
}

export function timeWidth(size: number): number {
  return TIME_EM * size;
}

/** Whether the start time is drawn whole in a grid `grid` wide. On the iPad the words after it may cut, so it needs an ellipsis' room past it. */
export function timeWhole(grid: number, wide: boolean): boolean {
  const size = wide ? 12.5 : 12;
  const need = timeWidth(size) + (wide ? ELLIPSIS_EM * size : 0);

  return wordsRoom(grid / 7, wide) >= need;
}

export function phoneGrid(screen: number): number {
  return screen - 2 * PHONE_EDGE;
}
