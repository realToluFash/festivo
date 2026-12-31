import type { CoverLayout } from '../../components/TodayCover.tsx';
import {
  CAMERA_TOP,
  FINDER_GAP,
  HINT,
  PHONE_FINDER,
  PHONE_FINDER_LEAST,
  UPRIGHT_FINDER,
} from '../../kit/scanLayout.ts';

/** What stands between the end of a notice and the brackets, however tall the notice. */
export const UNDER_NOTICE = 16;
export const SIDE_BAR = 64;
export const SIDE_COLUMN = 420;
const SIDE_FINDER = 360;
const FOOT = 16;
const RESULT_LEAST = 0.4;
/** Beside the camera the tallest result drawn, two people and a notice, all but reaches the place kept for Got it. */
const UNDER_PLACE: Record<CoverLayout, number> = {
  phone: UNDER_NOTICE,
  portrait: UNDER_NOTICE,
  landscape: 4,
};

const FULL: Record<CoverLayout, number> = {
  phone: PHONE_FINDER,
  portrait: UPRIGHT_FINDER,
  landscape: SIDE_FINDER,
};

export interface Finder {
  left: number;
  top: number;
  side: number;
}

/** Where the brackets stand, and with them the area a code is read in: at rest in the middle of the room under the bar, or as far down as the end of a notice sends them. Where the window ends before they do, they give up size, never the room under the notice. */
export function finderIn({
  layout,
  width,
  height,
  insets,
  headEnd,
  noticeEnd = null,
  hint = HINT,
}: {
  layout: CoverLayout;
  /** The camera's own, without the column beside it. */
  width: number;
  height: number;
  insets: { top: number; bottom: number };
  /** Where the bar, the event and the count end. */
  headEnd: number;
  noticeEnd?: number | null;
  /** How tall the words under the brackets are; null where they stand somewhere else. */
  hint?: number | null;
}): Finder {
  const beside = layout === 'landscape';
  const full = FULL[layout];
  const bar = insets.top + (beside ? SIDE_BAR : CAMERA_TOP);
  const under = beside || hint == null ? 0 : FINDER_GAP + hint;
  const rest = bar + (height - bar - full - under) / 2;
  const clear = Math.max(headEnd, noticeEnd ?? 0) + UNDER_NOTICE;
  const top = Math.max(rest, clear);
  const left = height - Math.max(insets.bottom, FOOT) - top - under;
  const side = Math.max(PHONE_FINDER_LEAST, Math.min(full, left));

  return { left: (width - side) / 2, top, side };
}

/** How tall a result may stand before its party scrolls: never into the notice's place, with a notice up or without one, so nothing there answers a press meant for Got it. */
export function resultMost(
  layout: CoverLayout,
  height: number,
  placeEnd: number,
  foot = 0,
): number {
  return Math.floor(height - placeEnd - UNDER_PLACE[layout] - foot);
}

/** How tall all that is over the camera may stand at the accessibility text sizes: the brackets at their least, or a result, still fits under it. The same with a result open or not, so Got it never moves as one opens. */
export function headMost(
  height: number,
  insets: { top: number; bottom: number },
  hint: number | null,
): number {
  const finder =
    PHONE_FINDER_LEAST + (hint == null ? 0 : FINDER_GAP + hint) + Math.max(insets.bottom, FOOT);

  return Math.floor(
    height - insets.top - UNDER_NOTICE - Math.max(finder, Math.round(height * RESULT_LEAST)),
  );
}

/** Less than this beside Check in and a name breaks inside a word. */
const NAME_LEAST = 124;

/** Whether Check in leaves a name too little room beside it: a companion's stands further in, so theirs gives way first. */
export function crowdsName(
  wide: { row: number; action: number },
  inset: number,
  scale: number,
): boolean {
  return wide.row > 0 && wide.action > 0 && wide.row - inset - wide.action < NAME_LEAST * scale;
}
