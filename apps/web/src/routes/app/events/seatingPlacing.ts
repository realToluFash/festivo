import {
  type MeasurementSystem,
  type RoomFeature,
  type SeatingPlan,
  TABLE_DEFAULTS,
} from '@soirely/api-client';
import { type FloorBox, holdingName, rowTabAt, snapToGrid } from '@soirely/domain';
import { type TFunction } from 'i18next';

import { WALL_GAP, chipLayout, exitChip } from './featureChip.ts';
import { featureHalf, featureName } from './roomFeatures.ts';
import { CHAIRS_FROM_SCALE } from './seatingDraw.ts';
import { type FloorItem, type Placing, footprintOf, itemName } from './seatingItems.ts';
import {
  type Drawn,
  type NamedFeature,
  type Point,
  type Standing,
  type View,
  boxAround,
  drawnFrom,
  featureNames,
  featureNamesKept,
  freeSpots,
  onRoomFloor,
  sightOf,
} from './seatingLanding.ts';
import { nameBox } from './seatingPills.ts';

type Room = Pick<SeatingPlan, 'widthCm' | 'lengthCm'>;

export const PLACING_ID = 'placing';
/** What the API's SeatingRow starts with. */
const NEW_ROW = { seats: 10, spacingCm: 50 };

/** 1 is A, 26 is Z, 27 is AA, as the API's rowLabelAt. */
function rowLabelAt(n: number): string {
  let label = '';

  for (let left = n; left > 0; left = Math.floor((left - 1) / 26))
    label = String.fromCharCode(65 + ((left - 1) % 26)) + label;
  return label;
}

function nextFree(taken: readonly { id: string; name: string }[], nameAt: (n: number) => string) {
  let n = 1;

  while (holdingName(taken, nameAt(n), null) != null) n += 1;
  return nameAt(n);
}

/** The item the API adds for a kind: its default size and seats, and the next free name. */
export function newItemOf(t: TFunction, placing: Placing, items: readonly FloorItem[]): FloorItem {
  const taken = items
    .filter((item) => item.kind === placing.kind)
    .map(({ one }) => ({ id: one.id, name: 'label' in one ? one.label : one.name }));
  const base = {
    id: PLACING_ID,
    sectionId: null,
    xCm: 0,
    yCm: 0,
    version: 1,
    changedBy: null,
    seated: [],
  };

  if (placing.kind === 'seat')
    return {
      kind: 'seat',
      one: {
        ...base,
        name: nextFree(taken, (n) => t('seating.seatN', { n })),
        unusable: false,
      },
    };
  const laid = { ...base, rotation: 0, unusableSeats: [] };

  if (placing.kind === 'row')
    return { kind: 'row', one: { ...laid, ...NEW_ROW, label: nextFree(taken, rowLabelAt) } };
  return {
    kind: 'table',
    one: {
      ...laid,
      ...TABLE_DEFAULTS[placing.shape],
      name: nextFree(taken, (n) => t('seating.tableNumbered', { n })),
      shape: placing.shape,
      endSeats: 0,
      wheelchairSpaces: [],
    },
  };
}

function movedTo(item: FloorItem, [xCm, yCm]: Point): FloorItem {
  if (item.kind === 'table') return { kind: 'table', one: { ...item.one, xCm, yCm } };
  if (item.kind === 'row') return { kind: 'row', one: { ...item.one, xCm, yCm } };
  return { kind: 'seat', one: { ...item.one, xCm, yCm } };
}

function standing(item: FloorItem): Standing {
  return { at: footprintOf(item), single: item.kind === 'seat' };
}

export function drawnAt(t: TFunction, s: number): (item: FloorItem) => Drawn {
  return (item) =>
    drawnFrom(
      footprintOf(item),
      nameBox(item, itemName(t, item), s, 0, 0, true),
      item.kind === 'row' ? rowTabAt(item.one) : null,
      s,
    );
}

function namedFeature(t: TFunction, feature: RoomFeature, s: number, room: Room): NamedFeature {
  const at: Point = [feature.xCm, feature.yCm];
  const [halfX, halfY] = featureHalf(feature);
  const walls = { x0: 0, y0: 0, x1: room.widthCm * s, y1: room.lengthCm * s };
  const name = featureName(t, feature);
  const { cx, cy, w, h } =
    feature.kind === 'exit'
      ? exitChip(t('seating.featureExit'), at[0] * s, at[1] * s, walls)
      : chipLayout(name, at[0] * s, at[1] * s, walls);

  return {
    id: feature.id,
    at,
    size: [feature.widthCm, feature.lengthCm],
    rotation: feature.rotation,
    oval: feature.shape === 'oval',
    fixed: feature.kind === 'exit',
    name: boxAround([cx / s, cy / s], w / s, h / s),
    bounds: boxAround(at, 2 * halfX, 2 * halfY),
  };
}

/** What the items cover of the features under them, tint and words included: nothing below 50%, where a feature's name stays at its centre. */
export function coversAt(t: TFunction, items: readonly FloorItem[], s: number): FloorBox[] {
  if (s < CHAIRS_FROM_SCALE) return [];
  return items.map(drawnAt(t, s)).flatMap(({ chosen, words }) => [chosen, ...words]);
}

export function featureNamesAt(
  t: TFunction,
  features: readonly RoomFeature[],
  over: readonly FloorBox[],
  s: number,
  room: Room,
): ReadonlyMap<string, Point> {
  return featureNames(
    features.map((feature) => namedFeature(t, feature, s, room)),
    over,
    room,
    WALL_GAP / s,
  );
}

/** The item being placed, where a click at a point puts it: what the preview shows and the click adds. Null off the floor. */
export function landingOn({
  t,
  placing,
  items,
  plan,
  system,
  snap,
  s,
  view,
}: {
  t: TFunction;
  placing: Placing;
  items: readonly FloorItem[];
  plan: Pick<SeatingPlan, 'widthCm' | 'lengthCm' | 'features'>;
  system: MeasurementSystem;
  snap: boolean;
  s: number;
  view: View;
}): (at: Point) => FloorItem | null {
  const draft = newItemOf(t, placing, items);
  const drawnOf = drawnAt(t, s);
  const drawn = items.map(drawnOf);
  const settle = (cm: number) => snapToGrid(cm, system, snap);
  const zoomedOut = s < CHAIRS_FROM_SCALE;
  const spotNear = freeSpots(standing(draft), items.map(standing), plan, settle, {
    own: drawnOf(draft),
    theirs: drawn.flatMap(({ body, words }) => [body, ...words]),
    zoomedOut,
    namesKept: zoomedOut
      ? undefined
      : featureNamesKept(
          plan.features.map((feature) => namedFeature(t, feature, s, plan)),
          drawn.flatMap(({ chosen, words }) => [chosen, ...words]),
          plan,
          WALL_GAP / s,
        ),
    sight: sightOf(view, s),
  });

  return (at) => {
    if (!onRoomFloor(at, plan)) return null;
    const [x, y] = spotNear([settle(at[0]), settle(at[1])]);

    return movedTo(draft, [Math.round(x), Math.round(y)]);
  };
}
