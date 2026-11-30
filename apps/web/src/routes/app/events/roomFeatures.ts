import {
  type FeatureShape,
  type MeasurementSystem,
  type RoomFeature,
  type RoomFeatureKind,
  type RoomNeed,
  type SeatingNotes,
  type SeatingPlan,
  SEATING_LIMITS,
} from '@soirely/api-client';
import {
  CHAIR_RADIUS_CM,
  isRoundShape,
  numberFormat,
  rowSeatsOf,
  visibleLength,
} from '@soirely/domain';
import { type TFunction } from 'i18next';
import { turned } from './seatingDraw.ts';
import { type FloorItem, floorItems, itemName } from './seatingItems.ts';

type Point = [number, number];

/** Within this, edge to edge, a seat is near an exit (Decided, 19 Oct). */
export const NEAR_EXIT_CM = 500;

export const FEATURE_KIND_WORDS: Readonly<Record<RoomFeatureKind, string>> = {
  stage: 'seating.featureStage',
  dance_floor: 'seating.featureDanceFloor',
  bar: 'seating.featureBar',
  exit: 'seating.featureExit',
  pillar: 'seating.featurePillar',
  area: 'seating.featureArea',
};

export const FEATURE_START: Readonly<
  Record<RoomFeatureKind, { shape: FeatureShape; widthCm: number; lengthCm: number }>
> = {
  stage: { shape: 'rectangle', widthCm: 600, lengthCm: 300 },
  dance_floor: { shape: 'rectangle', widthCm: 500, lengthCm: 500 },
  bar: { shape: 'rectangle', widthCm: 300, lengthCm: 80 },
  exit: { shape: 'rectangle', widthCm: 160, lengthCm: 30 },
  pillar: { shape: 'oval', widthCm: 50, lengthCm: 50 },
  area: { shape: 'rectangle', widthCm: 150, lengthCm: 150 },
};

export function featureName(t: TFunction, feature: RoomFeature): string {
  const typed = feature.name?.trim() ?? '';

  return typed === '' ? t(FEATURE_KIND_WORDS[feature.kind]) : typed;
}

export function featureNameError(
  t: TFunction,
  kind: RoomFeatureKind,
  name: string,
): string | undefined {
  const typed = name.trim();

  if (kind === 'area' && typed === '') return t('seating.featureAreaNameRequired');
  if (visibleLength(typed) > SEATING_LIMITS.featureNameMaximum)
    return t('seating.featureNameTooLong', { most: SEATING_LIMITS.featureNameMaximum });
  return undefined;
}

export function outlineOf(feature: RoomFeature, at: Point = [feature.xCm, feature.yCm]): Point[] {
  const ex = feature.widthCm / 2;
  const ey = feature.lengthCm / 2;
  const local: Point[] =
    feature.shape === 'oval'
      ? Array.from({ length: 36 }, (_, i) => {
          const a = (i * 2 * Math.PI) / 36;

          return [ex * Math.cos(a), ey * Math.sin(a)] as Point;
        })
      : [
          [-ex, -ey],
          [ex, -ey],
          [ex, ey],
          [-ex, ey],
        ];

  return local.map((corner) => {
    const [x, y] = turned(corner, feature.rotation);

    return [at[0] + x, at[1] + y];
  });
}

/** Half its width and length on the floor once turned: an oval's exactly, so a turn near a wall is judged as the API judges it. */
export function featureHalf(feature: RoomFeature): Point {
  const a = feature.widthCm / 2;
  const b = feature.lengthCm / 2;
  const angle = (feature.rotation * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);

  if (feature.shape === 'oval') return [Math.hypot(a * cos, b * sin), Math.hypot(a * sin, b * cos)];
  return [Math.abs(a * cos) + Math.abs(b * sin), Math.abs(a * sin) + Math.abs(b * cos)];
}

export function featureInside(
  feature: RoomFeature,
  room: { widthCm: number; lengthCm: number },
): boolean {
  const [hx, hy] = featureHalf(feature);

  return (
    feature.xCm - hx >= -0.5 &&
    feature.yCm - hy >= -0.5 &&
    feature.xCm + hx <= room.widthCm + 0.5 &&
    feature.yCm + hy <= room.lengthCm + 0.5
  );
}

export function featureMovedTo(
  feature: RoomFeature,
  room: { widthCm: number; lengthCm: number },
  [x, y]: Point,
): Point {
  const [hx, hy] = featureHalf(feature);

  return [
    Math.round(Math.min(Math.max(x, Math.ceil(hx)), Math.max(Math.ceil(hx), room.widthCm - hx))),
    Math.round(Math.min(Math.max(y, Math.ceil(hy)), Math.max(Math.ceil(hy), room.lengthCm - hy))),
  ];
}

export function featureTurned(
  feature: RoomFeature,
  room: { widthCm: number; lengthCm: number },
  back: boolean,
): number | null {
  const step = SEATING_LIMITS.rotationStep;
  const rotation = (feature.rotation + (back ? 360 - step : step)) % 360;

  return featureInside({ ...feature, rotation }, room) ? rotation : null;
}

/** The corner handle resizes about the centre, from 30 cm to the room's own sides; a size that would leave the room keeps the last one. */
export function featureResized(
  feature: RoomFeature,
  room: { widthCm: number; lengthCm: number },
  to: Point,
): { widthCm: number; lengthCm: number } {
  const [lx, ly] = turned([to[0] - feature.xCm, to[1] - feature.yCm], -feature.rotation);
  const least = SEATING_LIMITS.featureSizeMinimumCm;
  const widthCm = Math.round(Math.min(Math.max(2 * Math.abs(lx), least), room.widthCm));
  const lengthCm = Math.round(Math.min(Math.max(2 * Math.abs(ly), least), room.lengthCm));

  return featureInside({ ...feature, widthCm, lengthCm }, room)
    ? { widthCm, lengthCm }
    : { widthCm: feature.widthCm, lengthCm: feature.lengthCm };
}

function circle([x, y]: Point, r: number): Point[] {
  return Array.from({ length: 32 }, (_, i) => {
    const a = (i * 2 * Math.PI) / 32;

    return [x + r * Math.cos(a), y + r * Math.sin(a)];
  });
}

/** What a guest is measured from: the table's top for a table, the guest's own seat in a row or a single seat (Decided, 19 Oct). */
export function seatEdge(item: FloorItem, seat: number): Point[] {
  const { xCm, yCm } = item.one;

  if (item.kind === 'table') {
    const table = item.one;

    if (isRoundShape(table.shape)) return circle([xCm, yCm], table.widthCm / 2);
    const ex = table.widthCm / 2;
    const ey = table.lengthCm / 2;

    return (
      [
        [-ex, -ey],
        [ex, -ey],
        [ex, ey],
        [-ex, ey],
      ] as Point[]
    ).map((corner) => {
      const [x, y] = turned(corner, table.rotation);

      return [xCm + x, yCm + y];
    });
  }
  if (item.kind === 'row') {
    const placed = rowSeatsOf(item.one).find((one) => one.seat === seat);
    const [x, y] = turned([placed?.x ?? 0, placed?.y ?? 0], item.one.rotation);

    return circle([xCm + x, yCm + y], CHAIR_RADIUS_CM);
  }
  return circle([xCm, yCm], CHAIR_RADIUS_CM);
}

function toSegment(p: Point, a: Point, b: Point): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const along =
    dx === 0 && dy === 0
      ? 0
      : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)));

  return Math.hypot(p[0] - (a[0] + along * dx), p[1] - (a[1] + along * dy));
}

function holds(polygon: readonly Point[], [px, py]: Point): boolean {
  let inside = false;

  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const [xi, yi] = polygon[i]!;
    const [xj, yj] = polygon[j]!;

    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Edge to edge, 0 when they touch or overlap. */
export function gapBetween(a: readonly Point[], b: readonly Point[]): number {
  if (a.some((p) => holds(b, p)) || b.some((p) => holds(a, p))) return 0;
  let least = Infinity;

  for (const [one, two] of [
    [a, b],
    [b, a],
  ] as const)
    for (const p of one)
      for (let i = 0; i < two.length; i += 1)
        least = Math.min(least, toSegment(p, two[i]!, two[(i + 1) % two.length]!));
  return least;
}

/** Null when no exit is drawn. */
export function nearestExitCm(plan: SeatingPlan, item: FloorItem, seat: number): number | null {
  const exits = plan.features.filter((one) => one.kind === 'exit');

  if (exits.length === 0) return null;
  const edge = seatEdge(item, seat);

  return Math.min(...exits.map((exit) => gapBetween(edge, outlineOf(exit))));
}

function distanceWords(
  cm: number,
  system: MeasurementSystem,
  locale: string,
  round: (value: number) => number,
): string {
  if (system === 'us')
    return numberFormat(locale, { style: 'unit', unit: 'foot' }).format(round(cm / 30.48));
  const m = cm / 100;

  return numberFormat(locale, {
    style: 'unit',
    unit: 'meter',
    maximumFractionDigits: 1,
  }).format(m < 10 ? round(m * 10) / 10 : round(m));
}

/** Rounded up, so a broken note never reads "5 m": to 0.1 m under 10 m, a whole metre from 10 m, whole feet in US units. */
export function exitDistanceWords(cm: number, system: MeasurementSystem, locale: string): string {
  return distanceWords(cm, system, locale, (value) => Math.ceil(value - 1e-9));
}

/** Rounded down, so a limit never promises more room than the check allows: 500 cm reads 16 ft, not 17. */
export function exitLimitWords(cm: number, system: MeasurementSystem, locale: string): string {
  return distanceWords(cm, system, locale, (value) => Math.floor(value + 1e-9));
}

export type NeedState = 'kept' | 'broken' | 'waiting';

export interface NeedCheck {
  guestId: string;
  need: RoomNeed;
  state: NeedState;
  place: FloorItem | null;
  line: string;
}

/** Checked, never enforced (Decided, 19 Oct): each of a guest's room needs against where they sit. */
export function checkNeed(
  t: TFunction,
  plan: SeatingPlan,
  guestId: string,
  need: RoomNeed,
  system: MeasurementSystem,
  locale: string,
): NeedCheck {
  const seat = plan.guests.find((guest) => guest.id === guestId)?.seat ?? null;
  const place =
    seat == null
      ? null
      : (floorItems(plan).find((item) => item.kind === seat.kind && item.one.id === seat.id) ??
        null);

  if (seat == null || place == null) return { guestId, need, state: 'waiting', place, line: '' };
  const table = itemName(t, place);

  if (need === 'wheelchair_space') {
    const space = place.kind === 'table' && place.one.wheelchairSpaces.includes(seat.seat);

    return space
      ? { guestId, need, state: 'kept', place, line: '' }
      : { guestId, need, state: 'broken', place, line: t('seating.needWheelchair', { table }) };
  }
  const near = nearestExitCm(plan, place, seat.seat);

  if (near != null && near <= NEAR_EXIT_CM)
    return { guestId, need, state: 'kept', place, line: '' };
  return {
    guestId,
    need,
    state: 'broken',
    place,
    line:
      near == null
        ? t('seating.needExitNone')
        : t('seating.needExit', { distance: exitDistanceWords(near, system, locale), table }),
  };
}

export function needsOf(book: SeatingNotes, guestId: string): RoomNeed[] {
  return book.guests.find((guest) => guest.id === guestId)?.access ?? [];
}

export function checkNeeds(
  t: TFunction,
  plan: SeatingPlan,
  book: SeatingNotes,
  system: MeasurementSystem,
  locale: string,
): NeedCheck[] {
  return book.guests.flatMap((guest) =>
    guest.access.map((need) => checkNeed(t, plan, guest.id, need, system, locale)),
  );
}

export function needWords(t: TFunction, need: RoomNeed): string {
  return t(need === 'near_exit' ? 'seating.needNearExit' : 'seating.needWheelchairSpace');
}

export function aboutIt(t: TFunction, feature: RoomFeature, key: 'Ask' | 'Go' | 'Outside'): string {
  const name = featureName(t, feature);

  if (feature.kind === 'area')
    return t(
      {
        Ask: 'seating.featureDeleteAskArea',
        Go: 'seating.featureDeleteGoArea',
        Outside: 'seating.featureOutsideArea',
      }[key] as 'seating.featureDeleteAskArea',
      { name },
    );
  return t(
    {
      Ask: 'seating.featureDeleteAsk',
      Go: 'seating.featureDeleteGo',
      Outside: 'seating.featureOutside',
    }[key] as 'seating.featureDeleteAsk',
    { name, context: feature.kind },
  );
}

export function featureOutsideWords(t: TFunction, feature: RoomFeature): string {
  return aboutIt(t, feature, 'Outside');
}

export function notASeatWords(t: TFunction, feature: RoomFeature): string {
  return t('seating.featureNotASeat', { name: featureName(t, feature) });
}
