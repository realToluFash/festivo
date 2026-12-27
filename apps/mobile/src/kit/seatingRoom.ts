import {
  CHAIR_RADIUS_CM,
  type FloorItem,
  chairsOf,
  footprintOf,
  isRoundShape,
  rowSeatsOf,
  shiftWithin,
} from '@soirely/domain';

export interface RoomView {
  s: number;
  ox: number;
  oy: number;
}

export interface Size {
  w: number;
  h: number;
}

export type Pad = readonly [number, number, number, number];
export const PAD_UNDER_TOOLS: Pad = [74, 16, 76, 16];
export const PAD_FRAME: Pad = [16, 16, 16, 16];

/** 100% draws a centimetre as half a point, as the web's and the demo's rooms do (seating-a-spec §2). */
const AT_100 = 0.5;
export const SMALLEST_SCALE = 0.25 * AT_100;
export const LARGEST_SCALE = 4 * AT_100;
export const ZOOM_STEPS = [25, 33, 40, 50, 67, 75, 100, 150, 200, 300, 400] as const;

/** Below 50% the room is drawn without chairs; from 150% each chair is a target of its own. */
export const CHAIRS_FROM_SCALE = 0.25;
const CHAIR_TARGETS_FROM_SCALE = 0.75;
export const SMALL_MAP_FROM = 200;

/** Apple's 44 and Material's 48 both met (pm, 7 Nov; CHAIR_HIT since #1829). */
export const TARGET = 48;
export const HANDLE_DRAWN = 24;

export type Detail = 'out' | 'fit' | 'near';

export function percentOf(s: number): number {
  return Math.round((s / AT_100) * 100);
}

export function detailOf(s: number): Detail {
  if (s < CHAIRS_FROM_SCALE) return 'out';
  return s >= CHAIR_TARGETS_FROM_SCALE ? 'near' : 'fit';
}

function clampScale(s: number): number {
  return Math.min(LARGEST_SCALE, Math.max(SMALLEST_SCALE, s));
}

/** The whole room, never drawn below 25%. One too tall for its margins there keeps its top wall under them while it still ends inside the drawing, and slides up no further than the centre (sc-208108). */
export function fitRoom(
  box: Size,
  room: { widthCm: number; lengthCm: number },
  pad: Pad = PAD_UNDER_TOOLS,
): RoomView {
  const [top, right, bottom, left] = pad;
  const w = Math.max(1, box.w - left - right);
  const h = Math.max(1, box.h - top - bottom);
  const s = clampScale(Math.min(w / room.widthCm, h / room.lengthCm));
  const centred = top + (h - room.lengthCm * s) / 2;

  return {
    s,
    ox: left + (w - room.widthCm * s) / 2,
    oy: Math.max(centred, Math.min(top, box.h - room.lengthCm * s)),
  };
}

export function zoomAbout(view: RoomView, factor: number, cx: number, cy: number): RoomView {
  const s = clampScale(view.s * factor);
  const k = s / view.s;

  return { s, ox: cx - (cx - view.ox) * k, oy: cy - (cy - view.oy) * k };
}

export function zoomStep(view: RoomView, up: boolean, box: Size): RoomView {
  const now = percentOf(view.s);
  const next = up
    ? (ZOOM_STEPS.find((step) => step > now) ?? 400)
    : ([...ZOOM_STEPS].reverse().find((step) => step < now) ?? 25);

  return zoomAbout(view, ((next / 100) * AT_100) / view.s, box.w / 2, box.h / 2);
}

export function toRoom(view: RoomView, x: number, y: number): [number, number] {
  return [(x - view.ox) / view.s, (y - view.oy) / view.s];
}

export function turn([x, y]: [number, number], degrees: number): [number, number] {
  const a = (degrees * Math.PI) / 180;

  return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
}

export function rotationOf(item: FloorItem): number {
  return item.kind === 'seat' ? 0 : item.one.rotation;
}

export function chairPlaces(item: FloorItem): { seat: number; x: number; y: number }[] {
  if (item.kind === 'table') return chairsOf(item.one);
  if (item.kind === 'row') return rowSeatsOf(item.one);
  return [{ seat: 1, x: 0, y: 0 }];
}

export function chairPoints(
  item: FloorItem,
  view: RoomView,
): { seat: number; x: number; y: number }[] {
  return chairPlaces(item).map((place) => {
    const [x, y] = turn([place.x, place.y], rotationOf(item));

    return {
      seat: place.seat,
      x: view.ox + (item.one.xCm + x) * view.s,
      y: view.oy + (item.one.yCm + y) * view.s,
    };
  });
}

export function itemTarget(
  item: FloorItem,
  view: RoomView,
): { left: number; top: number; width: number; height: number } {
  const { half, round } = footprintOf(item);
  const angle = (rotationOf(item) * Math.PI) / 180;
  const [ex, ey] = half;
  const hx = round ? ex : Math.abs(ex * Math.cos(angle)) + Math.abs(ey * Math.sin(angle));
  const hy = round ? ey : Math.abs(ex * Math.sin(angle)) + Math.abs(ey * Math.cos(angle));
  const width = Math.max(TARGET, 2 * hx * view.s);
  const height = Math.max(TARGET, 2 * hy * view.s);
  const cx = view.ox + item.one.xCm * view.s;
  const cy = view.oy + item.one.yCm * view.s;

  return { left: cx - width / 2, top: cy - height / 2, width, height };
}

/** The item under a point of the room, in cm, the nearest when two reach it; `slop` widens each by that much. */
export function itemAt(
  items: readonly FloorItem[],
  [x, y]: [number, number],
  slop: number,
): FloorItem | null {
  let best: { item: FloorItem; d: number } | null = null;

  for (const item of items) {
    const { half, round } = footprintOf(item);
    const [lx, ly] = turn([x - item.one.xCm, y - item.one.yCm], -rotationOf(item));
    const d = round
      ? Math.hypot(lx, ly) - half[0]
      : Math.max(Math.abs(lx) - half[0], Math.abs(ly) - half[1]);

    if (d <= slop && (best == null || d < best.d)) best = { item, d };
  }

  return best?.item ?? null;
}

export function resizable(item: FloorItem): boolean {
  return item.kind === 'table';
}

export type Point = { x: number; y: number };

type TableItem = Extract<FloorItem, { kind: 'table' }>;

export interface Floor {
  room: { widthCm: number; lengthCm: number };
  items: readonly FloorItem[];
}

function bodyHalf(item: TableItem): Point {
  const round = isRoundShape(item.one.shape);
  const across = item.one.widthCm;

  return { x: across / 2, y: (round ? across : item.one.lengthCm) / 2 };
}

/** Past the table's own chairs: a 48 target from 150%, where each chair is one, the drawn handle's half below. */
function ownReach(item: TableItem, s: number): Point {
  const [ex, ey] = footprintOf(item).half;
  const half = bodyHalf(item);
  const pad =
    detailOf(s) === 'near'
      ? TARGET / 2 + Math.max(0, TARGET / 2 - CHAIR_RADIUS_CM * s)
      : HANDLE_DRAWN / 2;

  return { x: (ex - half.x) * s + pad, y: (ey - half.y) * s + pad };
}

function pointsAt(item: TableItem, s: number, r: Point): Point[] {
  const half = bodyHalf(item);
  const w = half.x * s + r.x;
  const l = half.y * s + r.y;
  if (isRoundShape(item.one.shape))
    return [
      { x: -w, y: -l },
      { x: w, y: -l },
      { x: w, y: l },
      { x: -w, y: l },
    ];

  return [
    { x: -w, y: -l },
    { x: 0, y: -l },
    { x: w, y: -l },
    { x: w, y: 0 },
    { x: w, y: l },
    { x: 0, y: l },
    { x: -w, y: l },
    { x: -w, y: 0 },
  ].map((p) => {
    const [x, y] = turn([p.x, p.y], rotationOf(item));

    return { x, y };
  });
}

/** A handle held inside the walls, half a drawn handle in, so a table against a wall keeps that side's handle on the floor. */
function walled(item: TableItem, s: number, room: Floor['room'], p: Point): Point {
  const lo = HANDLE_DRAWN / 2;
  const cx = item.one.xCm * s;
  const cy = item.one.yCm * s;

  return {
    x: Math.min(room.widthCm * s - lo, Math.max(lo, cx + p.x)) - cx,
    y: Math.min(room.lengthCm * s - lo, Math.max(lo, cy + p.y)) - cy,
  };
}

/** How far past a table's edge its handles sit, in px: off its own chairs, inside the walls and off every other item's chairs, as the demo's handleReach. */
function handleReach(item: TableItem, s: number, floor: Floor): Point {
  const own = ownReach(item, s);
  const detail = detailOf(s);
  if (detail === 'out') return own;
  const r = detail === 'near' ? TARGET / 2 : CHAIR_RADIUS_CM * s;
  const box = detail === 'near';
  const chairs = floor.items
    .filter((other) => other.one.id !== item.one.id)
    .flatMap((other) => chairPoints(other, { s, ox: 0, oy: 0 }));
  const cx = item.one.xCm * s;
  const cy = item.one.yCm * s;
  const over = (reach: Point) =>
    pointsAt(item, s, reach).reduce((sum, p0) => {
      const p = walled(item, s, floor.room, p0);

      return chairs.reduce((acc, c) => {
        const dx = Math.max(0, Math.abs(cx + p.x - c.x) - TARGET / 2);
        const dy = Math.max(0, Math.abs(cy + p.y - c.y) - TARGET / 2);

        return acc + Math.max(0, r - (box ? Math.max(dx, dy) : Math.hypot(dx, dy)));
      }, sum);
    }, 0);
  let best = { reach: own, over: Infinity };
  for (let cut = 0; cut <= Math.min(own.x, own.y); cut += 1) {
    const reach = { x: own.x - cut, y: own.y - cut };
    const o = over(reach);
    if (o === 0) return reach;
    if (o < best.over) best = { reach, over: o };
  }

  return best.reach;
}

/** A round table's four corners of its frame, a long table's eight points, each past its chairs and inside the walls, in the room's px. */
export function handlePoints(item: FloorItem, view: RoomView, floor: Floor): Point[] {
  if (item.kind !== 'table') return [];
  const { s } = view;
  const cx = view.ox + item.one.xCm * s;
  const cy = view.oy + item.one.yCm * s;

  return pointsAt(item, s, handleReach(item, s, floor)).map((p0) => {
    const p = walled(item, s, floor.room, p0);

    return { x: cx + p.x, y: cy + p.y };
  });
}

export function handleAt(
  item: FloorItem,
  view: RoomView,
  floor: Floor,
  x: number,
  y: number,
): number | null {
  const at = handlePoints(item, view, floor).findIndex(
    (h) => Math.abs(h.x - x) <= TARGET / 2 && Math.abs(h.y - y) <= TARGET / 2,
  );

  return at < 0 ? null : at;
}

/** The side a handle dragged to n px from the centre asks for, in cm: its reach is taken off first, so a handle picked up does not grow the table. */
function sideFrom(n: number, reach: number, s: number): number {
  return Math.max(40, Math.round((2 * Math.max(0, Math.abs(n) - reach)) / s));
}

/** A table's size as a handle drags it: the side the handle pulls follows the finger, mirrored about the middle, in whole cm. `at` is where the handle sat when the drag began. */
export function resizedBy(
  item: FloorItem,
  handle: number,
  at: Point,
  view: RoomView,
  x: number,
  y: number,
): { widthCm: number; lengthCm: number } | null {
  if (item.kind !== 'table') return null;
  const { s } = view;
  const cx = view.ox + item.one.xCm * s;
  const cy = view.oy + item.one.yCm * s;
  const half = bodyHalf(item);
  const [hx, hy] = turn([at.x - cx, at.y - cy], -rotationOf(item));
  const reach = { x: Math.abs(hx) - half.x * s, y: Math.abs(hy) - half.y * s };
  const [lx, ly] = turn([x - cx, y - cy], -rotationOf(item));

  if (isRoundShape(item.one.shape)) {
    const across = sideFrom(Math.max(Math.abs(lx), Math.abs(ly)), Math.max(reach.x, reach.y), s);

    return { widthCm: across, lengthCm: across };
  }

  return {
    widthCm: handle % 4 === 1 ? item.one.widthCm : sideFrom(lx, reach.x, s),
    lengthCm: handle % 4 === 3 ? item.one.lengthCm : sideFrom(ly, reach.y, s),
  };
}

/** Where a one-finger drag puts an item: snapped, and held at the wall where it still fits (the demo's heldInside). */
export function draggedTo(
  item: FloorItem,
  [dx, dy]: [number, number],
  s: number,
  snap: (cm: number) => number,
  room: { widthCm: number; lengthCm: number },
): [number, number] {
  const { xCm, yCm } = item.one;
  const [x, y] = shiftWithin([footprintOf(item)], room, [
    snap(xCm + dx / s) - xCm,
    snap(yCm + dy / s) - yCm,
  ]);

  return [xCm + x, yCm + y];
}

/** A two-finger twist turns in 15° steps (pm and ux, 7 Nov), kept within 0 to 345. */
export function twisted(from: number, degrees: number): number {
  const stepped = Math.round((from + degrees) / 15) * 15;

  return ((stepped % 360) + 360) % 360;
}

export function centreOn(view: RoomView, [x, y]: [number, number], box: Size): RoomView {
  return { s: view.s, ox: box.w / 2 - x * view.s, oy: box.h / 2 - y * view.s };
}

export const TIP_RIGHT = 26;
export const TIP_DOWN = 30;

export type TipArea = { x: number; y: number; w: number; h: number };

/** Where the drag label may sit: below the bar over the room, above the highest of the controls at its foot (sc-150266). */
export function tipArea(box: Size, barBottom: number, footTops: readonly number[]): TipArea {
  const bottom = Math.min(box.h, ...footTops);

  return { x: 0, y: barBottom, w: box.w, h: Math.max(0, bottom - barBottom) };
}

/** The drag label's top left: right of and below its point, on the other side where that would cut it, against the edge where neither side fits or the point is past it (sc-150266). */
export function tipPlace(at: Point, size: Size, area: TipArea): Point {
  return {
    x: tipSide(at.x, size.w, TIP_RIGHT, area.x, area.x + area.w),
    y: tipSide(at.y, size.h, TIP_DOWN, area.y, area.y + area.h),
  };
}

function tipSide(at: number, size: number, gap: number, start: number, end: number): number {
  if (at + gap + size <= end) return Math.max(start, at + gap);
  const before = at - gap - size;

  return Math.max(start, before >= start ? Math.min(before, end - size) : end - size);
}
