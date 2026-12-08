import { CHAIR_RADIUS_CM, type FloorItem, isRoundShape, tableExtent } from '@soirely/domain';

import { type Box, CARD_NAME_SIZE, nameWidth } from './seatingCard.ts';

const WORDS_DEPTH = 35;
const NAME_DEPTH = 10;
const NAME_LINE = 6;
const LEAST_DEPTH_CM = 40;
export const COUNT_BELOW = 25;
export const BAR_BELOW = 10;
export const BAR_WIDTH = 44;
export const BAR_HEIGHT = 5;

/** A colleague's ring as a px box about its item, and whether it is drawn round. */
export interface RingBox extends Box {
  round: boolean;
}

function depthCm(item: FloorItem): number {
  return item.kind === 'table' ? tableExtent(item.one)[1] : CHAIR_RADIUS_CM;
}

/** Where a zoomed-out item's name sits, in px: below it, or above it when its name, bar and count would cross the bottom wall at floor; at least clear px from its centre, so a colleague's ring stays off them. */
export function wordsAt(item: FloorItem, cy: number, s: number, floor: number, clear = 0): number {
  const off = Math.max(
    clear,
    item.kind === 'table' && !isRoundShape(item.one.shape)
      ? (item.one.lengthCm / 2) * s
      : Math.max(depthCm(item), LEAST_DEPTH_CM) * s * (item.kind === 'row' ? 1 : 0.55),
  );
  const depth = item.kind === 'seat' ? NAME_DEPTH : WORDS_DEPTH;
  const below = cy + off + 12;

  return below + depth <= floor - 2 ? below : cy - off - 2 - depth;
}

/** Where a table's name sits from 50%, in px: on the table when it fits there, else below it, or above it when below would cross the bottom wall at floor. */
export function nameAt(
  item: FloorItem,
  name: string,
  cy: number,
  s: number,
  floor: number,
): number {
  if (item.kind === 'table') {
    const round = isRoundShape(item.one.shape);
    const bw = item.one.widthCm * s;
    const bh = (round ? item.one.widthCm : item.one.lengthCm) * s;
    if (nameWidth(name) <= bw - 3 && bh >= 15) return cy;
  }
  const e = depthCm(item) * s;
  const below = cy + e + 10;

  return below + NAME_LINE <= floor - 2 ? below : cy - e - 8;
}

/** A room word's letters, for telling whether it meets another word or a ring. */
export function lettersBox(x: number, y: number, words: string, start = false): Box {
  const w = nameWidth(words);

  return { x: start ? x : x - w / 2, y: y - CARD_NAME_SIZE / 2 - 2, w, h: CARD_NAME_SIZE + 4 };
}

function meets(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function crosses(ring: RingBox, b: Box): boolean {
  const cx = ring.x + ring.w / 2;
  const cy = ring.y + ring.h / 2;
  if (ring.round) {
    const r = ring.w / 2;
    const nx = Math.max(b.x, Math.min(cx, b.x + b.w)) - cx;
    const ny = Math.max(b.y, Math.min(cy, b.y + b.h)) - cy;
    const fx = Math.max(Math.abs(b.x - cx), Math.abs(b.x + b.w - cx));
    const fy = Math.max(Math.abs(b.y - cy), Math.abs(b.y + b.h - cy));

    return Math.hypot(nx, ny) < r && Math.hypot(fx, fy) > r - 5;
  }
  const inner = { x: ring.x + 3, y: ring.y + 3, w: ring.w - 6, h: ring.h - 6 };
  const within =
    b.x >= inner.x &&
    b.y >= inner.y &&
    b.x + b.w <= inner.x + inner.w &&
    b.y + b.h <= inner.y + inner.h;

  return meets(b, ring) && !within;
}

/** Whether every word in the room sits apart: no two meet, and no colleague's ring runs through one. */
export function wordsApart(words: readonly Box[], rings: readonly RingBox[]): boolean {
  return words.every(
    (a, i) =>
      words.every((b, j) => j <= i || !meets(a, b)) && rings.every((ring) => !crosses(ring, a)),
  );
}
