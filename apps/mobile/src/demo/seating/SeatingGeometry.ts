import { tokens } from '../../theme/tokens.ts';
import type { Chair, Item } from './SeatingSample.ts';

/** A chair is 44 cm across; its centre sits 28 cm beyond a table's edge, a cocktail table's places 24 (seating-a-spec §2). */
export const CHAIR_R = 22;
const GAP_TABLE = 28;
const GAP_COCKTAIL = 24;

export const CARD_RING_STEP = 5;
export const RING_BORDER = 3;
export const PILL_W = 30;
export const PILL_H = 22;
export const PILL_STEP = 44;

/** A Tables card rings four colleagues; from the fifth they are a +n on the fourth ring (sc-138508). */
export const CARD_RINGS = 4;
/** A chair on a card's drawing draws at most three marks: up to three colleagues ringed, and from the fourth two rings and a +n in the third pill's place (sc-139836). */
export const CHAIR_MARKS = 3;
/** The room about a card: four rings deep, and half a pill more above for the pills on the fourth ring. */
export const CARD_ROOM = CARD_RING_STEP * CARD_RINGS;
export const CARD_ROOM_TOP = CARD_ROOM + PILL_H / 2;
export const CARD_GAP = tokens.spaceXs;

/** How far the k-th ring's outer edge reaches beyond the card. */
export function cardRingReach(k: number): number {
  return CARD_RING_STEP * (k + 1);
}

/** Card-relative top of the k-th ring's pill, centred on the ring's border. */
export function cardPillTop(k: number): number {
  return RING_BORDER / 2 - cardRingReach(k) - PILL_H / 2;
}

/** Card-relative left of the k-th colleague's pill, 14 px from inside the ring's border as the web's `.st-card-ring .st-who` measures it. */
export function cardPillLeft(k: number): number {
  return RING_BORDER + 14 + PILL_STEP * k - CARD_RING_STEP * (k + 1);
}

/** A Tables card on the iPad, 212 wide, its drawing 188 by 132 under the name and section lines. */
export const CARD_W = 212;
export const CARD_DRAWING_W = 188;
export const CARD_DRAWING_H = 132;

/** The card drawing's px per cm: the item and its chairs fit, never above 0.45. */
export function cardScale(it: Item): number {
  const e = extent(it);
  return Math.min((CARD_DRAWING_W - 16) / (2 * e.x), 120 / (2 * e.y), 0.45);
}

/** Drawing-relative top left of the k-th colleague's pill on a chair, at its ring's top left, each later one a pill higher. */
export function chairPillAt(
  it: Item,
  s: number,
  w: number,
  h: number,
  seat: number,
  k: number,
): Point {
  const p = turn(chairPoints(it)[seat] ?? { x: 0, y: 0 }, it.rot);
  const rr = CHAIR_R * s + 2 + CARD_RING_STEP * k;
  return {
    x: w / 2 + p.x * s - rr * 0.72 - PILL_W / 2,
    y: h / 2 + p.y * s - rr * 0.72 - PILL_H / 2 - (PILL_H + 2) * k,
  };
}

export interface Point {
  x: number;
  y: number;
}

/** s is px per cm: 100% is 1 px to 2 cm. ox and oy put the room's top left in the picture. */
export interface View {
  s: number;
  ox: number;
  oy: number;
}

export interface Room {
  name: string;
  w: number;
  l: number;
}

export type Detail = 'out' | 'fit' | 'near';

export const MIN_S = 0.125;
export const MAX_S = 2;
export const ZOOM_STEPS = [25, 33, 40, 50, 67, 75, 100, 150, 200, 300, 400] as const;

export function isCircle(it: Item): boolean {
  return it.kind === 'round' || it.kind === 'cocktail' || it.kind === 'single';
}

export function seatCount(it: Item): number {
  return it.chairs.length;
}

function spread(count: number, length: number): number[] {
  return Array.from({ length: count }, (_, j) => -length / 2 + (length * (j + 0.5)) / count);
}

/** The side each chair is on, so "side by side" never turns a corner: one side for a round table, four for a long one. */
export function chairSides(it: Item): number[] {
  const n = seatCount(it);
  if (it.kind !== 'rect' && it.kind !== 'head') return Array.from({ length: n }, () => 0);
  const { top, right, bottom, left } = longSides(it);
  return [
    ...Array.from({ length: top }, () => 0),
    ...Array.from({ length: right }, () => 1),
    ...Array.from({ length: bottom }, () => 2),
    ...Array.from({ length: left }, () => 3),
  ];
}

function longSides(it: Item) {
  const n = seatCount(it);
  const left = Math.ceil(it.ends / 2);
  const right = Math.floor(it.ends / 2);
  const side = n - it.ends;
  const top = it.kind === 'rect' ? Math.ceil(side / 2) : 0;

  return { top, right, bottom: side - top, left };
}

/** Each chair's centre from the item's centre in cm, before turning, numbered clockwise from the top; seat 1 at the left of a row. */
export function chairPoints(it: Item): Point[] {
  const n = seatCount(it);
  if (it.kind === 'round' || it.kind === 'cocktail') {
    const r = it.d / 2 + (it.kind === 'round' ? GAP_TABLE : GAP_COCKTAIL);
    return Array.from({ length: n }, (_, i) => {
      const a = ((-90 + (360 * i) / n) * Math.PI) / 180;
      return { x: r * Math.cos(a), y: r * Math.sin(a) };
    });
  }
  if (it.kind === 'rect' || it.kind === 'head') {
    const { top, right, bottom, left } = longSides(it);
    return [
      ...spread(top, it.w).map((x) => ({ x, y: -it.l / 2 - GAP_TABLE })),
      ...spread(right, it.l).map((y) => ({ x: it.w / 2 + GAP_TABLE, y })),
      ...spread(bottom, it.w)
        .reverse()
        .map((x) => ({ x, y: it.l / 2 + GAP_TABLE })),
      ...spread(left, it.l)
        .reverse()
        .map((y) => ({ x: -it.w / 2 - GAP_TABLE, y })),
    ];
  }
  if (it.kind === 'row')
    return Array.from({ length: n }, (_, i) => ({ x: (-(n - 1) / 2 + i) * it.spacing, y: 0 }));
  return [{ x: 0, y: 0 }];
}

/** A chair's tap target on a Tables card, centred from the drawing's centre: as wide as CHAIR_HIT allows without reaching the next chair, as on the Floor plan, never smaller than the chair drawn. */
export function chairTarget(it: Item, seat: number, s: number): Point & { side: number } {
  const at = chairPoints(it).map((p) => turn(p, it.rot));
  const own = at[seat] ?? { x: 0, y: 0 };
  const nearest = Math.min(
    ...at.filter((_, i) => i !== seat).map((p) => Math.hypot(p.x - own.x, p.y - own.y) * s),
  );
  return {
    x: own.x * s,
    y: own.y * s,
    side: Math.max(2 * CHAIR_R * s, Math.min(CHAIR_HIT, nearest)),
  };
}

export function turn(p: Point, deg: number): Point {
  const a = (deg * Math.PI) / 180;
  return { x: p.x * Math.cos(a) - p.y * Math.sin(a), y: p.x * Math.sin(a) + p.y * Math.cos(a) };
}

export function extent(it: Item): Point {
  if (it.kind === 'round' || it.kind === 'cocktail') {
    const r = it.d / 2 + (it.kind === 'round' ? GAP_TABLE : GAP_COCKTAIL) + CHAIR_R;
    return { x: r, y: r };
  }
  if (it.kind === 'rect' || it.kind === 'head')
    return {
      x: it.w / 2 + (it.ends > 0 ? GAP_TABLE + CHAIR_R : 0),
      y: it.l / 2 + GAP_TABLE + CHAIR_R,
    };
  if (it.kind === 'row') return { x: ((seatCount(it) - 1) / 2) * it.spacing + CHAIR_R, y: CHAIR_R };
  return { x: CHAIR_R, y: CHAIR_R };
}

export function bounds(it: Item): Point {
  const e = extent(it);
  if (isCircle(it) || it.rot === 0) return e;
  const a = (it.rot * Math.PI) / 180;
  return {
    x: Math.abs(e.x * Math.cos(a)) + Math.abs(e.y * Math.sin(a)),
    y: Math.abs(e.x * Math.sin(a)) + Math.abs(e.y * Math.cos(a)),
  };
}

/** As the API's FloorGeometry::inReadingOrder: a line holds the items whose centres sit within half the first one's depth of it, so tables a few centimetres out of line don't read in a zigzag. */
export function inReadingOrder(items: readonly Item[]): Item[] {
  const left = [...items].sort((a, b) => a.y - b.y || a.x - b.x);
  const out: Item[] = [];

  while (left.length > 0) {
    const first = left[0]!;
    const reach = bounds(first).y;
    const line = left.filter((it) => Math.abs(it.y - first.y) <= reach);

    out.push(...line.sort((a, b) => a.x - b.x));
    for (const it of line) left.splice(left.indexOf(it), 1);
  }
  return out;
}

/** The room's margins inside its box, top, right, bottom, left: room for the floating tools, or only a frame once they sit outside it. */
export type Pad = readonly [number, number, number, number];
export const PAD_UNDER_TOOLS: Pad = [74, 16, 76, 16];
export const PAD_FRAME: Pad = [16, 16, 16, 16];

/** The whole room, never drawn below 25%. A room too tall for its margins there keeps its top wall under them, clear of its caption, while it still ends inside the drawing; a longer one is centred (sc-208108). */
export function fit(w: number, h: number, room: Room, pad: Pad = PAD_UNDER_TOOLS): View {
  const [top, right, bottom, left] = pad;
  const s = Math.max(MIN_S, Math.min((w - left - right) / room.w, (h - top - bottom) / room.l));
  const centred = top + (h - top - bottom - room.l * s) / 2;
  return {
    s,
    ox: left + (w - left - right - room.w * s) / 2,
    oy: Math.max(centred, Math.min(top, h - room.l * s)),
  };
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A room word's box as drawn: 20 tall about its y, as wide as its words at 0.56 of their size, from x or about it. */
export function wordsBox(x: number, y: number, words: string, size: number, start: boolean): Box {
  const w = words.length * size * 0.56;
  return { x: start ? x : x - w / 2, y: y - 10, w, h: 20 };
}

/** A room word's letters, for telling whether it meets another word or a ring: as wide as its box, as tall as its size and 4 more. */
export function lettersBox(x: number, y: number, words: string, size: number, start: boolean): Box {
  const b = wordsBox(x, y, words, size, start);
  return { ...b, y: y - size / 2 - 2, h: size + 4 };
}

export const TIP_RIGHT = 26;
export const TIP_DOWN = 30;

/** Where the drag label may sit: the room under its bar, down to the top of the controls at its foot (sc-150266). */
export function tipArea(
  width: number,
  height: number,
  bar: { bottom: number } | null,
  foot: number | null,
): Box {
  const top = bar?.bottom ?? 0;
  return { x: 0, y: top, w: width, h: Math.max(0, Math.min(height, foot ?? height) - top) };
}

/** The drag label's top left: right of and below its point, on the other side where that would cut it, against the edge where neither side fits or the point is past it (sc-150266). */
export function tipPlace(at: Point, w: number, h: number, area: Box): Point {
  return {
    x: tipSide(at.x, w, TIP_RIGHT, area.x, area.x + area.w),
    y: tipSide(at.y, h, TIP_DOWN, area.y, area.y + area.h),
  };
}

function tipSide(at: number, size: number, gap: number, start: number, end: number): number {
  if (at + gap + size <= end) return Math.max(start, at + gap);
  if (at - gap - size >= start) return Math.min(at - gap - size, end - size);
  return Math.max(start, end - size);
}

/** A colleague's ring as drawn: its centre, the outer edge's half-width and half-height (a round one's are its radius), and the stroke's width inward. */
export interface Ring {
  cx: number;
  cy: number;
  hx: number;
  hy: number;
  round: boolean;
  stroke: number;
}

function crosses(ring: Ring, b: Box): boolean {
  const { cx, cy, hx, hy, stroke } = ring;
  if (ring.round) {
    const nx = Math.max(b.x, Math.min(cx, b.x + b.w)) - cx;
    const ny = Math.max(b.y, Math.min(cy, b.y + b.h)) - cy;
    const fx = Math.max(Math.abs(b.x - cx), Math.abs(b.x + b.w - cx));
    const fy = Math.max(Math.abs(b.y - cy), Math.abs(b.y + b.h - cy));
    return Math.hypot(nx, ny) < hx && Math.hypot(fx, fy) > hx - stroke;
  }
  const outer = { x: cx - hx, y: cy - hy, w: 2 * hx, h: 2 * hy };
  const inner = {
    x: outer.x + stroke,
    y: outer.y + stroke,
    w: outer.w - 2 * stroke,
    h: outer.h - 2 * stroke,
  };
  const within =
    b.x >= inner.x &&
    b.y >= inner.y &&
    b.x + b.w <= inner.x + inner.w &&
    b.y + b.h <= inner.y + inner.h;
  return meets(b, outer) && !within;
}

/** A colleague's ring about an item: a round one's radius r, or a square one's half-sides gw and gh, and the half-width and half-height it reaches from the item's centre. */
export interface RingSize {
  r: number;
  gw: number;
  gh: number;
  hx: number;
  hy: number;
}

/** The half-sizes, in cm, that a lit item's Tint and a colleague's ring go about: from 50% its chairs, below it the table alone, since its chairs are not drawn there and its words sit just under it (sc-31783). */
export function aboutHalf(it: Item, detail: Detail): Point {
  if (detail !== 'out') return extent(it);
  if (it.kind === 'round' || it.kind === 'cocktail') return { x: it.d / 2, y: it.d / 2 };
  if (it.kind === 'rect' || it.kind === 'head') return { x: it.w / 2, y: it.l / 2 };
  return extent(it);
}

export const LIT_PAD = 10;

/** A lit item's Tint in px: a round one's radius, or a square one's half-sides before its turn. */
export function litAbout(it: Item, s: number, detail: Detail): Point {
  const half = aboutHalf(it, detail);
  return { x: half.x * s + LIT_PAD, y: half.y * s + LIT_PAD };
}

export function ringAbout(it: Item, s: number, detail: Detail, lit: boolean): RingSize {
  const half = aboutHalf(it, detail);
  const pad = lit ? LIT_PAD : detail === 'out' ? 0 : 2;
  if (isCircle(it)) {
    const r = half.x * s + pad + 3.5;
    return { r, gw: 0, gh: 0, hx: r + 3, hy: r + 3 };
  }
  const gw = half.x * s + pad + 2;
  const gh = half.y * s + pad + 2;
  const a = (it.rot * Math.PI) / 180;
  const c = Math.abs(Math.cos(a));
  const n = Math.abs(Math.sin(a));
  return { r: 0, gw, gh, hx: gw * c + gh * n + 3, hy: gw * n + gh * c + 3 };
}

export function ringAt(it: Item, cx: number, cy: number, size: RingSize, deep = 1): Ring {
  const round = isCircle(it);
  const out = ringOut(size, deep - 1);
  const band = ROOM_RING_STEP * (deep - 1);
  return { cx, cy, hx: out.hx, hy: out.hy, round, stroke: (round ? 5 : 3) + band };
}

/** Each colleague on one item in the room rings 5 px outside the one before, a 2 px white gap between them, the same on screen at every zoom (sc-4719, sc-140932). */
export const ROOM_RING_STEP = 5;

/** The k-th ring of an item's stack, counting from 0 nearest the item. */
export function ringOut(size: RingSize, k: number): RingSize {
  const d = ROOM_RING_STEP * k;
  const grow = (n: number) => (n === 0 ? 0 : n + d);
  return {
    r: grow(size.r),
    gw: grow(size.gw),
    gh: grow(size.gh),
    hx: size.hx + d,
    hy: size.hy + d,
  };
}

/** The colleagues ringed about an item itself, in the order they chose: from 50% those who chose all of it, since a seat's choosers ring that chair; below 50%, where chairs are hidden, every one of them in one stack (sc-140932). */
export function stackOn<T extends { seat?: number }>(choices: readonly T[], detail: Detail): T[] {
  return detail === 'out' ? [...choices] : choices.filter((one) => one.seat == null);
}

export function outWords(
  it: Item,
  cx: number,
  cy: number,
  s: number,
  floor: number,
  clear: number,
): { name: Point; count: Point | null } {
  const by = wordsAt(it, cy, s, floor, clear);
  return { name: { x: cx, y: by }, count: it.kind === 'single' ? null : { x: cx, y: by + 25 } };
}

export interface Marks {
  rings?: readonly { seat?: number }[];
  lit?: boolean;
  faint?: boolean;
}

/** One item's words below 50%: its name, and a table's count and bar under it, or no count. */
export interface ItemWords {
  id: string;
  name: Point;
  count: Point | null;
}

/** What the room says below 50% (sc-31783, sc-5033): everything where every word keeps its usual place; else each item's words on their own, as a map places its labels, so one meeting never empties the room. From 50% it says everything. */
export type RoomWords = { says: 'all' } | { says: 'some'; words: ItemWords[] };

/** An item's body as drawn below 50%, and a row's tab: what no other item's word may sit on (sc-5033). */
export function drawnBodies(it: Item, v: View): Box[] {
  const cx = v.ox + it.x * v.s;
  const cy = v.oy + it.y * v.s;
  if (it.kind === 'single') {
    const r = Math.max(5, CHAIR_R * v.s);
    return [{ x: cx - r, y: cy - r, w: 2 * r, h: 2 * r }];
  }
  const half = aboutHalf(it, 'out');
  const a = (it.rot * Math.PI) / 180;
  const c = Math.abs(Math.cos(a));
  const n = Math.abs(Math.sin(a));
  const hx = (isCircle(it) ? half.x : half.x * c + half.y * n) * v.s;
  const hy = (isCircle(it) ? half.y : half.x * n + half.y * c) * v.s;
  const body = { x: cx - hx, y: cy - hy, w: 2 * hx, h: 2 * hy };
  if (it.kind !== 'row') return [body];
  const tab = turn({ x: -((it.chairs.length - 1) / 2) * it.spacing - 52, y: 0 }, it.rot);
  const th = Math.max(20, 2 * CHAIR_R * v.s);
  return [body, { x: cx + tab.x * v.s - 12, y: cy + tab.y * v.s - th / 2, w: 24, h: th }];
}

/** Below 50%, in the room's reading order: each name at its usual place, else the first clear one of the iPhone card's places, else none; then each table's count and bar under a name at its usual place, where clear. Clear means inside the walls and off every word kept, every colleague's ring, and every other item's body and tab (sc-5033). */
export function roomWords(
  items: readonly Item[],
  marks: Readonly<Record<string, Marks>>,
  v: View,
  room: Room,
  count: (it: Item) => string,
): RoomWords {
  const detail = detailOf(v.s);
  if (detail !== 'out') return { says: 'all' };
  const floor = v.oy + room.l * v.s;
  const centre = (it: Item) => ({ x: v.ox + it.x * v.s, y: v.oy + it.y * v.s });
  const ringed = new Map<string, Ring>();
  items.forEach((it) => {
    const mark = marks[it.id];
    const deep = stackOn(mark?.rings ?? [], detail).length;
    if (deep === 0) return;
    const c = centre(it);
    ringed.set(it.id, ringAt(it, c.x, c.y, ringAbout(it, v.s, detail, mark?.lit === true), deep));
  });
  const rings = [...ringed.values()];
  const walls: Box = { x: v.ox, y: v.oy, w: room.w * v.s, h: room.l * v.s };
  const bodies = items.map((it) => ({ id: it.id, boxes: drawnBodies(it, v) }));
  const kept: Box[] = [];
  const clear = (it: Item, b: Box) =>
    b.x >= walls.x &&
    b.y >= walls.y &&
    b.x + b.w <= walls.x + walls.w &&
    b.y + b.h <= walls.y + walls.h &&
    kept.every((k) => !meets(b, k)) &&
    rings.every((ring) => !crosses(ring, b)) &&
    bodies.every((o) => o.id === it.id || o.boxes.every((d) => !meets(b, d)));
  const said = inReadingOrder(items).filter((it) => marks[it.id]?.faint !== true);
  const usual = new Map(
    said.map((it) => {
      const c = centre(it);
      return [it.id, outWords(it, c.x, c.y, v.s, floor, ringed.get(it.id)?.hy ?? 0)] as const;
    }),
  );
  const names = new Map<string, { at: Point; usual: boolean }>();
  said.forEach((it) => {
    const w = usual.get(it.id);
    if (w == null) return;
    const letters = (p: Point) => lettersBox(p.x, p.y, it.name, 12, false);
    const there = clear(it, letters(w.name));
    const at = there
      ? w.name
      : cardSides(it.name, cardBody(it, v, ringed.get(it.id)))
          .flat()
          .map((b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 }))
          .find((p) => clear(it, letters(p)));
    if (at == null) return;
    kept.push(letters(at));
    names.set(it.id, { at, usual: there });
  });
  const words = said.flatMap((it): ItemWords[] => {
    const name = names.get(it.id);
    const w = usual.get(it.id);
    if (name == null || w == null) return [];
    if (w.count == null || !name.usual) return [{ id: it.id, name: name.at, count: null }];
    const letters = lettersBox(w.count.x, w.count.y, count(it), 12, false);
    const bar = { x: w.count.x - 22, y: w.name.y + 10, w: 44, h: 5 };
    if (!clear(it, letters) || !clear(it, bar)) return [{ id: it.id, name: name.at, count: null }];
    kept.push(letters, bar);
    return [{ id: it.id, name: name.at, count: w.count }];
  });
  const everything =
    words.length === said.length &&
    words.every(
      (w) => names.get(w.id)?.usual === true && (w.count != null || usual.get(w.id)?.count == null),
    );
  return everything ? { says: 'all' } : { says: 'some', words };
}

/** Whether every word in the room sits apart: no two meet, and no colleague's ring runs through one (sc-31783). */
export function wordsApart(words: readonly Box[], rings: readonly Ring[]): boolean {
  return words.every(
    (a, i) =>
      words.every((b, j) => j <= i || !meets(a, b)) && rings.every((ring) => !crosses(ring, a)),
  );
}

function meets(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** The places, of each ring's six, at its bottom left and bottom right, where a stack grows down, away from its item (sc-140932, #144101). */
const GROWS_DOWN = [2, 3];

/** Where each pill of one stack sits at place i: at its own ring's place, or a pill further out where that would bring it within a 2 px gap of the pill inside it, so no pill covers another whichever place the stack takes. A stack grows away from its item: up from a top or side place, down from a bottom one (sc-140932). */
export function stackPlaces(stack: readonly (readonly Point[])[], i: number, h: number): Point[] {
  const down = GROWS_DOWN.includes(i);
  const placed: Point[] = [];
  stack.forEach((places) => {
    const p = places[i];
    if (p == null) return;
    const inside = placed[placed.length - 1];
    if (inside == null) placed.push(p);
    else
      placed.push({
        x: p.x,
        y: down ? Math.max(p.y, inside.y + h + 2) : Math.min(p.y, inside.y - h - 2),
      });
  });
  return placed;
}

/** How much of a pill lies off the canvas: none when its four edges are on or inside the canvas's, so a fractional pan leaves no remainder (sc-152731, as the desk's offCanvas). */
function offCanvas(p: Box, canvas: Box): number {
  const on =
    p.x >= canvas.x &&
    p.x + p.w <= canvas.x + canvas.w &&
    p.y >= canvas.y &&
    p.y + p.h <= canvas.y + canvas.h;

  return on ? 0 : p.w * p.h - overlapArea(p, canvas);
}

/** Which of the places one stack of pills takes together, each set by stackPlaces: the first where every pill is on the canvas and none covers a word, else the one that leaves least of it off the canvas, then covers least (sc-140932). Nothing is reserved about the room for a stack, and no pill is cut by the canvas's edge (#144101). */
export function clearStack(
  stack: readonly (readonly Point[])[],
  w: number,
  h: number,
  words: readonly Box[],
  canvas: Box | null = null,
): number {
  const at = (i: number): Box[] => stackPlaces(stack, i, h).map((p) => ({ x: p.x, y: p.y, w, h }));
  const covered = (i: number) =>
    at(i).reduce((n, p) => n + words.reduce((t, b) => t + overlapArea(p, b), 0), 0);
  const off = (i: number) =>
    canvas == null ? 0 : at(i).reduce((n, p) => n + offCanvas(p, canvas), 0);
  const count = stack[0]?.length ?? 0;
  let best = 0;
  for (let i = 0; i < count; i += 1) {
    if (off(i) === 0 && !at(i).some((p) => words.some((b) => meets(p, b)))) return i;
    if (off(i) < off(best) || (off(i) === off(best) && covered(i) < covered(best))) best = i;
  }
  return best;
}

/** Where a w × h pill may sit on the k-th ring of an item's stack about (cx, cy), before stackPlaces sets it further out than the one inside it. */
export function ringPills(
  it: Item,
  cx: number,
  cy: number,
  size: RingSize,
  k: number,
  w: number,
  h: number,
): Point[] {
  const { r, gw, gh } = ringOut(size, k);
  if (isCircle(it)) return ringPlaces(cx, cy, r + 1.5, w, h);
  return [
    { x: cx - gw - 4, y: cy - gh - h / 2 },
    { x: cx + gw + 4 - w, y: cy - gh - h / 2 },
    { x: cx - gw - 4, y: cy + gh - h / 2 },
    { x: cx + gw + 4 - w, y: cy + gh - h / 2 },
    { x: cx + gw + 1.5 - w / 2, y: cy - h / 2 },
    { x: cx - gw - 1.5 - w / 2, y: cy - h / 2 },
  ];
}

/** Where a w × h mark may sit on a round table's ring of radius r about (cx, cy): its four corners, then the ring's right and left, each as the mark's top left. */
export function ringPlaces(cx: number, cy: number, r: number, w: number, h: number): Point[] {
  const d = (r - 1.5) * 0.72;
  return [
    { x: cx - d - 4, y: cy - d - h / 2 },
    { x: cx + d + 4 - w, y: cy - d - h / 2 },
    { x: cx - d - 4, y: cy + d - h / 2 },
    { x: cx + d + 4 - w, y: cy + d - h / 2 },
    { x: cx + r - w / 2, y: cy - h / 2 },
    { x: cx - r - w / 2, y: cy - h / 2 },
  ];
}

/** The first place where a w × h mark covers none of the words, or the one that covers least when each would. */
export function clearCorner(
  corners: readonly Point[],
  w: number,
  h: number,
  words: readonly Box[],
): Point {
  const first = corners[0] ?? { x: 0, y: 0 };
  const covered = (c: Point) =>
    words.reduce((n, b) => n + overlapArea({ x: c.x, y: c.y, w, h }, b), 0);
  return (
    corners.find((c) => !words.some((b) => meets({ x: c.x, y: c.y, w, h }, b))) ??
    corners.reduce((a, c) => (covered(c) < covered(a) ? c : a), first)
  );
}

export function pct(s: number): number {
  return Math.round((s / 0.5) * 100);
}

/** Below 50% outlines and how full; from 150% each chair a 44 target with initials or its number. */
export function detailOf(s: number): Detail {
  if (s < 0.25) return 'out';
  return s >= 0.75 ? 'near' : 'fit';
}

export const HANDLE_DRAWN = 24;
export const HANDLE_HIT = 48;
export const CHAIR_HIT = 48;

function bodyHalf(it: Item): Point {
  return isCircle(it) ? { x: it.d / 2, y: it.d / 2 } : { x: it.w / 2, y: it.l / 2 };
}

export interface Plan {
  room: Room;
  items: readonly Item[];
}

function ownReach(it: Item, s: number): Point {
  const e = extent(it);
  const half = bodyHalf(it);
  const pad =
    detailOf(s) === 'near'
      ? HANDLE_HIT / 2 + Math.max(0, CHAIR_HIT / 2 - CHAIR_R * s)
      : HANDLE_DRAWN / 2;
  return { x: (e.x - half.x) * s + pad, y: (e.y - half.y) * s + pad };
}

function pointsAt(it: Item, s: number, r: Point): Point[] {
  const half = bodyHalf(it);
  const w = half.x * s + r.x;
  const l = half.y * s + r.y;
  if (it.kind === 'round' || it.kind === 'cocktail')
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
  ].map((p) => turn(p, it.rot));
}

/** Other items' chairs as a touch would meet them, in px from the room's corner: a 48 target from 150%, the drawn chair below, none zoomed out. */
function othersChairs(
  it: Item,
  s: number,
  plan: Plan,
): { x: number; y: number; r: number; box: boolean }[] {
  const detail = detailOf(s);
  if (detail === 'out') return [];
  const r = detail === 'near' ? CHAIR_HIT / 2 : CHAIR_R * s;
  return plan.items
    .filter((o) => o.id !== it.id)
    .flatMap((o) =>
      chairPoints(o).map((p0) => {
        const p = turn(p0, o.rot);
        return { x: (o.x + p.x) * s, y: (o.y + p.y) * s, r, box: detail === 'near' };
      }),
    );
}

/** A handle's centre held inside the walls: a table held against a wall keeps that side's handle in its frame, half a handle in from the wall. */
function walled(it: Item, s: number, room: Room, p: Point): Point {
  const lo = HANDLE_DRAWN / 2;
  return {
    x: Math.min(room.w * s - lo, Math.max(lo, it.x * s + p.x)) - it.x * s,
    y: Math.min(room.l * s - lo, Math.max(lo, it.y * s + p.y)) - it.y * s,
  };
}

/** How far past a table's edge its handles sit, in px: off its own chairs' targets, inside the walls and, given the plan, off every other item's chairs. */
export function handleReach(it: Item, s: number, plan?: Plan): Point {
  const own = ownReach(it, s);
  if (plan == null) return own;
  const chairs = othersChairs(it, s, plan);
  const cx = it.x * s;
  const cy = it.y * s;
  const over = (r: Point) =>
    pointsAt(it, s, r).reduce((sum, p0) => {
      const p = walled(it, s, plan.room, p0);
      return chairs.reduce((acc, c) => {
        const dx = Math.max(0, Math.abs(cx + p.x - c.x) - HANDLE_HIT / 2);
        const dy = Math.max(0, Math.abs(cy + p.y - c.y) - HANDLE_HIT / 2);
        return acc + Math.max(0, c.r - (c.box ? Math.max(dx, dy) : Math.hypot(dx, dy)));
      }, sum);
    }, 0);
  let best = { r: own, over: Infinity };
  for (let cut = 0; cut <= Math.min(own.x, own.y); cut += 1) {
    const r = { x: own.x - cut, y: own.y - cut };
    const o = over(r);
    if (o === 0) return r;
    if (o < best.over) best = { r, over: o };
  }
  return best.r;
}

/** A round or cocktail table's four corners, a long table's eight points, each handleReach past its edge and inside the walls, from its centre in px. */
export function handlePoints(it: Item, s: number, plan?: Plan): Point[] {
  const points = pointsAt(it, s, handleReach(it, s, plan));
  return plan == null ? points : points.map((p) => walled(it, s, plan.room, p));
}

/** How far past the table's edge one handle sits along the table's own axes, in px; less than its reach, or inside the edge, where a wall holds it in. */
export function reachOf(it: Item, s: number, handle: Point): Point {
  const half = bodyHalf(it);
  const q = turn(handle, -it.rot);
  return { x: Math.abs(q.x) - half.x * s, y: Math.abs(q.y) - half.y * s };
}

/** The size a handle dragged to n px from the centre asks for, in cm: its reach is taken off first, so a handle picked up does not grow the table. */
export function sideFrom(n: number, reach: number, s: number): number {
  return Math.max(40, snapped((2 * Math.max(0, Math.abs(n) - reach)) / s, true));
}

const WORDS_DEPTH = 35;
const NAME_DEPTH = 10;

/** Where a zoomed-out item's name sits, in px: below it, or above it when its name, bar and count would cross the bottom wall at floor; at least clear px from its centre, so a colleague's ring stays off them. */
export function wordsAt(it: Item, cy: number, s: number, floor: number, clear = 0): number {
  const e = extent(it);
  const off = Math.max(
    clear,
    it.kind === 'rect' || it.kind === 'head'
      ? (it.l / 2) * s
      : Math.max(e.y, 40) * s * (it.kind === 'row' ? 1 : 0.55),
  );
  const depth = it.kind === 'single' ? NAME_DEPTH : WORDS_DEPTH;
  const below = cy + off + 12;
  if (below + depth <= floor - 2) return below;
  return cy - off - 2 - depth;
}

/** Where a table's name sits from 50%, in px: on the table when it fits there, else below its chairs, or above them when below would cross the bottom wall at floor; past its own colleague's ring, clear px from its centre, as below 50% (#139839). The name is drawn from 10 above to 6 below. */
export function nameAt(it: Item, cy: number, s: number, floor: number, clear = 0): number {
  const round = it.kind === 'round' || it.kind === 'cocktail';
  const bw = (round ? it.d : it.w) * s;
  const bh = (round ? it.d : it.l) * s;
  if (wordsBox(0, 0, it.name, 12, false).w <= bw - 3 && bh >= 15) return cy;
  const off = Math.max(extent(it).y * s, clear + 2);
  const below = cy + off + 10;
  if (below + 6 <= floor - 2) return below;
  return cy - off - 8;
}

/** From 50%, the tables whose name a colleague's ring runs through, its own or a neighbour's: each is drawn on the floor's white, so the ring passes behind its letters and the name stays where it is (#139839). */
export function platedNames(
  items: readonly Item[],
  marks: Readonly<Record<string, Marks>>,
  v: View,
  room: Room,
): Set<string> {
  const detail = detailOf(v.s);
  const plated = new Set<string>();
  if (detail === 'out') return plated;
  const floor = v.oy + room.l * v.s;
  const centre = (it: Item) => ({ x: v.ox + it.x * v.s, y: v.oy + it.y * v.s });
  const rings = new Map<string, Ring>();
  items.forEach((it) => {
    const mark = marks[it.id];
    const deep = stackOn(mark?.rings ?? [], detail).length;
    if (deep === 0) return;
    const c = centre(it);
    rings.set(it.id, ringAt(it, c.x, c.y, ringAbout(it, v.s, detail, mark?.lit === true), deep));
  });
  if (rings.size === 0) return plated;
  items.forEach((it) => {
    if (it.kind === 'single' || it.kind === 'row' || marks[it.id]?.faint === true) return;
    const c = centre(it);
    const y = nameAt(it, c.y, v.s, floor, rings.get(it.id)?.hy ?? 0);
    const box = lettersBox(c.x, y, it.name, 12, false);
    if ([...rings.values()].some((ring) => crosses(ring, box))) plated.add(it.id);
  });
  return plated;
}

export function plateLabels(
  labels: readonly { key: string; plate?: boolean }[],
  plated: ReadonlySet<string>,
): void {
  labels.forEach((l) => {
    if (l.key.endsWith('.name') && plated.has(l.key.slice(0, -'.name'.length))) l.plate = true;
  });
}

export function zoomAbout(view: View, factor: number, cx: number, cy: number): View {
  const s = Math.min(MAX_S, Math.max(MIN_S, view.s * factor));
  const k = s / view.s;
  return { s, ox: cx - (cx - view.ox) * k, oy: cy - (cy - view.oy) * k };
}

/** − and + step through the zoom's stops about the picture's centre. */
export function zoomStep(view: View, up: boolean, w: number, h: number): View {
  const now = pct(view.s);
  const next = up
    ? (ZOOM_STEPS.find((step) => step > now) ?? 400)
    : ([...ZOOM_STEPS].reverse().find((step) => step < now) ?? 25);
  return zoomAbout(view, ((next / 100) * 0.5) / view.s, w / 2, h / 2);
}

export function centreOn(
  p: Point,
  s: number,
  w: number,
  h: number,
  from: { right?: number; bottom?: number } = {},
): View {
  return {
    s,
    ox: (from.right == null ? w / 2 : w - from.right) - p.x * s,
    oy: (from.bottom == null ? h / 2 : h - from.bottom) - p.y * s,
  };
}

export function metres(cm: number): string {
  const v = Math.round(cm) / 100;
  return Number.isInteger(v) ? `${v} m` : `${v.toFixed(2)} m`;
}

export function feetInches(cm: number): string {
  const inches = Math.round(cm / 2.54);
  const feet = Math.floor(inches / 12);
  return `${feet} ft ${inches % 12} in`;
}

export function parseMetres(text: string): number | null {
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*(m)?\s*$/u.exec(text);
  if (m?.[1] == null) return null;
  return Math.round(Number(m[1].replace(',', '.')) * 100);
}

export function parseWhole(text: string): number | null {
  const m = /^\s*(\d+)\s*(cm|°)?\s*$/u.exec(text);
  return m?.[1] == null ? null : Number(m[1]);
}

export function snapped(cm: number, on: boolean): number {
  return on ? Math.round(cm / 10) * 10 : Math.round(cm);
}

export function inside(it: Item, room: Room): boolean {
  const b = bounds(it);
  return it.x - b.x >= 0 && it.y - b.y >= 0 && it.x + b.x <= room.w && it.y + b.y <= room.l;
}

/** The wall stops a drag: the centre is held where the item still fits. */
export function heldInside(it: Item, room: Room): Point {
  const b = bounds(it);
  return {
    x: Math.min(room.w - b.x, Math.max(b.x, it.x)),
    y: Math.min(room.l - b.y, Math.max(b.y, it.y)),
  };
}

export function overlaps(a: Item, b: Item): boolean {
  if (a.id === b.id) return false;
  const ea = bounds(a);
  const eb = bounds(b);
  if (isCircle(a) && isCircle(b)) return Math.hypot(a.x - b.x, a.y - b.y) < ea.x + eb.x;
  return Math.abs(a.x - b.x) < ea.x + eb.x && Math.abs(a.y - b.y) < ea.y + eb.y;
}

export function overlapping(it: Item, items: readonly Item[]): Item[] {
  return items.filter((other) => overlaps(it, other));
}

export const PLACE_CLEAR = 46;
export const SEAT_NAME_ROOM = 160;

interface Span {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function spanAt(it: Item, x: number, y: number, named: boolean): Span {
  const b = bounds(it);
  const name = named && it.kind === 'single' ? SEAT_NAME_ROOM : 0;
  return { x0: x - b.x, y0: y - b.y, x1: x + b.x + name, y1: y + b.y };
}

function apart(a: Span, b: Span, clear: number): boolean {
  return (
    a.x1 + clear <= b.x0 || b.x1 + clear <= a.x0 || a.y1 + clear <= b.y0 || b.y1 + clear <= a.y0
  );
}

export function keepsClear(it: Item, items: readonly Item[], clear = PLACE_CLEAR): boolean {
  const a = spanAt(it, it.x, it.y, true);
  return items.every((o) => o.id === it.id || apart(a, spanAt(o, o.x, o.y, true), clear));
}

function preferred(p: Point): number {
  if (Math.abs(p.y) > Math.abs(p.x)) return p.y > 0 ? 0 : 1;
  return p.x > 0 ? 2 : 3;
}

const RING_STEP = 10;
const CLEAR_REACH = Math.ceil((PLACE_CLEAR + SEAT_NAME_ROOM) / RING_STEP);
const rings: Point[][] = [];

function ringOf(ring: number): Point[] {
  const known = rings[ring];
  if (known != null) return known;
  const tries: Point[] = [];
  for (let dx = -ring; dx <= ring; dx += 1)
    for (let dy = -ring; dy <= ring; dy += 1)
      if (Math.max(Math.abs(dx), Math.abs(dy)) === ring)
        tries.push({ x: dx * RING_STEP, y: dy * RING_STEP });
  tries.sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y) || preferred(a) - preferred(b));
  rings[ring] = tries;
  return tries;
}

/** The nearest spot 46 cm clear of everything, a single seat's name included, below first; else the nearest that only does not overlap. sc-4003, the same rule as the web demo. */
export function nearestFree(it: Item, items: readonly Item[], room: Room, from: Point): Point {
  const others = items.filter((o) => o.id !== it.id);
  const spaces = others.map((o) => spanAt(o, o.x, o.y, true));
  const bodies = others.map((o) => spanAt(o, o.x, o.y, false));
  const b = bounds(it);
  const last = Math.ceil(Math.max(room.w, room.l) / RING_STEP);
  let free: Point | null = null;
  let freeRing = 0;
  for (let ring = 0; ring <= last; ring += 1) {
    if (free != null && ring > freeRing + CLEAR_REACH) return free;
    for (const d of ringOf(ring)) {
      const p = { x: snapped(from.x + d.x, true), y: snapped(from.y + d.y, true) };
      if (p.x < b.x || p.y < b.y || p.x + b.x > room.w || p.y + b.y > room.l) continue;
      const mine = spanAt(it, p.x, p.y, true);
      if (spaces.every((o) => apart(mine, o, PLACE_CLEAR))) return p;
      if (free != null) continue;
      const body = spanAt(it, p.x, p.y, false);
      const placed = { ...it, ...p };
      if (others.every((o, i) => apart(body, bodies[i]!, 0) || !overlaps(placed, o))) {
        free = p;
        freeRing = ring;
      }
    }
  }
  return free ?? from;
}

export function itemAt(items: readonly Item[], p: Point, slop: number): Item | null {
  let best: { it: Item; d: number } | null = null;
  for (const it of items) {
    const local = turn({ x: p.x - it.x, y: p.y - it.y }, -it.rot);
    const e = extent(it);
    const d = isCircle(it)
      ? Math.hypot(local.x, local.y) - e.x
      : Math.max(Math.abs(local.x) - e.x, Math.abs(local.y) - e.y);
    if (d <= slop && (best == null || d < best.d)) best = { it, d };
  }
  return best?.it ?? null;
}

export function chairAt(it: Item, index: number): Point {
  const p = turn(chairPoints(it)[index] ?? { x: 0, y: 0 }, it.rot);
  return { x: it.x + p.x, y: it.y + p.y };
}

export const usable = (it: Item): number => it.chairs.filter((c) => c.state !== 'unusable').length;
export const filled = (it: Item): number =>
  it.chairs.filter((c) => c.state === 'taken' || c.state === 'held').length;
export const free = (it: Item): number => usable(it) - filled(it);
export const takenCount = (chairs: readonly Chair[]): number =>
  chairs.filter((c) => c.state === 'taken').length;

export function sideBySide(it: Item, size: number): number[] | null {
  const n = it.chairs.length;
  const sides = chairSides(it);
  const round = it.kind === 'round' || it.kind === 'cocktail';
  for (let start = 0; start < n; start += 1) {
    const run = Array.from({ length: size }, (_, k) => (round ? (start + k) % n : start + k));
    if (run.some((i) => i >= n)) break;
    if (size > n) break;
    const empty = run.every((i) => it.chairs[i]?.state === 'empty');
    const oneSide = run.every((i) => sides[i] === sides[run[0] ?? 0]);
    if (empty && oneSide) return run;
  }
  return null;
}

export function firstEmpty(it: Item, size: number): number[] {
  return it.chairs
    .map((chair, index) => ({ chair, index }))
    .filter(({ chair }) => chair.state === 'empty')
    .slice(0, size)
    .map(({ index }) => index);
}

const CARD_LINE = 16;

function overlapArea(a: Box, b: Box): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

const ROW_SLACK = 20;

/** An item's room on the iPhone card: its chairs' bounds, or its colleague's ring where that reaches further. */
function cardBody(it: Item, v: View, ring?: Ring): Box {
  const b = bounds(it);
  const hx = Math.max(b.x * v.s, ring?.hx ?? 0);
  const hy = Math.max(b.y * v.s, ring?.hy ?? 0);
  const cx = v.ox + it.x * v.s;
  const cy = v.oy + it.y * v.s;
  return { x: cx - hx, y: cy - hy, w: 2 * hx, h: 2 * hy };
}

/** A name's places about its item's room, in the card's order: below, above (each up to 12 px aside), then right and left. */
function cardSides(name: string, body: Box): Box[][] {
  const w = wordsBox(0, 0, name, 12, false).w;
  const cx = body.x + body.w / 2;
  const cy = body.y + body.h / 2;
  const nudged = (y: number) =>
    [0, 6, -6, 12, -12].map((dx) => ({ x: cx - w / 2 + dx, y, w, h: CARD_LINE }));
  return [
    nudged(body.y + body.h + 1),
    nudged(body.y - 1 - CARD_LINE),
    [
      { x: body.x + body.w + 3, y: cy - CARD_LINE / 2, w, h: CARD_LINE },
      { x: body.x - 3 - w, y: cy - CARD_LINE / 2, w, h: CARD_LINE },
    ],
  ];
}

/** The iPhone room card's words (sc-31783): each item's name alone, the List carrying the counts. From the bottom of the room up, each name goes below its item, else above (either up to 12 px aside), right or left: the first place inside the walls that keeps 8 px off every other item and 2 px off each name already placed, so a name sits nearer its own item than any other, or else the place that covers least. Tables whose centres lie within 20 cm of each other's are a row, and a row's names all go below it, else all above, else on whichever side covers least, so no name reads as the next row's. */
export function cardNames(
  items: readonly Item[],
  v: View,
  room: Room,
  rings: ReadonlyMap<string, Ring> = new Map(),
): { id: string; x: number; y: number }[] {
  const inside: Box = { x: v.ox + 1, y: v.oy + 1, w: room.w * v.s - 2, h: room.l * v.s - 2 };
  const grow = (b: Box, n: number): Box => ({
    x: b.x - n,
    y: b.y - n,
    w: b.w + 2 * n,
    h: b.h + 2 * n,
  });
  const bodies = items.map((it) => cardBody(it, v, rings.get(it.id)));
  const sides = (i: number): Box[][] => {
    const it = items[i];
    const body = bodies[i];
    return it == null || body == null ? [] : cardSides(it.name, body);
  };
  const cost = (i: number, p: Box, placed: readonly Box[]) =>
    p.w * p.h -
    overlapArea(p, inside) +
    [
      ...placed.map((b) => grow(b, 2)),
      ...bodies.filter((_, j) => j !== i).map((b) => grow(b, 8)),
    ].reduce((n, b) => n + overlapArea(p, b), 0);
  const settle = (row: readonly number[], places: (i: number) => Box[], placed: readonly Box[]) =>
    row.reduce<{ boxes: Box[]; cost: number }>(
      (sum, i) => {
        const now = [...placed, ...sum.boxes];
        const best = places(i).reduce((a, b) => (cost(i, b, now) < cost(i, a, now) ? b : a));
        return { boxes: [...sum.boxes, best], cost: sum.cost + cost(i, best, now) };
      },
      { boxes: [], cost: 0 },
    );
  const table = (it: Item | undefined) => it != null && it.kind !== 'row' && it.kind !== 'single';
  const rows: number[][] = [];
  items
    .map((_, i) => i)
    .sort((a, b) => (items[b]?.y ?? 0) - (items[a]?.y ?? 0))
    .forEach((i) => {
      const it = items[i];
      const row = table(it)
        ? rows.find((r) => {
            const first = items[r[0] ?? -1];
            return table(first) && Math.abs((first?.y ?? 0) - (it?.y ?? 0)) <= ROW_SLACK;
          })
        : undefined;
      if (row == null) rows.push([i]);
      else row.push(i);
    });
  const placed: Box[] = [];
  const names = new Map<string, Point>();
  rows.forEach((row) => {
    const tries =
      row.length === 1
        ? [settle(row, (i) => sides(i).flat(), placed)]
        : [0, 1].map((side) => settle(row, (i) => sides(i)[side] ?? [], placed));
    const pick =
      tries.find((t) => t.cost === 0) ?? tries.reduce((a, b) => (b.cost < a.cost ? b : a));
    row.forEach((i, k) => {
      const it = items[i];
      const best = pick.boxes[k];
      if (it == null || best == null) return;
      placed.push(best);
      names.set(it.id, { x: best.x + best.w / 2, y: best.y + best.h / 2 });
    });
  });
  return items.flatMap((it) => {
    const at = names.get(it.id);
    return at == null ? [] : [{ id: it.id, ...at }];
  });
}
