import { type RoomUnits } from './roomSize.ts';

/** An item as the floor sees it: its middle, its turn, and half its width and length with chairs and a row's tab, before it turns. */
export interface Footprint {
  xCm: number;
  yCm: number;
  rotation: number;
  round: boolean;
  half: [number, number];
}

export interface FloorBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const CM_PER_INCH = 2.54;

/** Snap to grid and the arrow keys (pm, 20 Oct): 10 cm, 10 cm and 1 m, or 6 in, 3 in and 1 ft. */
export const FLOOR_STEPS: Record<RoomUnits, { grid: number; key: number; bigKey: number }> = {
  metric: { grid: 10, key: 10, bigKey: 100 },
  us: { grid: 6 * CM_PER_INCH, key: 3 * CM_PER_INCH, bigKey: 12 * CM_PER_INCH },
};

type Corner = readonly [number, number];

function turned([x, y]: Corner, degrees: number): [number, number] {
  const a = (degrees * Math.PI) / 180;

  return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
}

export function floorBox(item: Footprint, at: [number, number] = [item.xCm, item.yCm]): FloorBox {
  const [ex, ey] = item.half;
  const angle = (item.rotation * Math.PI) / 180;
  const halfX = item.round ? ex : Math.abs(ex * Math.cos(angle)) + Math.abs(ey * Math.sin(angle));
  const halfY = item.round ? ey : Math.abs(ex * Math.sin(angle)) + Math.abs(ey * Math.cos(angle));

  return { x0: at[0] - halfX, y0: at[1] - halfY, x1: at[0] + halfX, y1: at[1] + halfY };
}

/** As the API's FloorGeometry::inside: half a centimetre of rounding either way is still inside. */
export function insideRoom(
  item: Footprint,
  room: { widthCm: number; lengthCm: number },
  at: [number, number] = [item.xCm, item.yCm],
): boolean {
  const box = floorBox(item, at);

  return (
    box.x0 >= -0.5 &&
    box.y0 >= -0.5 &&
    box.x1 <= room.widthCm + 0.5 &&
    box.y1 <= room.lengthCm + 0.5
  );
}

/** How far a step of several items may go before the first of them meets a wall: it stops at the edge. */
export function shiftWithin(
  items: readonly Footprint[],
  room: { widthCm: number; lengthCm: number },
  [dx, dy]: [number, number],
): [number, number] {
  let x = dx;
  let y = dy;

  for (const item of items) {
    const box = floorBox(item);

    x = Math.min(Math.max(x, Math.min(0, -box.x0)), Math.max(0, room.widthCm - box.x1));
    y = Math.min(Math.max(y, Math.min(0, -box.y0)), Math.max(0, room.lengthCm - box.y1));
  }

  return [x, y];
}

export function snapToGrid(cm: number, units: RoomUnits, on: boolean): number {
  const step = FLOOR_STEPS[units].grid;

  return Math.round(on ? Math.round(cm / step) * step : cm);
}

export function keyStep(units: RoomUnits, big: boolean): number {
  return big ? FLOOR_STEPS[units].bigKey : FLOOR_STEPS[units].key;
}

export interface Outline {
  circle?: { at: Corner; r: number };
  corners: readonly Corner[];
  axes: readonly Corner[];
}

export function outlineOf({ xCm, yCm, rotation, round, half: [ex, ey] }: Footprint): Outline {
  if (round) return { circle: { at: [xCm, yCm], r: ex }, corners: [], axes: [] };

  return {
    corners: (
      [
        [-ex, -ey],
        [ex, -ey],
        [ex, ey],
        [-ex, ey],
      ] as Corner[]
    ).map((corner): Corner => {
      const [x, y] = turned(corner, rotation);

      return [xCm + x, yCm + y];
    }),
    axes: [turned([1, 0], rotation), turned([0, 1], rotation)],
  };
}

/** An outline worked out with its item at 0, 0, moved to a spot. */
export function outlineAt(origin: Outline, x: number, y: number): Outline {
  return {
    ...origin,
    ...(origin.circle && { circle: { ...origin.circle, at: [x, y] } }),
    corners: origin.corners.map(([cx, cy]): Corner => [x + cx, y + cy]),
  };
}

function project(points: readonly Corner[], axis: Corner): [number, number] {
  let low = Infinity;
  let high = -Infinity;

  for (const [x, y] of points) {
    const value = x * axis[0] + y * axis[1];

    if (value < low) low = value;
    if (value > high) high = value;
  }
  return [low, high];
}

function distanceTo(corners: readonly Corner[], [px, py]: Corner): number {
  let inside = true;
  let nearest = Infinity;

  corners.forEach(([x, y], index) => {
    const [nx, ny] = corners[(index + 1) % corners.length]!;
    const [dx, dy] = [nx - x, ny - y];
    const [ox, oy] = [px - x, py - y];
    const along = Math.max(0, Math.min(1, (ox * dx + oy * dy) / (dx * dx + dy * dy)));

    if (dx * oy - dy * ox < 0) inside = false;
    nearest = Math.min(nearest, Math.hypot(ox - along * dx, oy - along * dy));
  });
  return inside ? 0 : nearest;
}

/** Two items whose chairs cross by more than a centimetre: circle against circle, circle against a turned box, or two turned boxes by their axes. */
export function outlinesOverlap(a: Outline, b: Outline): boolean {
  const gap = 1;

  if (a.circle != null && b.circle != null) {
    const [ax, ay] = a.circle.at;
    const [bx, by] = b.circle.at;

    return Math.hypot(ax - bx, ay - by) < a.circle.r + b.circle.r - gap;
  }
  if (a.circle != null) return distanceTo(b.corners, a.circle.at) < a.circle.r - gap;
  if (b.circle != null) return distanceTo(a.corners, b.circle.at) < b.circle.r - gap;

  return [...a.axes, ...b.axes].every((axis) => {
    const [a0, a1] = project(a.corners, axis);
    const [b0, b1] = project(b.corners, axis);

    return a1 - gap > b0 && b1 - gap > a0;
  });
}

export function overlapping(a: Footprint, b: Footprint): boolean {
  return outlinesOverlap(outlineOf(a), outlineOf(b));
}
