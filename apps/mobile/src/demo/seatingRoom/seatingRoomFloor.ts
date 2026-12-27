import type { RoomFeature, SeatingPlan } from '@soirely/api-client';
import { type FloorBox, type FloorItem, boxOf, floorItems } from '@soirely/domain';

const STEP_CM = 10;
const ITEM_CLEAR_CM = 46;
const FEATURE_CLEAR_CM = 30;
const SEAT_NAME_CM = 160;
const CLEAR_REACH_RINGS = 21;
export const COPY_OFFSET_CM = [60, 420] as const;

export type Spot = readonly [number, number];
export type Room = Pick<SeatingPlan, 'widthCm' | 'lengthCm'>;

/** Where the search for free floor starts. A phone cannot move a table, and one left in the middle of a small room would block it for good. */
export const STARTS_AT = {
  phone: (): Spot => [0, 0],
  tablet: ({ widthCm, lengthCm }: Room): Spot => [
    Math.floor(widthCm / 2),
    Math.floor(lengthCm / 2),
  ],
};
export type Device = keyof typeof STARTS_AT;

export function featureBox(feature: RoomFeature): FloorBox {
  const angle = (feature.rotation * Math.PI) / 180;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const [a, b] = [feature.widthCm / 2, feature.lengthCm / 2];
  const oval = feature.shape === 'oval';
  const x = oval ? Math.hypot(a * cos, b * sin) : Math.abs(a * cos) + Math.abs(b * sin);
  const y = oval ? Math.hypot(a * sin, b * cos) : Math.abs(a * sin) + Math.abs(b * cos);

  return {
    x0: feature.xCm - x,
    y0: feature.yCm - y,
    x1: feature.xCm + x,
    y1: feature.yCm + y,
  };
}

function withNameRoom(item: FloorItem, box: FloorBox): FloorBox {
  return item.kind === 'seat' ? { ...box, x1: box.x1 + SEAT_NAME_CM } : box;
}

function placedAt(item: FloorItem, [xCm, yCm]: Spot): FloorItem {
  return { ...item, one: { ...item.one, xCm, yCm } } as FloorItem;
}

function near(box: FloorBox, other: FloorBox, clear: number): boolean {
  return (
    box.x0 < other.x1 + clear &&
    other.x0 < box.x1 + clear &&
    box.y0 < other.y1 + clear &&
    other.y0 < box.y1 + clear
  );
}

function shifted(box: FloorBox, x: number, y: number): FloorBox {
  return { x0: box.x0 + x, y0: box.y0 + y, x1: box.x1 + x, y1: box.y1 + y };
}

/** One ring of steps, nearest first; as near, below, then above, right and left. */
function ringOf(ring: number): Spot[] {
  const across = Array.from({ length: 2 * ring + 1 }, (_, index) => index - ring);
  const spots = across.flatMap((dx): Spot[] =>
    Math.abs(dx) === ring
      ? across.map((dy) => [dx, dy])
      : [
          [dx, -ring],
          [dx, ring],
        ],
  );
  const side = ([dx, dy]: Spot) => {
    if (Math.abs(dy) > Math.abs(dx)) return dy > 0 ? 0 : 1;

    return dx > 0 ? 2 : 3;
  };
  const rank = (spot: Spot) => (spot[0] ** 2 + spot[1] ** 2) * 4 + side(spot);

  return spots.sort((a, b) => rank(a) - rank(b));
}

/** The API's FloorGeometry::nearestFree: the nearest spot clear of everything, or one that only overlaps nothing when no clear one is close behind it; null when the room has neither. */
export function nearestFree(plan: SeatingPlan, item: FloorItem, from: Spot): Spot | null {
  const start = from.map((cm) => Math.round(cm / STEP_CM) * STEP_CM) as [number, number];
  const body = boxOf(placedAt(item, start));
  const placing = withNameRoom(item, body);
  const others = floorItems(plan).filter((other) => other.one.id !== item.one.id);
  const bodies = others.map(boxOf);
  const placings = others.map((other, index) => withNameRoom(other, bodies[index]!));
  const features = plan.features.map(featureBox);
  const last = Math.max(plan.widthCm, plan.lengthCm) / STEP_CM;
  let free: { spot: Spot; ring: number } | null = null;

  for (let ring = 0; ring <= last; ring += 1) {
    if (free != null && ring - free.ring > CLEAR_REACH_RINGS) return free.spot;
    for (const [i, j] of ringOf(ring)) {
      const [x, y] = [i * STEP_CM, j * STEP_CM];
      const box = shifted(body, x, y);
      if (!inRoom(box, plan)) continue;
      const wanted = shifted(placing, x, y);
      const spot: Spot = [start[0] + x, start[1] + y];
      const clear =
        !placings.some((other) => near(wanted, other, ITEM_CLEAR_CM)) &&
        !features.some((other) => near(wanted, other, FEATURE_CLEAR_CM));
      if (clear) return spot;
      if (free == null && ![...bodies, ...features].some((other) => near(box, other, 0)))
        free = { spot, ring };
    }
  }

  return free?.spot ?? null;
}

function inRoom(box: FloorBox, { widthCm, lengthCm }: Room): boolean {
  return box.x0 >= -0.5 && box.y0 >= -0.5 && box.x1 <= widthCm + 0.5 && box.y1 <= lengthCm + 0.5;
}

export function pulledIn(plan: SeatingPlan, item: FloorItem, [x, y]: Spot): Spot {
  const box = boxOf(placedAt(item, [x, y]));
  const [halfX, halfY] = [(box.x1 - box.x0) / 2, (box.y1 - box.y0) / 2];

  return [
    Math.round(Math.min(Math.max(x, halfX), plan.widthCm - halfX)),
    Math.round(Math.min(Math.max(y, halfY), plan.lengthCm - halfY)),
  ];
}

/** What a wall moving in would cut: what already stood past it stays, and refuses nothing (sc-4000). */
export function cutByWalls(plan: SeatingPlan, to: Room): string[] {
  const cut = (box: FloorBox) =>
    (to.widthCm < plan.widthCm && box.x1 > to.widthCm + 0.5) ||
    (to.lengthCm < plan.lengthCm && box.y1 > to.lengthCm + 0.5);

  return [
    ...floorItems(plan).flatMap((item) => (cut(boxOf(item)) ? [item.one.id] : [])),
    ...plan.features.flatMap((feature) => (cut(featureBox(feature)) ? [feature.id] : [])),
  ];
}
