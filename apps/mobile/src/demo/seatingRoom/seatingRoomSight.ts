import type { SeatingPlan } from '@soirely/api-client';
import {
  CHAIR_RADIUS_CM,
  type FloorItem,
  chairsOf,
  floorBox,
  footprintOf,
  rowSeatsOf,
} from '@soirely/domain';

import { gripAt, gripOf } from '../../kit/seatingGrips.ts';
import {
  type Detail,
  LARGEST_SCALE,
  type Pad,
  type Point,
  type RoomView,
  SMALLEST_SCALE,
  type Size,
  TARGET,
  ZOOM_STEPS,
  detailOf,
  fitRoom,
  percentOf,
  toRoom,
  turn,
  zoomAbout,
} from '../../kit/seatingRoom.ts';
import type { Room, Spot } from './seatingRoomFloor.ts';
import { placeAt } from './seatingRoomRules.ts';

/** What of the room is looked at, in the room's own measures: a turn, the guests opening or the keyboard draw it anew, and never lose it. */
export type Sight =
  | { kind: 'fit' }
  | { kind: 'places'; ids: readonly string[] }
  | { kind: 'at'; s: number; at: Spot };

export const WHOLE: Sight = { kind: 'fit' };

export interface Area {
  box: Size;
  /** Where the whole room is fitted: clear of the bars, and of the guests while they are open. */
  pad: Pad;
  rests: 'top' | 'middle';
  middle: Point;
  across: number;
}

export const PANEL = 300;
export const TRAY = 380;
const PANEL_EDGE = 12;
const SIDES = 9;
const UPRIGHT_SIDES = 45;
const NEAR = 1;
const CLEAR = 24;
const STEP = 5;

export function areaOf(box: Size, upright: boolean, guests: boolean, tray = TRAY): Area {
  if (upright && guests) {
    const above = box.h - tray;

    return {
      box,
      pad: [148, UPRIGHT_SIDES, tray + 76, UPRIGHT_SIDES],
      rests: 'top',
      middle: { x: box.w / 2, y: (above + 126) / 2 },
      across: box.w,
    };
  }
  if (guests) {
    const taken = PANEL + PANEL_EDGE;

    return {
      box,
      pad: [150, taken + PANEL_EDGE + SIDES, 52, SIDES],
      rests: 'top',
      middle: { x: (box.w - taken) / 2, y: box.h / 2 + 30 },
      across: box.w - taken,
    };
  }

  return {
    box,
    pad: upright ? [84, UPRIGHT_SIDES, 100, UPRIGHT_SIDES] : [90, SIDES, 52, SIDES],
    rests: 'middle',
    middle: { x: box.w / 2, y: box.h / 2 },
    across: box.w,
  };
}

function whole(room: Room, { box, pad, rests }: Area): RoomView {
  const view = fitRoom(box, room, pad);

  return { ...view, oy: rests === 'top' ? pad[0] : Math.max(view.oy, pad[0]) };
}

function centred(s: number, [x, y]: Spot, { middle }: Area): RoomView {
  return { s, ox: middle.x - x * s, oy: middle.y - y * s };
}

/** One place close enough to press its chairs, or the closest that holds them all. */
function onPlaces(items: readonly FloorItem[], area: Area): RoomView {
  const boxes = items.map((item) => floorBox(footprintOf(item)));
  const [left, right] = [
    Math.min(...boxes.map(({ x0 }) => x0)),
    Math.max(...boxes.map(({ x1 }) => x1)),
  ];
  const [top, bottom] = [
    Math.min(...boxes.map(({ y0 }) => y0)),
    Math.max(...boxes.map(({ y1 }) => y1)),
  ];
  const holds = Math.min(
    (area.across - 2 * CLEAR) / (right - left),
    (area.box.h - area.pad[0] - area.pad[2]) / (bottom - top),
  );
  const percent = Math.floor(percentOf(holds) / STEP) * STEP;
  const s = Math.min(NEAR, Math.max(SMALLEST_SCALE, percent / 200));

  return centred(s, [(left + right) / 2, (top + bottom) / 2], area);
}

export function viewFor(sight: Sight, plan: SeatingPlan, area: Area): RoomView {
  if (sight.kind === 'at') return centred(sight.s, sight.at, area);
  const items =
    sight.kind === 'fit'
      ? []
      : sight.ids.flatMap((id) => {
          const item = placeAt(plan, id);

          return item == null ? [] : [item];
        });
  const [only] = items;
  if (only == null) return whole(plan, area);

  return items.length === 1
    ? centred(NEAR, [only.one.xCm, only.one.yCm], area)
    : onPlaces(items, area);
}

/** What a view the fingers left has in its middle, for the next one to keep there. */
export function sightOf(view: RoomView, { middle }: Area): Sight {
  return { kind: 'at', s: view.s, at: toRoom(view, middle.x, middle.y) };
}

export function stepped(view: RoomView, up: boolean, area: Area): Sight {
  const now = percentOf(view.s);
  const next = up
    ? (ZOOM_STEPS.find((step) => step > now) ?? percentOf(LARGEST_SCALE))
    : ([...ZOOM_STEPS].reverse().find((step) => step < now) ?? percentOf(SMALLEST_SCALE));
  const { x, y } = area.middle;

  return sightOf(zoomAbout(view, next / percentOf(view.s), x, y), area);
}

export interface ChairSpot {
  seat: number;
  x: number;
  y: number;
}

const LEAST = 6.5;
export const INITIALS_FROM = 0.65;
export const HOLDS_INITIALS = 16;
const OFF_TABLE = 4;
const OFF_TABLE_MOST = 10;
const OFF_TABLE_CM = 16;
/** A chair at least this wide of its neighbour is worth drawing. */
const DRAWN_FROM = 0.2;

export function chairsDrawn(s: number): boolean {
  return s >= DRAWN_FROM;
}

function offEdge(s: number, r: number, own: number): number {
  return Math.max(own * s, r + Math.max(OFF_TABLE, Math.min(OFF_TABLE_MOST, OFF_TABLE_CM * s)));
}

function radiusAt(s: number, pitch: number): number {
  const least = s >= INITIALS_FROM ? HOLDS_INITIALS : LEAST;

  return Math.max(Math.min(least, pitch / 2 - 0.5), CHAIR_RADIUS_CM * s);
}

const CHAIR_FROM_EDGE = 28;
const PLACE_FROM_EDGE = 24;

/** An item's chairs in px about its middle, turned as it is: where the domain has them, and wide and clear enough of the table to be told apart from far off. */
export function chairSpots(item: FloorItem, s: number): { r: number; spots: ChairSpot[] } {
  if (item.kind === 'seat') return { r: radiusAt(s, Infinity), spots: [{ seat: 1, x: 0, y: 0 }] };
  const turned = (spots: readonly ChairSpot[]) =>
    spots.map(({ seat, x, y }) => {
      const [tx, ty] = turn([x, y], item.one.rotation);

      return { seat, x: tx, y: ty };
    });
  if (item.kind === 'row')
    return {
      r: radiusAt(s, item.one.spacingCm * s),
      spots: turned(rowSeatsOf(item.one).map(({ seat, x, y }) => ({ seat, x: x * s, y: y * s }))),
    };

  const { shape, seats, widthCm, lengthCm } = item.one;
  const chairs = chairsOf(item.one);
  const own = shape === 'cocktail' ? PLACE_FROM_EDGE : CHAIR_FROM_EDGE;
  if (shape === 'round' || shape === 'cocktail') {
    const edge = (widthCm / 2) * s;
    const r = radiusAt(s, (2 * Math.PI * (edge + LEAST + OFF_TABLE)) / Math.max(1, seats));
    const ring = edge + offEdge(s, r, own);

    return {
      r,
      spots: turned(
        chairs.map(({ seat, x, y }) => {
          const far = Math.hypot(x, y);

          return { seat, x: (x / far) * ring, y: (y / far) * ring };
        }),
      ),
    };
  }
  const along = (side: string) => chairs.filter((chair) => chair.side === side).length;
  const pitch = Math.min(
    ...(['top', 'bottom'] as const).map((side) => (widthCm * s) / Math.max(1, along(side))),
    ...(['left', 'right'] as const).map((side) => (lengthCm * s) / Math.max(1, along(side))),
  );
  const r = radiusAt(s, pitch);
  const off = offEdge(s, r, own);
  const [halfW, halfL] = [(widthCm / 2) * s, (lengthCm / 2) * s];

  return {
    r,
    spots: turned(
      chairs.map(({ seat, side, x, y }) => {
        if (side === 'top') return { seat, x: x * s, y: -halfL - off };
        if (side === 'bottom') return { seat, x: x * s, y: halfL + off };

        return { seat, x: side === 'left' ? -halfW - off : halfW + off, y: y * s };
      }),
    ),
  };
}

export function middleAt(item: FloorItem, view: RoomView): Point {
  return { x: view.ox + item.one.xCm * view.s, y: view.oy + item.one.yCm * view.s };
}

/** From 150% each chair takes a press of its own. */
export function chairsPress(s: number): boolean {
  return detailOf(s) === ('near' satisfies Detail);
}

export type Hit =
  | { kind: 'chair'; placeId: string; seat: number }
  | { kind: 'place'; placeId: string }
  | { kind: 'floor' };

/** What a guest let go over the room would land on. */
export function hitAt(
  plan: SeatingPlan,
  items: readonly FloorItem[],
  view: RoomView,
  at: Point,
): Hit {
  if (chairsPress(view.s)) {
    let best: { hit: Hit; far: number } | null = null;
    for (const item of items) {
      const middle = middleAt(item, view);
      for (const { seat, x, y } of chairSpots(item, view.s).spots) {
        const far = Math.hypot(at.x - middle.x - x, at.y - middle.y - y);
        if (far <= TARGET / 2 && far < (best?.far ?? Infinity))
          best = { hit: { kind: 'chair', placeId: item.one.id, seat }, far };
      }
    }
    if (best != null) return best.hit;
  }
  const grips = items.map((item) => gripOf(item, plan));
  const index = gripAt(grips, toRoom(view, at.x, at.y), TARGET / 2 / view.s);
  const item = items[index];

  return item == null ? { kind: 'floor' } : { kind: 'place', placeId: item.one.id };
}
