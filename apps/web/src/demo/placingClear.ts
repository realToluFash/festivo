import { WALL_GAP, chipLayout, exitChip } from './featureChip.ts';
import { type Box, type Feature, boxOf, corners, nameOf } from './roomFeatures.ts';
import {
  type Clearance,
  type Item,
  type Point,
  type Room,
  detailOf,
  landing,
  onRoomFloor,
  turn,
} from './seating.ts';
import { drawnAt } from './SeatingRoom.tsx';
import type { Ui } from './seatingSeed.ts';

const SPOTS = 6;
const SIGHT_GAP = 4;

function meets(a: Box, b: Box): boolean {
  return a.x1 > b.x0 && b.x1 > a.x0 && a.y1 > b.y0 && b.y1 > a.y0;
}

function around([x, y]: Point, w: number, h: number): Box {
  return { x0: x - w / 2, y0: y - h / 2, x1: x + w / 2, y1: y + h / 2 };
}

/** A feature's name at its centre, in cm, as the plan draws it at a scale. */
function centredName(feature: Feature, s: number, room: Room): Box {
  const [x, y] = [feature.x * s, feature.y * s];
  const walls = { x0: 0, y0: 0, x1: room.w * s, y1: room.l * s };
  const { cx, cy, w, h } =
    feature.kind === 'exit' ? exitChip(x, y, walls) : chipLayout(nameOf(feature), x, y, walls);

  return around([cx / s, cy / s], w / s, h / s);
}

function holds(feature: Feature, box: Box): boolean {
  return [
    [box.x0, box.y0],
    [box.x1, box.y0],
    [box.x1, box.y1],
    [box.x0, box.y1],
  ].every(([x, y]) => {
    const [dx, dy] = turn([x! - feature.x, y! - feature.y], -feature.rot);
    const ex = dx / (feature.w / 2);
    const ey = dy / (feature.l / 2);

    return feature.shape === 'oval'
      ? ex * ex + ey * ey <= 1
      : Math.abs(ex) <= 1 && Math.abs(ey) <= 1;
  });
}

/** The places a name can take when its centre is covered: nearest to it first, all inside the feature and off every other name. */
function otherSpots(
  feature: Feature,
  centre: Box,
  names: readonly Box[],
  s: number,
  room: Room,
): Box[] {
  if (feature.kind === 'exit') return [];
  const gap = WALL_GAP / s;
  const w = centre.x1 - centre.x0;
  const h = centre.y1 - centre.y0;
  const steps = Array.from({ length: 2 * SPOTS + 1 }, (_, i) => (i - SPOTS) / (2 * SPOTS));

  return steps
    .flatMap((i) => steps.map((j): Point => turn([i * feature.w, j * feature.l], feature.rot)))
    .sort((a, b) => Math.hypot(...a) - Math.hypot(...b))
    .map(([dx, dy]) => around([feature.x + dx, feature.y + dy], w, h))
    .filter(
      (box) =>
        holds(feature, box) &&
        box.x0 >= gap &&
        box.y0 >= gap &&
        box.x1 <= room.w - gap &&
        box.y1 <= room.l - gap &&
        !names.some((name) => name !== centre && meets(name, box)),
    );
}

function covers(items: readonly Item[], s: number): Box[] {
  return items.map(drawnAt(s)).flatMap(({ chosen, words }) => [chosen, ...words]);
}

/** Where each feature's name is drawn, in cm: its centre or, from 50% zoom, the nearest spot in it that no item or its tint covers. */
export function featureNames(
  features: readonly Feature[],
  items: readonly Item[],
  s: number,
  room: Room,
): ReadonlyMap<string, Point> {
  const over = detailOf(s) === 'out' ? [] : covers(items, s);
  const names = features.map((feature) => centredName(feature, s, room));
  const free = (box: Box) => !over.some((one) => meets(one, box));

  return new Map(
    features.map((feature, k) => {
      const centre = names[k]!;
      const spot = free(centre)
        ? centre
        : (otherSpots(feature, centre, names, s, room).find(free) ?? centre);

      return [feature.id, [(spot.x0 + spot.x1) / 2, (spot.y0 + spot.y1) / 2]];
    }),
  );
}

interface View {
  ox: number;
  oy: number;
  w: number;
  h: number;
  tools: readonly Box[];
}

/** What a new item keeps clear of: every other item's words, a spot for each feature's name and, given the view, the tools over the floor and the edges of the canvas. */
export function clearanceAt(
  s: number,
  plan: { items: readonly Item[]; features?: readonly Feature[] | undefined },
  room: Room,
  view?: View,
): Clearance {
  const zoomedOut = detailOf(s) === 'out';
  const features = zoomedOut ? [] : (plan.features ?? []);
  const over = covers(plan.items, s);
  const names = features.map((feature) => centredName(feature, s, room));
  const reaches = features.map((feature, k) => reachOf(feature, names[k]!));
  const spotsOf = new Map<number, Box[]>();
  const spotsAt = (k: number): Box[] => {
    const known = spotsOf.get(k);

    if (known != null) return known;
    const centre = names[k]!;
    const spots = [centre, ...otherSpots(features[k]!, centre, names, s, room)].filter(
      (box) => !over.some((one) => meets(one, box)),
    );

    spotsOf.set(k, spots);

    return spots;
  };
  const namesKept = (mine: readonly Box[]) =>
    reaches.every((reach, k) => {
      if (!mine.some((box) => meets(box, reach))) return true;
      const spots = spotsAt(k);

      return spots.length === 0 || spots.some((spot) => !mine.some((box) => meets(box, spot)));
    });

  if (view == null) return { drawnOf: drawnAt(s), zoomedOut, namesKept };
  const cm = (box: Box): Box => ({
    x0: (box.x0 - view.ox) / s,
    y0: (box.y0 - view.oy) / s,
    x1: (box.x1 - view.ox) / s,
    y1: (box.y1 - view.oy) / s,
  });
  const gap = SIGHT_GAP;
  const canvas = cm({ x0: gap, y0: gap, x1: view.w - gap, y1: view.h - gap });
  const tools = view.tools.map((box) =>
    cm({ x0: box.x0 - gap, y0: box.y0 - gap, x1: box.x1 + gap, y1: box.y1 + gap }),
  );

  return {
    drawnOf: drawnAt(s),
    zoomedOut,
    namesKept,
    sight: {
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
    },
  };
}

/** The item being placed, where a click at a point puts it: what the preview shows and the click adds. Null off the floor. */
export function landingIn(ui: Ui, at: Point, s: number, view: View): Item | null {
  const { room, items } = ui.plan;

  if (ui.placing == null || room == null || !onRoomFloor(at, room)) return null;

  return landing(
    ui.placing.kind,
    { items, room },
    at,
    ui.units,
    ui.snap,
    clearanceAt(s, ui.plan, room, view),
  );
}

/** Where the pointer is: on the plan, or in the canvas's own pixels. */
export type Pointed = { cm: Point } | { px: Point };

/** The faded preview of the item being placed, or null with no pointer over the floor. */
export function ghostAt(ui: Ui, pointed: Pointed | null, s: number, view: View): Item | null {
  if (pointed == null) return null;
  const at: Point =
    'cm' in pointed ? pointed.cm : [(pointed.px[0] - view.ox) / s, (pointed.px[1] - view.oy) / s];
  const item = landingIn(ui, at, s, view);

  return item == null ? null : { ...item, id: 'placing' };
}

function reachOf(feature: Feature, name: Box): Box {
  const shape = boxOf(corners(feature));

  return {
    x0: Math.min(shape.x0, name.x0),
    y0: Math.min(shape.y0, name.y0),
    x1: Math.max(shape.x1, name.x1),
    y1: Math.max(shape.y1, name.y1),
  };
}
