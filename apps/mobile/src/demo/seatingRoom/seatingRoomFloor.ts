import type { RoomFeature, SeatingPlan } from '@soirely/api-client';
import { type FloorBox, type FloorItem, boxOf, floorItems } from '@soirely/domain';

const STEP_CM = 10;
const ITEM_CLEAR_CM = 46;
const FEATURE_CLEAR_CM = 30;
const SEAT_NAME_CM = 160;
const CLEAR_REACH_RINGS = 21;

export type Spot = readonly [number, number];
export type Room = Pick<SeatingPlan, 'widthCm' | 'lengthCm'>;

export type Device = 'phone' | 'tablet';

export function middleOf({ widthCm, lengthCm }: Room): Spot {
  return [Math.floor(widthCm / 2), Math.floor(lengthCm / 2)];
}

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

type Fit = 'clear' | 'tight' | null;

/** Whether an item can stand at a spot: clear of everything, only overlapping nothing, or not at all. */
function fitOf(plan: SeatingPlan, item: FloorItem): (spot: Spot) => Fit {
  const body = boxOf(placedAt(item, [0, 0]));
  const placing = withNameRoom(item, body);
  const others = floorItems(plan).filter((other) => other.one.id !== item.one.id);
  const bodies = others.map(boxOf);
  const placings = others.map((other, index) => withNameRoom(other, bodies[index]!));
  const features = plan.features.map(featureBox);

  return ([x, y]) => {
    const box = shifted(body, x, y);
    if (!inRoom(box, plan)) return null;
    const wanted = shifted(placing, x, y);
    if (
      !placings.some((other) => near(wanted, other, ITEM_CLEAR_CM)) &&
      !features.some((other) => near(wanted, other, FEATURE_CLEAR_CM))
    )
      return 'clear';

    return [...bodies, ...features].some((other) => near(box, other, 0)) ? null : 'tight';
  };
}

/** The API's FloorGeometry::nearestFree: the nearest spot clear of everything, or one that only overlaps nothing when no clear one is close behind it; null when the room has neither. */
export function nearestFree(plan: SeatingPlan, item: FloorItem, from: Spot): Spot | null {
  const start = from.map((cm) => Math.round(cm / STEP_CM) * STEP_CM) as [number, number];
  const fits = fitOf(plan, item);
  const last = Math.max(plan.widthCm, plan.lengthCm) / STEP_CM;
  let free: { spot: Spot; ring: number } | null = null;

  for (let ring = 0; ring <= last; ring += 1) {
    if (free != null && ring - free.ring > CLEAR_REACH_RINGS) return free.spot;
    for (const [i, j] of ringOf(ring)) {
      const spot: Spot = [start[0] + i * STEP_CM, start[1] + j * STEP_CM];
      const fit = fits(spot);
      if (fit === 'clear') return spot;
      if (fit === 'tight') free ??= { spot, ring };
    }
  }

  return free?.spot ?? null;
}

interface Line {
  yCm: number;
  reach: number;
  foot: number;
}

/** The rows that have a table in them, split as the List's own reading order splits them. */
function tableLines(plan: SeatingPlan): Line[] {
  let left = floorItems(plan).sort((a, b) => a.one.yCm - b.one.yCm || a.one.xCm - b.one.xCm);
  const lines: Line[] = [];

  while (left.length > 0) {
    const { yCm } = left[0]!.one;
    const { y0, y1 } = boxOf(left[0]!);
    const reach = (y1 - y0) / 2;
    const inLine = (item: FloorItem) => Math.abs(item.one.yCm - yCm) <= reach;
    const here = left.filter(inLine);
    if (here.some(({ kind }) => kind === 'table'))
      lines.push({ yCm, reach, foot: Math.max(...here.map((item) => boxOf(item).y1)) });
    left = left.filter((item) => !inLine(item));
  }

  return lines;
}

function stepsTo(end: number): number[] {
  return Array.from({ length: Math.floor(end / STEP_CM) + 1 }, (_, index) => index * STEP_CM);
}

/** A phone cannot move a table, so its rooms fill row by row and the List reads in the order tables were added: beside, even tightly, before a new row below, and above the rows only when nothing is left below. */
export function nextInRows(plan: SeatingPlan, item: FloorItem): Spot | null {
  const fits = fitOf(plan, item);
  const across = stepsTo(plan.widthCm);
  const box = boxOf(placedAt(item, [0, 0]));
  const lines = tableLines(plan);
  const firstIn = (rows: readonly number[], wanted: Fit): Spot | null => {
    for (const y of rows) for (const x of across) if (fits([x, y]) === wanted) return [x, y];

    return null;
  };

  for (const { yCm, reach } of lines) {
    const y = Math.min(Math.max(yCm, Math.ceil(-box.y0)), Math.floor(plan.lengthCm - box.y1));
    const beside =
      Math.abs(y - yCm) > reach ? null : (firstIn([y], 'clear') ?? firstIn([y], 'tight'));
    if (beside != null) return beside;
  }
  const foot = Math.max(0, ...lines.map((line) => line.foot));
  const down = stepsTo(plan.lengthCm);
  const below = down.filter((y) => y + box.y0 >= foot - 0.5);

  return (
    firstIn(below, 'clear') ??
    firstIn(below, 'tight') ??
    firstIn(down, 'clear') ??
    firstIn(down, 'tight')
  );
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
