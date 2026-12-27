import {
  type Box,
  type Chip,
  type Fit,
  type Solid,
  PLAN_FOOT,
  PRINTABLE,
  TOP,
  crosses,
  cuts,
  furnitureOf,
  chipBox,
  grown,
  hits,
  labelsOf,
  overrun,
  printLayout,
  rightOf,
  segmentsOf,
  textWidth,
} from './printFeatures.ts';
import {
  type LineRoom,
  type Part,
  type Segment,
  Spatial,
  boxOfSegment,
  dotOf,
  partsOf,
  routeOne,
  solidBox,
} from './printLines.ts';
import {
  type Item,
  type Plan,
  type Point,
  SW,
  filled,
  isTable,
  readingOrder,
  turn,
  usable,
} from './seating.ts';

/** sc-111738: nothing on the sheet under 7 pt (AC, close to EU 1169/2011 Annex IV's 1.2 mm x-height). */
export const LEAST_PT = 7;
export const KEY_SIZES = [8, 7.5, 7] as const;
const REF_SIZES = [10, 9, 8, 7] as const;
export const PLAN_LEFT = 36;
export const KEY_RIGHT = 36;
export const KEY_GAP = 12;
export const KEY_FOOT = 60;
export const KEY_HEAD_PT = 9;
export const KEY_LEGEND_RIGHT = 320;
const COL_GAP = 6;
const CELL_GAP = 3;
/** textWidth runs up to 6% under Instrument Sans 500 on lowercase words ("bridesmaids" 5.36 em against 5.71). */
const NAME_ROOM = 1.06;
const NAME_MOST = 6;
const CAP = 0.72;
const BEARINGS = 0.06;
const BOLD = 1.04;
/** On a keyed sheet a table's outline is 1 pt, a chair's weight; a reference keeps 0.3 pt of white inside it. */
export const KEYED_LINE = 1;
const STROKE = KEYED_LINE / 2;
const CLEAR = 0.3;

/** A label's box keeps 7 pt above and below its 12 pt line; this much of it is leading, not ink, and may meet a chair (sc-5032's own sample does, by 2.7 pt). */
export const LEADING_SLACK = 3;

/** sc-5032's names and counts can't all sit clear: two overlap, one's ink covers a table, row or seat, or one runs off the paper. */
export function crowdedAt(plan: Plan, fit: Fit): boolean {
  const labels = labelsOf(plan, fit).map((label) => label.box);
  const solids = furnitureOf(plan, fit);

  return labels.some(
    (box, at) =>
      box.x0 < PRINTABLE ||
      box.x1 > fit.w - PRINTABLE ||
      labels.some((other, next) => next > at && crosses(box, other)) ||
      solids.some((solid) =>
        hits({ ...box, y0: box.y0 + LEADING_SLACK, y1: box.y1 - LEADING_SLACK }, solid),
      ),
  );
}

function ownName(item: Item): string {
  return (item.kind === 'row' ? (item.label ?? item.name) : item.name).trim();
}

const MARK_MOST = textWidth('888', LEAST_PT);

function short(text: string): boolean {
  return text !== '' && !/\s/u.test(text) && textWidth(text, LEAST_PT) <= MARK_MOST + 1e-9;
}

export function markOrder(plan: Plan): Item[] {
  return [
    ...readingOrder(plan.items.filter(isTable)),
    ...readingOrder(plan.items.filter((item) => item.kind === 'row')),
    ...readingOrder(plan.items.filter((item) => item.kind === 'single')),
  ];
}

const BY_NAME = new Intl.Collator('en', { numeric: true });

/** sc-111738's rule (AC bullet 4): its own name where it fits the reference's place, three digits wide at 7 pt; else the number its name ends with, unless another item's name or reference; else the lowest number from 1 that is neither. Ties go in the order the names sort. */
export function referencesOf(plan: Plan): Map<string, string> {
  const sorted = [...plan.items].sort((a, b) => BY_NAME.compare(a.name.trim(), b.name.trim()));
  const names = new Set(plan.items.flatMap((item) => [item.name.trim(), ownName(item)]));
  const refs = new Map<string, string>();
  const given = new Set<string>();
  const give = (item: Item, text: string) => {
    refs.set(item.id, text);
    given.add(text);
  };

  for (const item of sorted) if (short(ownName(item))) give(item, ownName(item));
  for (const item of sorted) {
    const number = /(\d+)$/u.exec(item.name.trim())?.[1];

    if (refs.has(item.id) || number == null) continue;
    if (short(number) && !names.has(number) && !given.has(number)) give(item, number);
  }
  let next = 1;

  for (const item of sorted) {
    if (refs.has(item.id)) continue;
    while (names.has(String(next)) || given.has(String(next))) next += 1;
    give(item, String(next));
  }
  return refs;
}

export interface Ref {
  id: string;
  text: string;
  x: number;
  y: number;
  px: number;
  box: Box;
  inside: boolean;
  fits: boolean;
  leader: Point[] | null;
}

function inkWidth(text: string, px: number): number {
  return textWidth(text, px) - BEARINGS * px;
}

/** sc-158577: two references whose heights overlap keep half the reference size apart, so "1" beside "3" never reads as "13"; one wholly above or below another keeps 1 pt. */
export function tooNear(box: Box, other: Box, px: number): boolean {
  const share = box.y0 < other.y1 && other.y0 < box.y1;

  return share && Math.max(other.x0 - box.x1, box.x0 - other.x1) < px / 2;
}

function refBox(x: number, y: number, text: string, px: number): Box {
  const w = textWidth(text, px) / 2;
  const h = (px * CAP) / 2;

  return { x0: x - w, y0: y - h, x1: x + w, y1: y + h };
}

export function topHolds(item: Item, fit: Fit, text: string, px: number): boolean {
  const w = inkWidth(text, px) / 2;
  const h = (px * CAP) / 2;

  if (item.kind === 'round' || item.kind === 'cocktail')
    return Math.hypot(w, h) <= ((item.d ?? 180) / 2) * fit.s - STROKE - CLEAR;
  if (item.kind !== 'rect' && item.kind !== 'head') return false;
  const ex = ((item.w ?? 180) / 2) * fit.s - STROKE - CLEAR;
  const ey = ((item.l ?? 76) / 2) * fit.s - STROKE - CLEAR;

  return (
    [
      [-w, -h],
      [w, -h],
      [w, h],
      [-w, h],
    ] as Point[]
  ).every((corner) => {
    const [lx, ly] = turn(corner, -item.rot);

    return Math.abs(lx) <= ex && Math.abs(ly) <= ey;
  });
}

export function refSize(plan: Plan, fit: Fit, refs: ReadonlyMap<string, string>): number {
  const tables = plan.items.filter(
    (item) => isTable(item) && topHolds(item, fit, refs.get(item.id) ?? '', LEAST_PT),
  );

  if (tables.length === 0) return LEAST_PT;
  return (
    REF_SIZES.find((px) =>
      tables.every((item) => topHolds(item, fit, refs.get(item.id) ?? '', px)),
    ) ?? LEAST_PT
  );
}

function outsideIn(plan: Plan, fit: Fit, parts: readonly Part[], inside: readonly Ref[]): Item[] {
  const near = new Spatial<Part>();
  const order = markOrder(plan).filter((item) => inside.every((one) => one.id !== item.id));

  for (const part of parts) near.add(part.box, part);
  const crowd = new Map(
    order.map((item) => {
      const [x, y] = dotOf(item, fit);
      const reach = { x0: x - 24, y0: y - 24, x1: x + 24, y1: y + 24 };

      return [item.id, [...near.near(reach)].filter((part) => part.owner !== item.id).length];
    }),
  );

  return order
    .map((item, at) => ({ item, at }))
    .sort((a, b) => crowd.get(a.item.id)! - crowd.get(b.item.id)! || a.at - b.at)
    .map(({ item }) => item);
}

/** sc-149337: on a part's page, a reference on its table's top counts only when it sits wholly inside `within`; a table on a cut is labelled beside it instead. */
function onTops(
  plan: Plan,
  fit: Fit,
  refs: ReadonlyMap<string, string>,
  px: number,
  within: Box | null,
): Ref[] {
  const tops: Box[] = [];

  return markOrder(plan).flatMap((item) => {
    const text = refs.get(item.id) ?? '';
    const cx = fit.ox + item.x * fit.s;
    const cy = fit.oy + item.y * fit.s;
    const box = refBox(cx, cy, text, px);
    const kept =
      (within == null ||
        (box.x0 >= within.x0 &&
          box.x1 <= within.x1 &&
          box.y0 >= within.y0 &&
          box.y1 <= within.y1)) &&
      tops.every((other) => !tooNear(box, other, px));

    const on = isTable(item) && kept && topHolds(item, fit, text, px);

    if (on) tops.push(box);
    return on
      ? [
          {
            id: item.id,
            text,
            x: cx,
            y: cy,
            px,
            box,
            inside: true,
            fits: true,
            leader: null,
          },
        ]
      : [];
  });
}

/** sc-124567: on a part's page, only the part's own items carry references, each kept inside `within`, while every item drawn on the page stays in the way of their lines. */
export interface RefScope {
  own: ReadonlySet<string>;
  within: Box;
}

export function placeRefs(
  plan: Plan,
  fit: Fit,
  refs: ReadonlyMap<string, string>,
  chips: readonly Chip[],
  firstMiss = false,
  scope: RefScope | null = null,
): Ref[] {
  const mine =
    scope == null ? plan : { ...plan, items: plan.items.filter((item) => scope.own.has(item.id)) };
  const px = refSize(mine, fit, refs);
  const room = plan.room!;
  const inside = onTops(mine, fit, refs, px, scope?.within ?? null);
  const placed: Ref[] = [];
  const parts = partsOf(plan, fit);
  const taken = new Spatial<Box>();
  const lines = new Spatial<Segment>();
  const furniture = new Spatial<Solid>();
  const foot = fit.oy + room.l * fit.s + 12;
  const lineRoom: LineRoom = {
    parts,
    chips,
    placed: inside.map((one) => ({ box: one.box, leader: null })),
  };
  const addLines = (leader: readonly Point[] | null) => {
    for (const segment of segmentsOf(leader)) lines.add(boxOfSegment(segment, 0), segment);
  };

  const refBoxes = new Spatial<Box>();

  for (const solid of furnitureOf(plan, fit)) furniture.add(solidBox(solid), solid);
  for (const one of inside) {
    taken.add(one.box, one.box);
    refBoxes.add(one.box, one.box);
  }
  for (const one of chips) {
    const box = grown(chipBox(one.x, one.y, one.w, one.h), 1);

    taken.add(box, box);
    addLines(one.leader);
  }
  const free = (box: Box) => {
    const wide = grown(box, 1);

    return (
      (scope == null ||
        (box.x0 >= scope.within.x0 &&
          box.x1 <= scope.within.x1 &&
          box.y0 >= scope.within.y0 &&
          box.y1 <= scope.within.y1)) &&
      box.x0 >= PRINTABLE &&
      box.x1 <= rightOf(fit) &&
      box.y0 >= TOP &&
      box.y1 <= foot &&
      [...furniture.near(wide)].every((solid) => !hits(wide, solid)) &&
      [...taken.near(wide)].every((one) => !crosses(wide, one)) &&
      [...refBoxes.near(grown(box, px / 2))].every((one) => !tooNear(box, one, px)) &&
      [...lines.near(wide)].every((segment) => !cuts(segment, wide))
    );
  };

  for (const item of outsideIn(mine, fit, parts, inside)) {
    const text = refs.get(item.id) ?? '';
    const dot = dotOf(item, fit);
    const route = routeOne(dot, textWidth(text, px), px * CAP, item.id, lineRoom, free);
    const box = route?.box ?? refBox(dot[0], dot[1] + 12, text, px);
    const one: Ref = {
      id: item.id,
      text,
      x: (box.x0 + box.x1) / 2,
      y: (box.y0 + box.y1) / 2,
      px,
      box,
      inside: false,
      fits: route != null,
      leader: route?.leader ?? [[box.x0, box.y0], dot],
    };

    placed.push(one);
    if (firstMiss && route == null) break;
    lineRoom.placed.push({ box: one.box, leader: one.leader });
    taken.add(one.box, one.box);
    refBoxes.add(one.box, one.box);
    addLines(one.leader);
  }
  return [...inside, ...placed];
}

interface Piece {
  text: string;
  spaced: boolean;
}

function nameWidth(text: string, px: number): number {
  return textWidth(text, px) * NAME_ROOM;
}

function piecesOf(word: string, most: number, px: number): string[] {
  if (nameWidth(word, px) <= most) return [word];
  const parts = word.split(/(?<=-)/u);

  if (parts.length > 1) return parts.flatMap((part) => piecesOf(part, most, px));
  const out: string[] = [''];

  for (const one of word) {
    const last = out.at(-1)!;

    if (last !== '' && nameWidth(last + one, px) > most) out.push(one);
    else out[out.length - 1] = last + one;
  }
  return out;
}

/** A name as typed, broken only at its spaces, then after a hyphen, then (a word wider than the column) inside the word; never cut or shrunk. Each line keeps the space it broke at, so the lines read back as the name. */
export function wrapWhole(text: string, most: number, px: number): string[] {
  const pieces: Piece[] = text.split(' ').flatMap((word, at) =>
    piecesOf(word, most, px).map((part, index) => ({
      text: part,
      spaced: at > 0 && index === 0,
    })),
  );
  const lines: string[] = [];

  for (const piece of pieces) {
    const last = lines.at(-1);
    const joined = `${last ?? ''}${piece.spaced ? ' ' : ''}${piece.text}`;

    if (last != null && nameWidth(joined.trimEnd(), px) <= most) lines[lines.length - 1] = joined;
    else if (last != null) {
      if (piece.spaced) lines[lines.length - 1] = `${last} `;
      lines.push(piece.text);
    } else lines.push(piece.text);
  }
  return lines;
}

export interface KeyRow {
  id: string;
  ref: string;
  lines: string[];
  count: string;
  x: number;
  y: number;
  box: Box;
}

export interface KeyGroup {
  text: string;
  x: number;
  y: number;
}

export interface Key {
  px: number;
  lead: number;
  x0: number;
  y0: number;
  w: number;
  h: number;
  refW: number;
  nameW: number;
  countW: number;
  colW: number;
  cols: number;
  heading: { text: string; x: number; y: number };
  columns: { text: readonly string[]; x: number; y: number };
  groups: KeyGroup[];
  rows: KeyRow[];
  fits: boolean;
}

export function keyOf(
  plan: Plan,
  refs: ReadonlyMap<string, string>,
  px: number,
  size: readonly [number, number],
  from = TOP,
): Key {
  const lead = px * 1.25;
  const [w, h] = size;
  const items = markOrder(plan);
  const most = NAME_MOST * px;
  const words = items.flatMap((item) => item.name.trim().split(/ |(?<=-)/u));
  const nameW = Math.min(
    most,
    Math.max(
      ...items.map((item) => nameWidth(item.name.trim(), px)).filter((one) => one <= most),
      ...words.map((word) => nameWidth(word, px)),
    ),
  );
  const refW = Math.max(...items.map((item) => textWidth(refs.get(item.id) ?? '', px) * BOLD));
  const count = (item: Item) => `${filled(item)}/${usable(item)}`;
  const countW = Math.max(...items.map((item) => textWidth(count(item), px)));
  const colW = refW + CELL_GAP + nameW + CELL_GAP + countW;
  const sections = plan.sections.filter((section) => items.some((item) => item.sec === section.id));
  const groups =
    sections.length === 0
      ? [{ text: null, items }]
      : [
          ...sections.map((section) => ({
            text: section.name,
            items: items.filter((item) => item.sec === section.id),
          })),
          { text: SW.noSection, items: items.filter((item) => item.sec == null) },
        ].filter((group) => group.items.length > 0);
  const top = from + KEY_HEAD_PT * 1.3 + LEAST_PT * 1.3 + 6;
  const foot = h - KEY_FOOT;
  const placedRows: Omit<KeyRow, 'x' | 'box'>[] = [];
  const placedGroups: Omit<KeyGroup, 'x'>[] = [];
  const colOf = new Map<object, number>();
  let col = 0;
  let y = top;

  for (const group of groups) {
    const rows = [...group.items]
      .sort((a, b) => BY_NAME.compare(refs.get(a.id) ?? '', refs.get(b.id) ?? ''))
      .map((item) => {
        const ref = refs.get(item.id) ?? '';

        return {
          id: item.id,
          ref,
          lines: wrapWhole(item.name.trim(), nameW, px),
          count: count(item),
        };
      });

    rows.forEach((row, at) => {
      const tall = Math.max(1, row.lines.length) * lead;
      const head = at === 0 && group.text != null ? lead * 1.4 : 0;

      if (y + head + tall > foot && y > top) {
        col += 1;
        y = top;
      }
      if (head > 0) {
        const one = { text: group.text!, y: y + lead / 2 };

        placedGroups.push(one);
        colOf.set(one, col);
        y += head;
      }
      const one = { ...row, y: y + lead / 2 };

      placedRows.push(one);
      colOf.set(one, col);
      y += tall;
    });
  }
  const cols = col + 1;
  const width = Math.max(
    cols * colW + (cols - 1) * COL_GAP,
    textWidth(SW.keyHeading, KEY_HEAD_PT) * BOLD,
  );
  const x0 = w - KEY_RIGHT - width;
  const xOf = (one: object) => x0 + colOf.get(one)! * (colW + COL_GAP);
  const rows = placedRows.map((row) => {
    const x = xOf(row);
    const tall = Math.max(1, row.lines.length) * lead;

    return {
      ...row,
      x,
      box: { x0: x, y0: row.y - lead / 2, x1: x + colW, y1: row.y - lead / 2 + tall },
    };
  });

  return {
    px,
    lead,
    x0,
    y0: from,
    w: width,
    h: foot - from,
    refW,
    nameW,
    countW,
    colW,
    cols,
    heading: { text: SW.keyHeading, x: x0, y: from + (KEY_HEAD_PT * 1.3) / 2 },
    columns: {
      text: [SW.keyOnPlan, SW.keyName, SW.keySeated],
      x: x0,
      y: from + KEY_HEAD_PT * 1.3 + (LEAST_PT * 1.3) / 2,
    },
    groups: placedGroups.map((group) => ({ ...group, x: xOf(group) })),
    rows,
    fits: rows.every((row) => row.box.y1 <= foot + 1e-6),
  };
}

export function keyedFit(plan: Plan, size: readonly [number, number], key: Key): Fit {
  const room = plan.room!;
  const [w, h] = size;
  const x1 = key.x0 - KEY_GAP;
  const s = Math.min((x1 - PLAN_LEFT) / room.w, (h - TOP - PLAN_FOOT) / room.l);
  const mid = (PLAN_LEFT + x1) / 2;

  return { s, ox: mid - (room.w * s) / 2, oy: TOP, w, h, mid, right: key.x0 - KEY_GAP / 2 };
}

function keptClear(plan: Plan, fit: Fit, marks: ReadonlyMap<string, string>): Box[] {
  const inside = onTops(plan, fit, marks, refSize(plan, fit, marks), null);

  return [
    ...inside.map((ref) => ref.box),
    ...markOrder(plan)
      .filter((item) => inside.every((one) => one.id !== item.id))
      .map((item) => {
        const [x, y] = dotOf(item, fit);

        return { x0: x - 3, y0: y - 3, x1: x + 3, y1: y + 3 };
      }),
  ];
}

export interface SheetLayout {
  fit: Fit;
  chips: Chip[];
  refs: Ref[] | null;
  key: Key | null;
}

/** sc-111738's bullet 6: a keyed sheet is not made when its key does not fit, a reference finds no place, or a feature's name finds no place beside its feature, in a side margin or in either band ('Decided, 3 Dec (a feature's name with no place)'); a sheet that is not keyed is never refused. */
export function refused(layout: SheetLayout): boolean {
  if (layout.key == null || layout.refs == null) return false;
  const { fit } = layout;

  return (
    !layout.key.fits ||
    layout.refs.some((ref) => !ref.fits) ||
    layout.chips.some((chip) => !chip.fits) ||
    overrun(layout.chips, fit) > 0
  );
}

export interface KeyTry {
  layout: SheetLayout;
  misses: number;
  inside: number;
}

/** References with no line and feature names with no place on a keyed sheet: the key's size is the one that leaves the fewest (PM #126265, point 2). */
export function unplaced(refs: readonly Ref[], chips: readonly Chip[]): number {
  return refs.filter((ref) => !ref.fits).length + chips.filter((chip) => !chip.fits).length;
}

/** Of two key sizes, tried largest first, the one sheetLayout keeps: the later only when its key fits and it leaves fewer unplaced, or as few and more tables' references on their tops. */
export function keyChoice(best: KeyTry | null, next: KeyTry): KeyTry {
  if (best == null) return next;
  const better =
    next.misses < best.misses || (next.misses === best.misses && next.inside > best.inside);

  return next.layout.key!.fits && better ? next : best;
}

/** A key size that places everything and leaves every table's reference on its top: no smaller one is tried. */
export function settled(tried: KeyTry, tables: number): boolean {
  return tried.layout.key!.fits && tried.misses === 0 && tried.inside === tables;
}

/** sc-5032's sheet when every name and count sits clear; else every table, row and seat carries its reference (a plan whose references cannot all find a line drops into the height it leaves free, so its top row's can print above it) and the key sits beside the plan, at the largest of 8, 7.5 and 7 pt that gives every reference off its top a line and every feature's name a place, and leaves every table's reference on its own top; else the one that leaves the fewest references and feature names with no place, then leaves the most on their tops. */
export function sheetLayout(plan: Plan, size: readonly [number, number]): SheetLayout {
  const plain = printLayout(plan, size);

  if (!crowdedAt(plan, plain.fit)) return { ...plain, refs: null, key: null };
  const marks = referencesOf(plan);
  const tables = plan.items.filter(isTable);
  let best: KeyTry | null = null;

  for (const px of KEY_SIZES) {
    const key = keyOf(plan, marks, px, size);
    const start = keyedFit(plan, size, key);
    const could = tables.filter((item) =>
      topHolds(item, start, marks.get(item.id) ?? '', LEAST_PT),
    ).length;

    if (best != null && (!key.fits || (best.misses === 0 && could <= best.inside))) continue;
    let { fit, chips } = printLayout(plan, size, start, (one) => keptClear(plan, one, marks));
    let refs = placeRefs(plan, fit, marks, chips, true);
    const slack = size[1] - PLAN_FOOT - (fit.oy + plan.room!.l * fit.s);
    const missed = (some: readonly Ref[]) => some.filter((ref) => !ref.fits).length;

    if (missed(refs) > 0 && slack > 1) {
      const lower = printLayout(plan, size, { ...start, oy: fit.oy + slack }, (one) =>
        keptClear(plan, one, marks),
      );
      const moved = placeRefs(plan, lower.fit, marks, lower.chips);

      if (missed(moved) === 0) ({ fit, chips, refs } = { ...lower, refs: moved });
      else {
        refs = placeRefs(plan, fit, marks, chips);
        if (missed(moved) < missed(refs)) ({ fit, chips, refs } = { ...lower, refs: moved });
      }
    } else if (missed(refs) > 0) refs = placeRefs(plan, fit, marks, chips);
    const inside = tables.filter((item) =>
      refs.some((ref) => ref.id === item.id && ref.inside),
    ).length;

    const tried = { layout: { fit, chips, refs, key }, misses: unplaced(refs, chips), inside };

    best = keyChoice(best, tried);
    if (settled(tried, tables.length)) break;
  }
  return best!.layout;
}
