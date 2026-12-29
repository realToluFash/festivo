import { type FloorItem, isRoundShape } from '@soirely/domain';

import { withOne } from '../../kit/seatingArrange.ts';
import { type Point, type RoomView, type Size, rotationOf, turn } from '../../kit/seatingRoom.ts';
import type { Box } from './seatingPadBeside.ts';
import { type ChairSpot, chairSpots, chairsDrawn, middleAt } from './seatingRoomSight.ts';

/** In px about the item's middle, before it is turned. */
export interface Outline {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export const FRAME_PAD = 9;
export const TURN_OFF = 24;

export function outlineOf(item: FloorItem, s: number): Outline {
  const half =
    item.kind === 'table'
      ? {
          x: (item.one.widthCm / 2) * s,
          y: ((isRoundShape(item.one.shape) ? item.one.widthCm : item.one.lengthCm) / 2) * s,
        }
      : { x: 0, y: 0 };
  const body = { x0: -half.x, y0: -half.y, x1: half.x, y1: half.y };
  if (item.kind === 'table' && !chairsDrawn(s)) return body;
  const { r, spots } = chairSpots(withOne(item, { rotation: 0 }), s);

  return spots.reduce(
    (box, { x, y }) => ({
      x0: Math.min(box.x0, x - r),
      y0: Math.min(box.y0, y - r),
      x1: Math.max(box.x1, x + r),
      y1: Math.max(box.y1, y + r),
    }),
    body,
  );
}

export function padded({ x0, y0, x1, y1 }: Outline, by: number): Outline {
  return { x0: x0 - by, y0: y0 - by, x1: x1 + by, y1: y1 + by };
}

function turned(item: FloorItem, x: number, y: number): Point {
  const [tx, ty] = turn([x, y], rotationOf(item));

  return { x: tx, y: ty };
}

/** The frame's corners, clockwise from its top left as the room's gestures count them. */
export function frameCorners(item: FloorItem, s: number): Point[] {
  const { x0, y0, x1, y1 } = padded(outlineOf(item, s), FRAME_PAD);

  return [turned(item, x0, y0), turned(item, x1, y0), turned(item, x1, y1), turned(item, x0, y1)];
}

/** The kit counts a long table's handles by eight, its corners every other one. */
export function handleOf(item: FloorItem, corner: number): number {
  return item.kind === 'table' && isRoundShape(item.one.shape) ? corner : corner * 2;
}

export function turnsRound(item: FloorItem): boolean {
  return item.kind === 'row' || (item.kind === 'table' && item.one.shape !== 'round');
}

export function turnAt(item: FloorItem, s: number): Point {
  const { x0, y0, x1 } = padded(outlineOf(item, s), FRAME_PAD);

  return turned(item, (x0 + x1) / 2, y0 - TURN_OFF);
}

/** An item in the page, upright round however it is turned, for a popover to stand beside. */
export function itemBox(item: FloorItem, view: RoomView): Box {
  const { x0, y0, x1, y1 } = outlineOf(item, view.s);
  const middle = middleAt(item, view);
  const corners = [
    turned(item, x0, y0),
    turned(item, x1, y0),
    turned(item, x1, y1),
    turned(item, x0, y1),
  ];
  const [left, right] = [
    Math.min(...corners.map(({ x }) => x)),
    Math.max(...corners.map(({ x }) => x)),
  ];
  const [top, bottom] = [
    Math.min(...corners.map(({ y }) => y)),
    Math.max(...corners.map(({ y }) => y)),
  ];

  return { left: middle.x + left, top: middle.y + top, width: right - left, height: bottom - top };
}

export function chairAt(
  item: FloorItem,
  view: RoomView,
  seat: number,
): (Omit<ChairSpot, 'seat'> & { r: number; outward: 'left' | 'right' }) | null {
  const { r, spots } = chairSpots(item, view.s);
  const spot = spots.find((one) => one.seat === seat);
  if (spot == null) return null;
  const middle = middleAt(item, view);

  return {
    x: middle.x + spot.x,
    y: middle.y + spot.y,
    r,
    outward: spot.x < -1 ? 'left' : 'right',
  };
}

const PICTURE_EDGE = 12;

/** The part of a picture one gesture can bring into sight, in px about the item's middle: a row can be longer than any picture a device can hold. */
export function pictureBox(item: FloorItem, view: RoomView, size: Size): Box | null {
  const { x0, y0, x1, y1 } = padded(outlineOf(item, view.s), PICTURE_EDGE);
  const reach = Math.ceil(Math.hypot(Math.max(-x0, x1), Math.max(-y0, y1)));
  const at = middleAt(item, view);
  const left = Math.floor(Math.max(-reach, -size.w - at.x));
  const top = Math.floor(Math.max(-reach, -size.h - at.y));
  const width = Math.ceil(Math.min(reach, 2 * size.w - at.x)) - left;
  const height = Math.ceil(Math.min(reach, 2 * size.h - at.y)) - top;

  return width > 0 && height > 0 ? { left, top, width, height } : null;
}

const NARROW = /[\s.,'’iljft1]/u;

/** About how wide words are drawn, for a picture whose words are not laid out by the platform. */
export function wideOf(words: string, size: number): number {
  const ems = [...words].reduce(
    (sum, letter) => sum + (NARROW.test(letter) ? 0.3 : /\p{Lu}/u.test(letter) ? 0.64 : 0.54),
    0,
  );

  return ems * size;
}

/** How far a level line through its middle runs inside a table: names stay level while a table turns under them. */
export function acrossAt(
  { widthCm, lengthCm, rotation }: { widthCm: number; lengthCm: number; rotation: number },
  s: number,
): number {
  const [cos, sin] = [Math.cos, Math.sin].map((of) => Math.abs(of((rotation * Math.PI) / 180)));
  const reach = (side: number, away: number) => (away < 0.01 ? Infinity : (side * s) / away);

  return Math.min(reach(widthCm, cos!), reach(lengthCm, sin!));
}

/** The corner radius a straight-sided table is drawn with. */
export function cornerOf(lengthCm: number, s: number): number {
  return Math.min(8, (lengthCm * s) / 4);
}

/** How far inside a table's outline level words stay, given the corner they reach from its middle; negative once they cross it. */
export function insideBy(
  { shape, widthCm, lengthCm, rotation }: Extract<FloorItem, { kind: 'table' }>['one'],
  s: number,
  { x, y }: Point,
): number {
  const round = isRoundShape(shape);
  const half = { x: (widthCm * s) / 2, y: ((round ? widthCm : lengthCm) * s) / 2 };
  const corner = round ? half.x : cornerOf(lengthCm, s);
  const gaps = [x, -x].map((side) => {
    const [tx, ty] = turn([side, y], round ? 0 : -rotation);
    const [dx, dy] = [Math.abs(tx) - half.x + corner, Math.abs(ty) - half.y + corner];

    return corner - Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) - Math.min(Math.max(dx, dy), 0);
  });

  return Math.min(...gaps);
}

const EASILY = 0.8;

/** A table's name where it fits, or the number it ends on; a name with neither is cut short. Table 1 and Table 10 change together. */
export function nameThatFits(name: string, across: number, size: number): string {
  const fits = (words: string) => wideOf(words, size) <= across;
  const number = /\d+$/u.exec(name)?.[0];
  const easily = wideOf(name.replace(/\d+$/u, '00'), size) <= across * EASILY;
  if (number == null ? fits(name) : easily) return name;
  if (number != null && fits(number)) return number;
  const letters = [...name];
  while (letters.length > 1 && !fits(`${letters.join('').trimEnd()}…`)) letters.pop();

  return letters.length < 3 ? '' : `${letters.join('').trimEnd()}…`;
}
