import { type ColleagueRing, ringsOnChair } from '@soirely/api-client';
import {
  CHAIR_RADIUS_CM,
  type FloorBox,
  chairsOf,
  isRoundShape,
  rowExtent,
  tableExtent,
} from '@soirely/domain';

import { NAME_LINE, edgeName, nameWidth } from './seatingCaption.ts';
import { CHAIRS_FROM_SCALE, turned } from './seatingDraw.ts';
import { outNameY } from './seatingFreeTags.ts';
import { type FloorItem } from './seatingItems.ts';

export type Anchor = { x: number; y: number };

export const PILL_W = 30;
export const PILL_H = 22;
/** A pill further out sits one pill higher, or lower, than the one inside it: its height and a 2 px gap. */
export const PILL_STEP = PILL_H + 2;
export const RING_STEP = 5;

/** The places of a ring's six, at its bottom left and bottom right, from which a stack grows down, away from its item (sc-140932). */
const GROWS_DOWN = [2, 3];
const ACROSS = PILL_W - 8;
const NAME_HALF = 9;
const NAME_FONT_PX = 6.2;
/** Below 50% the fill bar and its count sit under the name. */
const COUNT_WIDTH = 44;
const COUNT_BELOW = 25;

export function pillBox(at: Anchor): FloorBox {
  return { x0: at.x - 4, y0: at.y - PILL_H / 2, x1: at.x - 4 + PILL_W, y1: at.y + PILL_H / 2 };
}

export function roundRingRadius(r: number, pad: number, step: number): number {
  return r + pad + RING_STEP * step + 3.5;
}

export function squareRingHalves(
  ex: number,
  ey: number,
  pad: number,
  step: number,
): [number, number] {
  const out = pad + RING_STEP * step + 2;

  return [ex + out, ey + out];
}

/** A round ring's six places for its pill, of radius rr about (cx, cy): top left, top right, bottom left, bottom right, right, left. */
export function roundPlaces(cx: number, cy: number, rr: number): Anchor[] {
  const d = rr * 0.72;

  return [
    { x: cx - d, y: cy - d },
    { x: cx + d - ACROSS, y: cy - d },
    { x: cx - d, y: cy + d },
    { x: cx + d - ACROSS, y: cy + d },
    { x: cx + rr - ACROSS / 2, y: cy },
    { x: cx - rr - ACROSS / 2, y: cy },
  ];
}

export function squarePlaces(
  cx: number,
  cy: number,
  gw: number,
  gh: number,
  rotation: number,
): Anchor[] {
  const at = (x: number, y: number): Anchor => {
    const [px, py] = turned([x, y], rotation);

    return { x: cx + px, y: cy + py };
  };
  const [tl, tr, bl, br, r, l] = [
    at(-gw, -gh),
    at(gw, -gh),
    at(-gw, gh),
    at(gw, gh),
    at(gw, 0),
    at(-gw, 0),
  ] as const;

  return [
    tl,
    { x: tr.x - ACROSS, y: tr.y },
    bl,
    { x: br.x - ACROSS, y: br.y },
    { x: r.x - ACROSS / 2, y: r.y },
    { x: l.x - ACROSS / 2, y: l.y },
  ];
}

/** Where each pill of one stack sits at place i, the innermost ring first: at its own ring's place, or one pill further out than the pill inside it, up from a top or side place and down from a bottom one (sc-140932). */
export function stackPlaces(stack: readonly (readonly Anchor[])[], i: number): Anchor[] {
  const down = GROWS_DOWN.includes(i);
  const placed: Anchor[] = [];

  for (const places of stack) {
    const p = places[i];

    if (p == null) continue;
    const inside = placed.at(-1);

    placed.push(
      inside == null
        ? p
        : {
            x: p.x,
            y: down ? Math.max(p.y, inside.y + PILL_STEP) : Math.min(p.y, inside.y - PILL_STEP),
          },
    );
  }
  return placed;
}

function overlap(a: FloorBox, b: FloorBox): number {
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);

  return w > 0 && h > 0 ? w * h : 0;
}

/** Zero for a pill wholly on the canvas, measured by its edges: the pill's area less its overlap leaves a rounding error, which would turn a clear place away (sc-146691). */
function offCanvas(p: FloorBox, canvas: FloorBox): number {
  const on = p.x0 >= canvas.x0 && p.x1 <= canvas.x1 && p.y0 >= canvas.y0 && p.y1 <= canvas.y1;

  return on ? 0 : PILL_W * PILL_H - overlap(p, canvas);
}

/** Which of the six places one stack takes: the first where every pill is on the canvas and none covers a word, a pill or a tool; else the one that leaves least of it off the canvas or under a tool, then the one that covers least of the words and pills (sc-146691, as sc-140932 on a tablet). */
export function clearStack(
  stack: readonly (readonly Anchor[])[],
  canvas: FloorBox,
  tools: readonly FloorBox[],
  words: readonly FloorBox[],
): number {
  const boxes = (i: number) => stackPlaces(stack, i).map(pillBox);
  const lost = (i: number) =>
    boxes(i).reduce(
      (n, p) => n + offCanvas(p, canvas) + tools.reduce((t, b) => t + overlap(p, b), 0),
      0,
    );
  const covered = (i: number) =>
    boxes(i).reduce((n, p) => n + words.reduce((t, b) => t + overlap(p, b), 0), 0);
  const count = stack[0]?.length ?? 0;
  let best = 0;

  for (let i = 0; i < count; i += 1) {
    if (lost(i) === 0 && covered(i) === 0) return i;
    if (lost(i) < lost(best) || (lost(i) === lost(best) && covered(i) < covered(best))) best = i;
  }
  return best;
}

export interface RingStack {
  key: string;
  places: Anchor[][];
}

export function chairKey(id: string, seat: number): string {
  return `${id}:${seat}`;
}

/** Every stack of colleagues' rings on one item as the Floor plan draws them: on the item, and from 50% on each chosen chair of a table. `lit` is the item chosen, not one of its chairs. */
export function ringStacks(
  item: FloorItem,
  rings: readonly ColleagueRing[],
  s: number,
  ox: number,
  oy: number,
  lit: boolean,
): RingStack[] {
  if (rings.length === 0) return [];
  const cx = ox + item.one.xCm * s;
  const cy = oy + item.one.yCm * s;
  const pad = lit ? 10 : 2;

  if (item.kind === 'seat') {
    const r = Math.max(5, CHAIR_RADIUS_CM * s);

    return [
      {
        key: item.one.id,
        places: rings.map((_, k) => roundPlaces(cx, cy, roundRingRadius(r, pad, k))),
      },
    ];
  }
  if (item.kind === 'row') {
    const [ex, ey] = rowExtent(item.one);

    return [
      {
        key: item.one.id,
        places: rings.map((_, k) => {
          const [gw, gh] = squareRingHalves(ex * s, ey * s, pad, k);

          return squarePlaces(cx, cy, gw, gh, item.one.rotation);
        }),
      },
    ];
  }

  const table = item.one;
  const out = s < CHAIRS_FROM_SCALE;
  const [ex, ey] = tableExtent(table);
  const round = isRoundShape(table.shape);
  const onTable = rings.filter((ring) => ring.chair == null || out);
  const stacks: RingStack[] = [];

  if (onTable.length > 0)
    stacks.push({
      key: table.id,
      places: onTable.map((_, k) => {
        if (round) return roundPlaces(cx, cy, roundRingRadius(ex * s, pad, k));
        const [gw, gh] = squareRingHalves(ex * s, ey * s, pad, k);

        return squarePlaces(cx, cy, gw, gh, table.rotation);
      }),
    });
  if (out) return stacks;
  const r = CHAIR_RADIUS_CM * s;

  for (const chair of chairsOf(table)) {
    const seated = ringsOnChair(rings, chair.seat);

    if (seated.length === 0) continue;
    const [px, py] = turned([chair.x, chair.y], table.rotation);

    stacks.push({
      key: chairKey(table.id, chair.seat),
      places: seated.map((_, k) => roundPlaces(cx + px * s, cy + py * s, roundRingRadius(r, 2, k))),
    });
  }
  return stacks;
}

export function nameBox(
  item: FloorItem,
  name: string,
  s: number,
  ox: number,
  oy: number,
  counted: boolean,
  width = Infinity,
): FloorBox | null {
  const cx = ox + item.one.xCm * s;
  const cy = oy + item.one.yCm * s;
  const w = nameWidth(name);
  const across = (y: number, counts = false): FloorBox => {
    const half = Math.max(w, counts ? COUNT_WIDTH : 0) / 2;

    return {
      x0: cx - half,
      y0: y - NAME_HALF,
      x1: cx + half,
      y1: y + (counts ? COUNT_BELOW : 0) + NAME_HALF,
    };
  };

  if (item.kind === 'seat') {
    if (s < CHAIRS_FROM_SCALE) {
      const { x, half, lines } = edgeName(name, cx, width, nameWidth);
      const y = cy + 40 * s * 0.55 + 12;

      return {
        x0: x - half,
        y0: y - NAME_HALF,
        x1: x + half,
        y1: y + NAME_LINE * (lines.length - 1) + NAME_HALF,
      };
    }
    const x = cx + Math.max(5, CHAIR_RADIUS_CM * s) + 6;

    return { x0: x, y0: cy - NAME_HALF, x1: x + w, y1: cy + NAME_HALF };
  }
  if (s < CHAIRS_FROM_SCALE) return across(outNameY(item, s, oy), counted);
  if (item.kind === 'row') return null;
  const table = item.one;
  const [, ey] = tableExtent(table);
  const inside = name.length * NAME_FONT_PX <= table.widthCm * s - 3 && table.lengthCm * s >= 15;

  return across(inside ? cy : cy + ey * s + 10);
}

export function placePills(
  stacks: readonly RingStack[],
  canvas: FloorBox,
  tools: readonly FloorBox[],
  words: readonly FloorBox[],
): Map<string, Anchor[]> {
  const taken = [...words];
  const placed = new Map<string, Anchor[]>();

  for (const { key, places } of stacks) {
    const at = stackPlaces(places, clearStack(places, canvas, tools, taken));

    placed.set(key, at);
    taken.push(...at.map(pillBox));
  }
  return placed;
}
