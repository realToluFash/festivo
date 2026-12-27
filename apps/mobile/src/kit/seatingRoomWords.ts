import {
  CHAIR_RADIUS_CM,
  type FloorItem,
  isRoundShape,
  rowTabAt,
  tableExtent,
} from '@soirely/domain';
import type { TFunction } from 'i18next';

import { type Box, CARD_NAME_SIZE, cardSides, nameWidth, overlapArea } from './seatingCard.ts';
import type { ListRow } from './seatingList.ts';
import { isRound, litHalf } from './seatingRing.ts';
import { type RoomView, detailOf, rotationOf, turn } from './seatingRoom.ts';
import { placeName } from './seatingWords.ts';

const WORDS_DEPTH = 35;
const NAME_DEPTH = 10;
const NAME_LINE = 6;
const LEAST_DEPTH_CM = 40;
export const COUNT_BELOW = 25;
export const BAR_BELOW = 10;
export const BAR_WIDTH = 44;
export const BAR_HEIGHT = 5;
export const TAB_WIDTH = 24;
export const MIN_TAB = 20;

/** A colleague's ring as a px box about its item, and whether it is drawn round. */
export interface RingBox extends Box {
  round: boolean;
}

export interface ShapeLabel {
  key: string;
  x: number;
  y: number;
  words: string;
  secondary?: boolean;
  regular?: boolean;
  start?: boolean;
  plate?: boolean;
}

export interface FillBar {
  key: string;
  x: number;
  y: number;
  share: number;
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

/** Where a table's name sits from 50%, in px: on the table when it fits there, else below it, or above it when below would cross the bottom wall at floor; past its own colleague's ring, clear px from its centre, as the demo's nameAt (#139839). */
export function nameAt(
  item: FloorItem,
  name: string,
  cy: number,
  s: number,
  floor: number,
  clear = 0,
): number {
  if (item.kind === 'table') {
    const round = isRoundShape(item.one.shape);
    const bw = item.one.widthCm * s;
    const bh = (round ? item.one.widthCm : item.one.lengthCm) * s;
    if (nameWidth(name) <= bw - 3 && bh >= 15) return cy;
  }
  const off = Math.max(depthCm(item) * s, clear + 2);
  const below = cy + off + 10;

  return below + NAME_LINE <= floor - 2 ? below : cy - off - 8;
}

/** A room word's letters, for telling whether it meets another word or a ring. */
export function lettersBox(x: number, y: number, words: string, start = false): Box {
  const w = nameWidth(words);

  return { x: start ? x : x - w / 2, y: y - CARD_NAME_SIZE / 2 - 2, w, h: CARD_NAME_SIZE + 4 };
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

  return overlapArea(b, ring) > 0 && !within;
}

/** The px box an item's chairs take, centred on it, reaching to its colleague's ring where that reaches further: what the iPhone card's places sit about (the demo's cardBody). */
function chairsAbout(item: FloorItem, v: RoomView, ring: Box | null): Box {
  const [ex, ey] = litHalf(item, true);
  const a = (rotationOf(item) * Math.PI) / 180;
  const turned = !isRound(item) && rotationOf(item) !== 0;
  const bx = turned ? Math.abs(ex * Math.cos(a)) + Math.abs(ey * Math.sin(a)) : ex;
  const by = turned ? Math.abs(ex * Math.sin(a)) + Math.abs(ey * Math.cos(a)) : ey;
  const hx = Math.max(bx * v.s, (ring?.w ?? 0) / 2);
  const hy = Math.max(by * v.s, (ring?.h ?? 0) / 2);
  const cx = v.ox + item.one.xCm * v.s;
  const cy = v.oy + item.one.yCm * v.s;

  return { x: cx - hx, y: cy - hy, w: 2 * hx, h: 2 * hy };
}

/** An item's body as drawn below 50%, and a row's tab: what no other item's word may sit on (sc-5033, as the demo's drawnBodies). */
export function drawnBodies(item: FloorItem, v: RoomView): Box[] {
  const cx = v.ox + item.one.xCm * v.s;
  const cy = v.oy + item.one.yCm * v.s;
  if (item.kind === 'seat') {
    const r = Math.max(5, CHAIR_RADIUS_CM * v.s);

    return [{ x: cx - r, y: cy - r, w: 2 * r, h: 2 * r }];
  }
  const [hx, hy] = litHalf(item, false);
  const a = (rotationOf(item) * Math.PI) / 180;
  const c = Math.abs(Math.cos(a));
  const n = Math.abs(Math.sin(a));
  const wx = (isRound(item) ? hx : hx * c + hy * n) * v.s;
  const wy = (isRound(item) ? hy : hx * n + hy * c) * v.s;
  const body = { x: cx - wx, y: cy - wy, w: 2 * wx, h: 2 * wy };
  if (item.kind !== 'row') return [body];
  const [tx, ty] = turn(rowTabAt(item.one), rotationOf(item));
  const th = Math.max(MIN_TAB, 2 * CHAIR_RADIUS_CM * v.s);

  return [
    body,
    { x: cx + tx * v.s - TAB_WIDTH / 2, y: cy + ty * v.s - th / 2, w: TAB_WIDTH, h: th },
  ];
}

/** What the room says (sc-5033, as the demo's RoomDrawing): from 50% each table's name on it, or beside it where it does not fit and past its own colleague's ring, on the floor's white where any colleague's ring runs through it (the demo's platedNames), and a single seat's to its right; below 50%, in the List's reading order, each name at its usual place, else the first clear one of the iPhone card's places, else none; then each table's count and fill bar under a name at its usual place, where clear; a row's tab letter always. Clear means inside the walls and off every word kept, every colleague's ring, and every other item's drawn body and tab, so one meeting never empties the room (as the demo's roomWords, ux's #143278). `reach` is the px box the outermost colleague's ring about an item reaches, or null where none rings it. */
export function roomWords(
  t: TFunction,
  room: { widthCm: number; lengthCm: number },
  rows: readonly ListRow[],
  v: RoomView,
  tabs: readonly ShapeLabel[],
  reach: (item: FloorItem) => Box | null,
): { labels: ShapeLabel[]; bars: FillBar[] } {
  const floor = v.oy + room.lengthCm * v.s;
  const centre = (row: ListRow) => ({
    cx: v.ox + row.item.one.xCm * v.s,
    cy: v.oy + row.item.one.yCm * v.s,
  });

  const ringOf = (row: ListRow): RingBox | null => {
    const box = reach(row.item);

    return box == null
      ? null
      : {
          ...box,
          round:
            row.item.kind === 'seat' ||
            (row.item.kind === 'table' && isRoundShape(row.item.one.shape)),
        };
  };
  const ringBoxes = rows.flatMap((row) => {
    const ring = ringOf(row);

    return ring == null ? [] : [ring];
  });

  if (detailOf(v.s) !== 'out')
    return {
      labels: [
        ...tabs,
        ...rows.flatMap((row): ShapeLabel[] => {
          const { cx, cy } = centre(row);
          const words = placeName(t, row);
          const key = `${row.id}.name`;
          if (row.item.kind === 'row') return [];
          if (row.item.kind === 'seat')
            return [
              {
                key,
                x: cx + CHAIR_RADIUS_CM * v.s + 6,
                y: cy,
                words,
                secondary: true,
                start: true,
              },
            ];

          const ring = ringOf(row);
          const y = nameAt(row.item, words, cy, v.s, floor, ring == null ? 0 : ring.h / 2);
          const plate = ringBoxes.some((one) => crosses(one, lettersBox(cx, y, words)));

          return [{ key, x: cx, y, words, ...(plate ? { plate } : {}) }];
        }),
      ],
      bars: [],
    };

  const walls: Box = { x: v.ox, y: v.oy, w: room.widthCm * v.s, h: room.lengthCm * v.s };
  const bodies = rows.map((row) => ({ id: row.id, boxes: drawnBodies(row.item, v) }));
  const kept: Box[] = [];
  const clear = (row: ListRow, b: Box) =>
    b.x >= walls.x &&
    b.y >= walls.y &&
    b.x + b.w <= walls.x + walls.w &&
    b.y + b.h <= walls.y + walls.h &&
    kept.every((k) => overlapArea(b, k) === 0) &&
    ringBoxes.every((ring) => !crosses(ring, b)) &&
    bodies.every((o) => o.id === row.id || o.boxes.every((d) => overlapArea(b, d) === 0));

  const named = rows.flatMap((row) => {
    const { cx, cy } = centre(row);
    const ring = ringOf(row);
    const words = placeName(t, row);
    const by = wordsAt(row.item, cy, v.s, floor, ring == null ? 0 : ring.h / 2);
    const usual = clear(row, lettersBox(cx, by, words));
    const at = usual
      ? { x: cx, y: by }
      : cardSides(words, chairsAbout(row.item, v, reach(row.item)))
          .flat()
          .map((b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 }))
          .find((p) => clear(row, lettersBox(p.x, p.y, words)));
    if (at == null) return [];
    kept.push(lettersBox(at.x, at.y, words));

    return [{ row, cx, by, words, at, usual }];
  });
  const labels: ShapeLabel[] = [...tabs];
  const bars: FillBar[] = [];
  named.forEach(({ row, cx, by, words, at, usual }) => {
    labels.push({ key: `${row.id}.name`, ...at, words });
    if (row.item.kind === 'seat' || !usual) return;
    const of = t('seating.listCount', { taken: row.taken, seats: row.taken + row.free });
    const letters = lettersBox(cx, by + COUNT_BELOW, of);
    const bar = { x: cx - BAR_WIDTH / 2, y: by + BAR_BELOW, w: BAR_WIDTH, h: BAR_HEIGHT };
    if (!clear(row, letters) || !clear(row, bar)) return;
    kept.push(letters, bar);
    labels.push({
      key: `${row.id}.of`,
      x: cx,
      y: by + COUNT_BELOW,
      words: of,
      secondary: true,
      regular: true,
    });
    bars.push({
      key: `${row.id}.bar`,
      x: bar.x,
      y: bar.y,
      share: row.taken / Math.max(1, row.taken + row.free),
    });
  });

  return { labels, bars };
}
