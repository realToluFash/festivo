import {
  type NamedFeature,
  type View,
  boxAround,
  featureNames as namesOver,
  featureNamesKept,
  onRoomFloor,
  sightOf,
} from '../routes/app/events/seatingLanding.ts';
import { WALL_GAP, chipLayout, exitChip } from './featureChip.ts';
import { type Box, type Feature, boxOf, corners, nameOf } from './roomFeatures.ts';
import { type Clearance, type Item, type Point, type Room, detailOf, landing } from './seating.ts';
import { drawnAt } from './SeatingRoom.tsx';
import type { Ui } from './seatingSeed.ts';

function named(feature: Feature, s: number, room: Room): NamedFeature {
  const [x, y] = [feature.x * s, feature.y * s];
  const walls = { x0: 0, y0: 0, x1: room.w * s, y1: room.l * s };
  const { cx, cy, w, h } =
    feature.kind === 'exit' ? exitChip(x, y, walls) : chipLayout(nameOf(feature), x, y, walls);

  return {
    id: feature.id,
    at: [feature.x, feature.y],
    size: [feature.w, feature.l],
    rotation: feature.rot,
    oval: feature.shape === 'oval',
    fixed: feature.kind === 'exit',
    name: boxAround([cx / s, cy / s], w / s, h / s),
    bounds: boxOf(corners(feature)),
  };
}

const inCm = (room: Room) => ({ widthCm: room.w, lengthCm: room.l });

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
  return namesOver(
    features.map((feature) => named(feature, s, room)),
    detailOf(s) === 'out' ? [] : covers(items, s),
    inCm(room),
    WALL_GAP / s,
  );
}

/** What a new item keeps clear of: every other item's words, a spot for each feature's name and, given the view, the tools over the floor and the edges of the canvas. */
export function clearanceAt(
  s: number,
  plan: { items: readonly Item[]; features?: readonly Feature[] | undefined },
  room: Room,
  view?: View,
): Clearance {
  const zoomedOut = detailOf(s) === 'out';

  return {
    drawnOf: drawnAt(s),
    zoomedOut,
    namesKept: featureNamesKept(
      zoomedOut ? [] : (plan.features ?? []).map((feature) => named(feature, s, room)),
      covers(plan.items, s),
      inCm(room),
      WALL_GAP / s,
    ),
    sight: view == null ? undefined : sightOf(view, s),
  };
}

/** The item being placed, where a click at a point puts it: what the preview shows and the click adds. Null off the floor. */
export function landingIn(ui: Ui, at: Point, s: number, view: View): Item | null {
  const { room, items } = ui.plan;

  if (ui.placing == null || room == null || !onRoomFloor([at[0], at[1]], inCm(room))) return null;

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
