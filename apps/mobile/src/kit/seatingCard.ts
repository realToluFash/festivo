import type { FloorBox } from '@soirely/domain';

/** What the room card knows of an item to place its name: the floor it takes, in cm, whether it is a table, and the px box a colleague's ring about it reaches, which its name keeps outside. */
export interface CardItem {
  id: string;
  name: string;
  yCm: number;
  box: FloorBox;
  table: boolean;
  ring?: Box;
}

export interface CardView {
  s: number;
  ox: number;
  oy: number;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const CARD_NAME_SIZE = 12;
const CARD_LINE = 16;
const ROW_SLACK = 20;
const TIE = 1e-6;

export function nameWidth(name: string): number {
  return name.length * CARD_NAME_SIZE * 0.56;
}

export function overlapArea(a: Box, b: Box): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);

  return w > 0 && h > 0 ? w * h : 0;
}

function union(a: Box, b: Box): Box {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);

  return {
    x,
    y,
    w: Math.max(a.x + a.w, b.x + b.w) - x,
    h: Math.max(a.y + a.h, b.y + b.h) - y,
  };
}

/** The places, of each ring's six, at its bottom left and bottom right, where a stack grows down, away from its item (sc-140932, #144101). */
const GROWS_DOWN = [2, 3];

/** Where each pill of one stack sits at place `i`: at its own ring's place, or a pill further out where that would bring it within 2 px of the pill inside it, so no pill covers another. A stack grows away from its item: up from a top or side place, down from a bottom one (sc-140932). */
export function stackPlaces(
  stack: readonly (readonly { x: number; y: number }[])[],
  i: number,
  h: number,
): { x: number; y: number }[] {
  const down = GROWS_DOWN.includes(i);
  const placed: { x: number; y: number }[] = [];
  for (const places of stack) {
    const p = places[i];
    if (p == null) continue;
    const inside = placed[placed.length - 1];
    placed.push(
      inside == null
        ? p
        : {
            x: p.x,
            y: down ? Math.max(p.y, inside.y + h + 2) : Math.min(p.y, inside.y - h - 2),
          },
    );
  }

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

/** Which place one stack of pills takes together: the first where every pill is on the canvas and none covers a word, else the one that leaves least of it off the canvas, then covers least. Nothing is reserved about the room for a stack, and no pill is cut by the canvas's edge (sc-140932, #144101). */
export function clearStack(
  stack: readonly (readonly { x: number; y: number }[])[],
  w: number,
  h: number,
  words: readonly Box[],
  canvas: Box | null = null,
): number {
  const at = (i: number) => stackPlaces(stack, i, h).map((p) => ({ ...p, w, h }));
  const covered = (i: number) =>
    at(i).reduce((n, p) => n + words.reduce((t, b) => t + overlapArea(p, b), 0), 0);
  const off = (i: number) =>
    canvas == null ? 0 : at(i).reduce((n, p) => n + offCanvas(p, canvas), 0);
  let best = 0;
  for (let i = 0; i < (stack[0]?.length ?? 0); i += 1) {
    if (off(i) === 0 && covered(i) === 0) return i;
    if (off(i) < off(best) || (off(i) === off(best) && covered(i) < covered(best))) best = i;
  }

  return best;
}

function grow(b: Box, n: number): Box {
  return { x: b.x - n, y: b.y - n, w: b.w + 2 * n, h: b.h + 2 * n };
}

/** An item's room on the phone's card, in px: the floor it takes, reaching to its colleague's ring where that reaches further. */
function cardBody(box: FloorBox, v: CardView, ring?: Box): Box {
  const body = {
    x: v.ox + box.x0 * v.s,
    y: v.oy + box.y0 * v.s,
    w: (box.x1 - box.x0) * v.s,
    h: (box.y1 - box.y0) * v.s,
  };

  return ring == null ? body : union(body, ring);
}

/** A name's places about its item's room, in the card's order: below, above (each up to 12 px aside), then right and left. */
export function cardSides(name: string, body: Box): Box[][] {
  const w = nameWidth(name);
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

/** Each item's name on the phone's room card, as the demo's card places them (sc-4027): from the bottom of the room up, below its item, else above (either up to 12 px aside), right or left, the first place inside the walls that keeps 8 px off every other item and 2 px off each name already placed, else the place that covers least. Tables whose centres lie within 20 cm of each other's are a row, whose names all go below it, else all above, else on whichever side covers least. */
export function cardNames(
  items: readonly CardItem[],
  v: CardView,
  room: { widthCm: number; lengthCm: number },
): { id: string; x: number; y: number }[] {
  const inside: Box = {
    x: v.ox + 1,
    y: v.oy + 1,
    w: room.widthCm * v.s - 2,
    h: room.lengthCm * v.s - 2,
  };
  const bodies = items.map(({ box, ring }) => cardBody(box, v, ring));
  const sides = (i: number): Box[][] => {
    const item = items[i];
    const body = bodies[i];

    return item == null || body == null ? [] : cardSides(item.name, body);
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
        const best = places(i).reduce((a, b) => (cost(i, b, now) < cost(i, a, now) - TIE ? b : a));

        return { boxes: [...sum.boxes, best], cost: sum.cost + cost(i, best, now) };
      },
      { boxes: [], cost: 0 },
    );
  const rows: number[][] = [];

  items
    .map((_, i) => i)
    .sort((a, b) => (items[b]?.yCm ?? 0) - (items[a]?.yCm ?? 0))
    .forEach((i) => {
      const item = items[i];
      const row =
        item?.table === true
          ? rows.find((r) => {
              const first = items[r[0] ?? -1];

              return first?.table === true && Math.abs(first.yCm - item.yCm) <= ROW_SLACK;
            })
          : undefined;

      if (row == null) rows.push([i]);
      else row.push(i);
    });

  const placed: Box[] = [];
  const names = new Map<string, { x: number; y: number }>();

  rows.forEach((row) => {
    const tries =
      row.length === 1
        ? [settle(row, (i) => sides(i).flat(), placed)]
        : [0, 1].map((side) => settle(row, (i) => sides(i)[side] ?? [], placed));
    const pick =
      tries.find((t) => t.cost < TIE) ?? tries.reduce((a, b) => (b.cost < a.cost - TIE ? b : a));

    row.forEach((i, k) => {
      const item = items[i];
      const best = pick.boxes[k];
      if (item == null || best == null) return;
      placed.push(best);
      names.set(item.id, { x: best.x + best.w / 2, y: best.y + best.h / 2 });
    });
  });

  return items.flatMap((item) => {
    const at = names.get(item.id);

    return at == null ? [] : [{ id: item.id, ...at }];
  });
}
