import type { ColleagueRing } from '@soirely/api-client';
import { CHAIR_RADIUS_CM, type FloorItem, boxOf, isRoundShape, tableExtent } from '@soirely/domain';
import type { TFunction } from 'i18next';

import { type Box, CARD_NAME_SIZE, cardNames, nameWidth, overlapArea } from './seatingCard.ts';
import type { ListRow } from './seatingList.ts';
import { ringedBy } from './seatingPresence.ts';
import { type RoomView, detailOf } from './seatingRoom.ts';
import { placeName } from './seatingWords.ts';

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

/** Whether every word in the room sits apart: no two meet, and no colleague's ring runs through one. */
export function wordsApart(words: readonly Box[], rings: readonly RingBox[]): boolean {
  return words.every(
    (a, i) =>
      words.every((b, j) => j <= i || overlapArea(a, b) === 0) &&
      rings.every((ring) => !crosses(ring, a)),
  );
}

/** What the room says (sc-5033, as the demo's RoomDrawing): from 50% each table's name on it, or beside it where it does not fit and past its own colleague's ring, on the floor's white where any colleague's ring runs through it (the demo's platedNames), and a single seat's to its right; below 50% every name, count and fill bar where none meet each other or a colleague's ring, else the names alone as the iPhone's card places them, else none. `reach` is the px box a colleague's ring about an item reaches. */
export function roomWords(
  t: TFunction,
  room: { widthCm: number; lengthCm: number },
  rows: readonly ListRow[],
  v: RoomView,
  rings: Readonly<Record<string, readonly ColleagueRing[]>>,
  tabs: readonly ShapeLabel[],
  reach: (item: FloorItem) => Box,
): { labels: ShapeLabel[]; bars: FillBar[] } {
  const floor = v.oy + room.lengthCm * v.s;
  const centre = (row: ListRow) => ({
    cx: v.ox + row.item.one.xCm * v.s,
    cy: v.oy + row.item.one.yCm * v.s,
  });

  const ringOf = (row: ListRow): RingBox | null =>
    ringedBy(rings[row.id]) == null
      ? null
      : {
          ...reach(row.item),
          round:
            row.item.kind === 'seat' ||
            (row.item.kind === 'table' && isRoundShape(row.item.one.shape)),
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

  const lettersOf = (said: readonly ShapeLabel[]) =>
    said.map((one) => lettersBox(one.x, one.y, one.words));
  const under = rows.map((row) => {
    const { cx, cy } = centre(row);
    const ring = ringOf(row);

    return { row, cx, by: wordsAt(row.item, cy, v.s, floor, ring == null ? 0 : ring.h / 2) };
  });
  const all = under.flatMap(({ row, cx, by }): ShapeLabel[] => {
    const name = { key: `${row.id}.name`, x: cx, y: by, words: placeName(t, row) };
    if (row.item.kind === 'seat') return [name];

    return [
      name,
      {
        key: `${row.id}.of`,
        x: cx,
        y: by + COUNT_BELOW,
        words: t('seating.listCount', { taken: row.taken, seats: row.taken + row.free }),
        secondary: true,
        regular: true,
      },
    ];
  });
  if (wordsApart(lettersOf(all), ringBoxes))
    return {
      labels: [...tabs, ...all],
      bars: under
        .filter(({ row }) => row.item.kind !== 'seat')
        .map(({ row, cx, by }) => ({
          key: `${row.id}.bar`,
          x: cx - BAR_WIDTH / 2,
          y: by + BAR_BELOW,
          share: row.taken / Math.max(1, row.taken + row.free),
        })),
    };

  const names = cardNames(
    rows.map((row) => ({
      id: row.id,
      name: placeName(t, row),
      yCm: row.item.one.yCm,
      box: boxOf(row.item),
      table: row.item.kind === 'table',
      ...(ringedBy(rings[row.id]) == null ? {} : { ring: reach(row.item) }),
    })),
    v,
    room,
  ).flatMap((name): ShapeLabel[] => {
    const row = rows.find((one) => one.id === name.id);

    return row == null ? [] : [{ key: `${name.id}.name`, ...name, words: placeName(t, row) }];
  });

  return { labels: wordsApart(lettersOf(names), ringBoxes) ? names : [], bars: [] };
}
