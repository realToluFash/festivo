export const CLEARED_GUARD_MS = 500;

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function lastBounds(was: Bounds | null, measured: Bounds): Bounds | null {
  if (measured.width <= 0 || measured.height <= 0) return was;
  if (
    was != null &&
    was.x === measured.x &&
    was.y === measured.y &&
    was.width === measured.width &&
    was.height === measured.height
  )
    return was;

  return measured;
}

export function placedIn(window: Bounds, layer: { x: number; y: number }): Bounds {
  return { ...window, x: window.x - layer.x, y: window.y - layer.y };
}

export interface ClearedGuard {
  at: Bounds;
  held: number;
  open: boolean;
}

export function guardOnClear(
  wasShowing: boolean,
  showing: boolean,
  last: Bounds | null,
): ClearedGuard | null {
  if (!wasShowing || showing || last == null) return null;

  return { at: last, held: 0, open: false };
}
