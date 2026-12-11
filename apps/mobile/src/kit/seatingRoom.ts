import {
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
export const PAD_UNDER_TOOLS: Pad = [72, 16, 76, 16];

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

export function fitRoom(
  box: Size,
  room: { widthCm: number; lengthCm: number },
  pad: Pad = PAD_UNDER_TOOLS,
): RoomView {
  const [top, right, bottom, left] = pad;
  const w = Math.max(1, box.w - left - right);
  const h = Math.max(1, box.h - top - bottom);
  const s = clampScale(Math.min(w / room.widthCm, h / room.lengthCm));

  return {
    s,
    ox: left + (w - room.widthCm * s) / 2,
    oy: top + (h - room.lengthCm * s) / 2,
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

export function handleSteps(item: FloorItem): [number, number][] {
  if (item.kind === 'table' && isRoundShape(item.one.shape))
    return [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ];

  return [
    [-1, -1],
    [0, -1],
    [1, -1],
    [1, 0],
    [1, 1],
    [0, 1],
    [-1, 1],
    [-1, 0],
  ];
}

export function handlePoints(item: FloorItem, view: RoomView): { x: number; y: number }[] {
  if (item.kind !== 'table') return [];
  const round = isRoundShape(item.one.shape);
  const hx = Math.max(TARGET, (item.one.widthCm / 2) * view.s);
  const hy = Math.max(TARGET, ((round ? item.one.widthCm : item.one.lengthCm) / 2) * view.s);
  const cx = view.ox + item.one.xCm * view.s;
  const cy = view.oy + item.one.yCm * view.s;

  return handleSteps(item).map(([sx, sy]) => {
    const [x, y] = turn([sx * hx, sy * hy], item.one.rotation);

    return { x: cx + x, y: cy + y };
  });
}

export function handleAt(item: FloorItem, view: RoomView, x: number, y: number): number | null {
  const at = handlePoints(item, view).findIndex(
    (h) => Math.abs(h.x - x) <= TARGET / 2 && Math.abs(h.y - y) <= TARGET / 2,
  );

  return at < 0 ? null : at;
}

/** A table's size as a handle drags it: the side the handle pulls follows the finger, mirrored about the middle, in whole cm. */
export function resizedBy(
  item: FloorItem,
  handle: number,
  view: RoomView,
  x: number,
  y: number,
): { widthCm: number; lengthCm: number } | null {
  if (item.kind !== 'table') return null;
  const step = handleSteps(item)[handle];
  if (step == null) return null;
  const [lx, ly] = turn(
    [(x - view.ox) / view.s - item.one.xCm, (y - view.oy) / view.s - item.one.yCm],
    -item.one.rotation,
  );

  if (isRoundShape(item.one.shape)) {
    const across = Math.round(2 * Math.max(Math.abs(lx), Math.abs(ly)));

    return { widthCm: across, lengthCm: across };
  }

  return {
    widthCm: step[0] === 0 ? item.one.widthCm : Math.round(2 * Math.abs(lx)),
    lengthCm: step[1] === 0 ? item.one.lengthCm : Math.round(2 * Math.abs(ly)),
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
