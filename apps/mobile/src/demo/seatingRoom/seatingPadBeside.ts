import type { Size } from '../../kit/seatingRoom.ts';

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Where a popover may stand: clear of the bar over the room, of the guests beside it and of the keyboard. */
export interface Bounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface Beside {
  left: number;
  top: number;
  most: number;
}

export const EDGE = 12;
export const UNDER_BAR = 84;
const OFF_TABLE = 31;
const ABOVE_TABLE = 40;
const OFF_CHAIR = 18;
const ABOVE_CHAIR = 58;
const UNDER_CHAIR = 12;
const PAST_CHAIR = 14;
const OFF_CARD = 12;
const UNDER_ROW = 8;

export function boundsOf(box: Size, guests: number, keys: number, top = UNDER_BAR): Bounds {
  return {
    left: EDGE,
    top,
    right: box.w - guests - EDGE,
    bottom: box.h - keys - EDGE,
  };
}

function kept(at: number, size: number, from: number, to: number): number {
  return Math.max(from, Math.min(at, to - size));
}

function settled(left: number, top: number, size: Size, bounds: Bounds): Beside {
  const at = kept(top, size.h, bounds.top, bounds.bottom);

  return {
    left: kept(left, size.w, bounds.left, bounds.right),
    top: at,
    most: Math.max(0, bounds.bottom - at),
  };
}

/** On the side asked for, on the other where only that one has room, and over it where neither has. */
function toSide(
  target: Box,
  size: Size,
  gap: number,
  first: 'left' | 'right',
  bounds: Bounds,
): number {
  const sides = {
    right: target.left + target.width + gap,
    left: target.left - gap - size.w,
  };
  const other = first === 'left' ? 'right' : 'left';
  const stands = (side: 'left' | 'right') =>
    side === 'right' ? sides.right + size.w <= bounds.right : sides.left >= bounds.left;

  return sides[stands(first) || !stands(other) ? first : other];
}

/** Level with its table where the iPad stands upright, with room below, and round its middle on its side. */
export function besideTable(target: Box, size: Size, bounds: Bounds, upright: boolean): Beside {
  const left = toSide(target, size, OFF_TABLE, 'right', bounds);
  const top = upright ? target.top - ABOVE_TABLE : target.top + (target.height - size.h) / 2;

  return settled(left, top, size, bounds);
}

/** Away from the chair’s own table first, so the table stays in sight. */
export function besideChair(
  chair: { x: number; y: number; r: number },
  outward: 'left' | 'right',
  size: Size,
  bounds: Bounds,
): Beside {
  const { x, y, r } = chair;
  const target = { left: x - r, top: y - r, width: 2 * r, height: 2 * r };

  return settled(toSide(target, size, OFF_CHAIR, outward, bounds), y - ABOVE_CHAIR, size, bounds);
}

/** A chair that only says what it is keeps its few words under it, clear of the chairs beside it. */
export function underChair(
  { x, y, r }: { x: number; y: number; r: number },
  size: Size,
  bounds: Bounds,
): Beside {
  return settled(x + r - size.w - PAST_CHAIR, y + r + UNDER_CHAIR, size, bounds);
}

export function besideCard(target: Box, size: Size, bounds: Bounds): Beside {
  const left = toSide(target, size, OFF_CARD, 'right', bounds);

  return settled(left, target.top + OFF_CARD, size, bounds);
}

export function underRow(target: Box, left: number, size: Size, bounds: Bounds): Beside {
  const under = target.top + target.height + UNDER_ROW;
  const over = target.top - UNDER_ROW - size.h;

  return settled(
    left,
    under + size.h > bounds.bottom && over >= bounds.top ? over : under,
    size,
    bounds,
  );
}

/** In the middle of the page, until the zoom bar reaches that far. */
export function chipPush({
  across,
  wide,
  beside,
}: {
  across: number;
  wide: number;
  beside: number;
}): number {
  return wide > 0 ? Math.max(0, Math.ceil(beside - (across - wide) / 2)) : 0;
}

const STEP_DOWN = 0.05;

/** How far the bar's words may grow next, once it was seen too wide at `most`. */
export function nextMost(most: number, wide: number, room: number): number {
  return wide > room ? Math.max(1, most - STEP_DOWN) : most;
}
