import { type FloorBox, type Footprint, floorBox } from '@soirely/domain';

import { turned } from './seatingDraw.ts';

export type Point = [number, number];

/** What automatic placement keeps between items, and for a single seat's name, as the API's FloorGeometry. */
export const PLACE_CLEAR = 46;
export const SEAT_NAME_ROOM = 160;
/** How far from the pointer, in cm, a new item goes to keep every name clear; past it, the nearest spot that overlaps no item wins. */
export const NAMES_REACH = 500;

const RING_STEP = 10;
const CLEAR_REACH = Math.ceil((PLACE_CLEAR + SEAT_NAME_ROOM) / RING_STEP);
const NEAR_CELL = 100;
/** More than half the widest grid step, 6 in, and the half centimetre a wall allows. */
const SETTLES_WITHIN = 10;
const NAME_SPOTS = 6;
const SIGHT_GAP = 4;
const LIT_REACH = 10;
const TAB_HALF = 12;

export interface Drawn {
  body: FloorBox;
  chosen: FloorBox;
  words: readonly FloorBox[];
}

export interface Standing {
  at: Footprint;
  single: boolean;
}

export interface Clearance {
  /** The new item as drawn with its centre at 0, 0. */
  own: Drawn;
  theirs: readonly FloorBox[];
  /** Below 50%, where words grow past the gaps between items, only the items themselves are kept clear. */
  zoomedOut: boolean;
  namesKept?: ((mine: readonly FloorBox[]) => boolean) | undefined;
  sight?: Sight | undefined;
}

export interface Sight {
  reach: number;
  sees: (mine: readonly FloorBox[]) => boolean;
}

export interface View {
  ox: number;
  oy: number;
  w: number;
  h: number;
  tools: readonly FloorBox[];
}

export interface NamedFeature {
  id: string;
  at: Point;
  size: Point;
  rotation: number;
  oval: boolean;
  fixed: boolean;
  name: FloorBox;
  bounds: FloorBox;
}

interface Room {
  widthCm: number;
  lengthCm: number;
}

function meets(a: FloorBox, b: FloorBox): boolean {
  return a.x1 > b.x0 && b.x1 > a.x0 && a.y1 > b.y0 && b.y1 > a.y0;
}

export function apart(a: FloorBox, b: FloorBox, clear: number): boolean {
  return (
    a.x1 + clear <= b.x0 || b.x1 + clear <= a.x0 || a.y1 + clear <= b.y0 || b.y1 + clear <= a.y0
  );
}

function shifted(box: FloorBox, x: number, y: number): FloorBox {
  return { x0: box.x0 + x, y0: box.y0 + y, x1: box.x1 + x, y1: box.y1 + y };
}

export function boxAround([x, y]: Point, w: number, h: number): FloorBox {
  return { x0: x - w / 2, y0: y - h / 2, x1: x + w / 2, y1: y + h / 2 };
}

export function onRoomFloor([x, y]: Point, room: Room): boolean {
  return x >= 0 && y >= 0 && x <= room.widthCm && y <= room.lengthCm;
}

export function spaceOf({ at, single }: Standing): FloorBox {
  const box = floorBox(at);

  return single ? { ...box, x1: box.x1 + SEAT_NAME_ROOM } : box;
}

export function drawnFrom(
  at: Footprint,
  name: FloorBox | null,
  tab: Point | null,
  s: number,
): Drawn {
  const body = floorBox(at);
  const reach = LIT_REACH / s;
  const words: FloorBox[] =
    name == null ? [] : [{ x0: name.x0 / s, y0: name.y0 / s, x1: name.x1 / s, y1: name.y1 / s }];

  if (tab != null) {
    const [dx, dy] = turned(tab, at.rotation);

    words.push(
      boxAround(
        [at.xCm + dx, at.yCm + dy],
        (2 * TAB_HALF) / s,
        2 * Math.max(LIT_REACH / s, at.half[1]),
      ),
    );
  }

  return {
    body,
    chosen: {
      x0: body.x0 - reach,
      y0: body.y0 - reach,
      x1: body.x1 + reach,
      y1: body.y1 + reach,
    },
    words,
  };
}

function nearOf(
  boxes: readonly FloorBox[],
  own: FloorBox,
  clear: number,
): (x: number, y: number) => number[] {
  const cells = new Map<number, number[]>();
  const cell = (v: number) => Math.floor(v / NEAR_CELL);
  const key = (cx: number, cy: number) => cx * 1_000_000 + cy;

  boxes.forEach((box, i) => {
    for (
      let cx = cell(box.x0 - clear - own.x1 - 1);
      cx <= cell(box.x1 + clear - own.x0 + 1);
      cx += 1
    )
      for (
        let cy = cell(box.y0 - clear - own.y1 - 1);
        cy <= cell(box.y1 + clear - own.y0 + 1);
        cy += 1
      ) {
        const near = cells.get(key(cx, cy));

        if (near == null) cells.set(key(cx, cy), [i]);
        else near.push(i);
      }
  });

  return (x, y) => cells.get(key(cell(x), cell(y))) ?? [];
}

function preferred([dx, dy]: Point): number {
  if (Math.abs(dy) > Math.abs(dx)) return dy > 0 ? 0 : 1;
  return dx > 0 ? 2 : 3;
}

const rings: Point[][] = [];

function ringOf(ring: number): Point[] {
  const known = rings[ring];

  if (known != null) return known;
  const tries: Point[] = [];

  for (let dx = -ring; dx <= ring; dx += 1) {
    const edge = Math.abs(dx) === ring;

    for (let dy = -ring; dy <= ring; dy += edge ? 1 : 2 * ring)
      tries.push([dx * RING_STEP, dy * RING_STEP]);
  }
  tries.sort((a, b) => Math.hypot(...a) - Math.hypot(...b) || preferred(a) - preferred(b));
  rings[ring] = tries;

  return tries;
}

type Corner = readonly [number, number];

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
      ] as Point[]
    ).map((corner): Corner => {
      const [x, y] = turned(corner, rotation);

      return [xCm + x, yCm + y];
    }),
    axes: [turned([1, 0], rotation), turned([0, 1], rotation)],
  };
}

function outlineAt(origin: Outline, x: number, y: number): Outline {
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

/** As the domain's overlapping, on outlines already worked out. */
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

type Allowed = (x: number, y: number) => boolean;

function staysLegible(room: Room, clearance: Clearance | undefined): Allowed | null {
  if (clearance == null || clearance.zoomedOut) return null;
  const { own, theirs, namesKept } = clearance;
  const parts = [own.chosen, ...own.words].map((box) => ({ box, near: nearOf(theirs, box, 0) }));

  return (x, y) => {
    const mine = parts.map(({ box }) => shifted(box, x, y));

    return (
      mine
        .slice(1)
        .every(
          (box) => box.x0 >= 0 && box.y0 >= 0 && box.x1 <= room.widthCm && box.y1 <= room.lengthCm,
        ) &&
      parts.every(({ near }, k) => near(x, y).every((i) => apart(mine[k]!, theirs[i]!, 0))) &&
      (namesKept == null || namesKept(mine))
    );
  };
}

function within(body: FloorBox, room: Room, [x, y]: Point): Point {
  const clamped = (at: number, from: number, to: number, side: number) => {
    const half = (to - from) / 2;
    const middle = (from + to) / 2;

    return Math.min(Math.max(at + middle, half), side - half) - middle;
  };

  return [clamped(x, body.x0, body.x1, room.widthCm), clamped(y, body.y0, body.y1, room.lengthCm)];
}

interface Spot {
  x: number;
  y: number;
  ring: number;
  roomy: boolean;
}

/** The nearest spot to a point that holds the item, in rings of 10 cm: in view before out of it, and there with every name clear before merely overlapping no item. Made once for a plan, then asked at each movement of the pointer. */
export function freeSpots(
  item: Standing,
  others: readonly Standing[],
  room: Room,
  settle: (value: number) => number,
  clearance?: Clearance,
): (from: Point) => Point {
  const origin: Standing = { ...item, at: { ...item.at, xCm: 0, yCm: 0 } };
  const spaces = others.map(spaceOf);
  const bodies = others.map((other) => floorBox(other.at));
  const outlines = others.map((other) => outlineOf(other.at));
  const outline = outlineOf(origin.at);
  const space = spaceOf(origin);
  const body = floorBox(origin.at);
  const crowding = nearOf(spaces, space, PLACE_CLEAR);
  const touching = nearOf(bodies, body, 0);
  const legible = staysLegible(room, clearance);
  const sight = clearance?.sight;

  function spotAt(x: number, y: number, ring: number): Spot | null {
    if (
      x + body.x0 < -0.5 ||
      y + body.y0 < -0.5 ||
      x + body.x1 > room.widthCm + 0.5 ||
      y + body.y1 > room.lengthCm + 0.5
    )
      return null;
    const near = touching(x, y);

    if (near.length > 0) {
      const at = shifted(body, x, y);
      const beside = near.filter((i) => !apart(at, bodies[i]!, 0));

      if (beside.length > 0) {
        const moved = outlineAt(outline, x, y);

        if (beside.some((i) => outlinesOverlap(moved, outlines[i]!))) return null;
      }
    }
    const mine = shifted(space, x, y);

    return {
      x,
      y,
      ring,
      roomy: crowding(x, y).every((i) => apart(mine, spaces[i]!, PLACE_CLEAR)),
    };
  }

  return (from) => {
    const reachX = Math.max(room.widthCm + 0.5 - body.x1 - from[0], from[0] + 0.5 + body.x0);
    const reachY = Math.max(room.lengthCm + 0.5 - body.y1 - from[1], from[1] + 0.5 + body.y0);
    const last = Math.min(
      Math.ceil(Math.max(room.widthCm, room.lengthCm) / RING_STEP),
      Math.ceil((Math.max(reachX, reachY) + RING_STEP) / RING_STEP),
    );
    const west = -body.x0 - from[0] - SETTLES_WITHIN;
    const east = room.widthCm - body.x1 - from[0] + SETTLES_WITHIN;
    const north = -body.y0 - from[1] - SETTLES_WITHIN;
    const south = room.lengthCm - body.y1 - from[1] + SETTLES_WITHIN;
    const found: Spot[][] = [];

    function spotsIn(ring: number): Spot[] {
      const known = found[ring];

      if (known != null) return known;
      const spots: Spot[] = [];

      for (const [dx, dy] of ringOf(ring)) {
        if (dx < west || dx > east || dy < north || dy > south) continue;
        const spot = spotAt(settle(from[0] + dx), settle(from[1] + dy), ring);

        if (spot != null) spots.push(spot);
      }

      found[ring] = spots;
      return spots;
    }

    function search(most: number, allowed?: Allowed): Point | null {
      let free: Spot | null = null;

      for (let ring = 0; ring <= most; ring += 1) {
        if (free != null && ring > free.ring + CLEAR_REACH) break;
        for (const spot of spotsIn(ring)) {
          if (free != null && !spot.roomy) continue;
          if (allowed != null && !allowed(spot.x, spot.y)) continue;
          if (spot.roomy) return [spot.x, spot.y];
          free = spot;
        }
      }

      return free == null ? null : [free.x, free.y];
    }

    function named(most: number, allowed?: Allowed): Point | null {
      if (legible == null) return search(most, allowed);
      const near: Allowed = (x, y) =>
        Math.hypot(x - from[0], y - from[1]) <= NAMES_REACH &&
        (allowed == null || allowed(x, y)) &&
        legible(x, y);

      return search(Math.min(most, NAMES_REACH / RING_STEP), near) ?? search(most, allowed);
    }

    const seen =
      clearance == null || sight == null
        ? null
        : named(Math.min(last, Math.ceil(sight.reach / RING_STEP)), (x, y) =>
            sight.sees(
              [clearance.own.body, ...clearance.own.words].map((box) => shifted(box, x, y)),
            ),
          );

    return seen ?? named(last) ?? within(body, room, from);
  };
}

function holds(feature: NamedFeature, box: FloorBox): boolean {
  return (
    [
      [box.x0, box.y0],
      [box.x1, box.y0],
      [box.x1, box.y1],
      [box.x0, box.y1],
    ] as const
  ).every(([x, y]) => {
    const [dx, dy] = turned([x - feature.at[0], y - feature.at[1]], -feature.rotation);
    const ex = dx / (feature.size[0] / 2);
    const ey = dy / (feature.size[1] / 2);

    return feature.oval ? ex * ex + ey * ey <= 1 : Math.abs(ex) <= 1 && Math.abs(ey) <= 1;
  });
}

function otherSpots(
  feature: NamedFeature,
  features: readonly NamedFeature[],
  room: Room,
  gap: number,
): FloorBox[] {
  if (feature.fixed) return [];
  const w = feature.name.x1 - feature.name.x0;
  const h = feature.name.y1 - feature.name.y0;
  const steps = Array.from(
    { length: 2 * NAME_SPOTS + 1 },
    (_, i) => (i - NAME_SPOTS) / (2 * NAME_SPOTS),
  );

  return steps
    .flatMap((i) =>
      steps.map((j) => turned([i * feature.size[0], j * feature.size[1]], feature.rotation)),
    )
    .sort((a, b) => Math.hypot(...a) - Math.hypot(...b))
    .map(([dx, dy]) => boxAround([feature.at[0] + dx, feature.at[1] + dy], w, h))
    .filter(
      (box) =>
        holds(feature, box) &&
        box.x0 >= gap &&
        box.y0 >= gap &&
        box.x1 <= room.widthCm - gap &&
        box.y1 <= room.lengthCm - gap &&
        !features.some((other) => other !== feature && meets(other.name, box)),
    );
}

export function featureNames(
  features: readonly NamedFeature[],
  over: readonly FloorBox[],
  room: Room,
  gap: number,
): ReadonlyMap<string, Point> {
  const free = (box: FloorBox) => !over.some((one) => meets(one, box));

  return new Map(
    features.map((feature) => {
      const spot = free(feature.name)
        ? feature.name
        : (otherSpots(feature, features, room, gap).find(free) ?? feature.name);

      return [feature.id, [(spot.x0 + spot.x1) / 2, (spot.y0 + spot.y1) / 2]];
    }),
  );
}

export function featureNamesKept(
  features: readonly NamedFeature[],
  over: readonly FloorBox[],
  room: Room,
  gap: number,
): (mine: readonly FloorBox[]) => boolean {
  const spotsOf = new Map<NamedFeature, FloorBox[]>();
  const spotsAt = (feature: NamedFeature): FloorBox[] => {
    const known = spotsOf.get(feature);

    if (known != null) return known;
    const spots = [feature.name, ...otherSpots(feature, features, room, gap)].filter(
      (box) => !over.some((one) => meets(one, box)),
    );

    spotsOf.set(feature, spots);
    return spots;
  };

  return (mine) =>
    features.every((feature) => {
      if (!mine.some((box) => meets(box, feature.bounds) || meets(box, feature.name))) return true;
      const spots = spotsAt(feature);

      return spots.length === 0 || spots.some((spot) => !mine.some((box) => meets(box, spot)));
    });
}

export function sightOf(view: View, s: number): Sight {
  const cm = (box: FloorBox, out: number): FloorBox => ({
    x0: (box.x0 - out - view.ox) / s,
    y0: (box.y0 - out - view.oy) / s,
    x1: (box.x1 + out - view.ox) / s,
    y1: (box.y1 + out - view.oy) / s,
  });
  const canvas = cm({ x0: 0, y0: 0, x1: view.w, y1: view.h }, -SIGHT_GAP);
  const tools = view.tools.map((box) => cm(box, SIGHT_GAP));

  return {
    reach: Math.max(view.w, view.h) / s,
    sees: (mine) =>
      mine.every(
        (box) =>
          box.x0 >= canvas.x0 &&
          box.y0 >= canvas.y0 &&
          box.x1 <= canvas.x1 &&
          box.y1 <= canvas.y1 &&
          !tools.some((tool) => meets(tool, box)),
      ),
  };
}
