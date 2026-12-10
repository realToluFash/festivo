export type Box = { x0: number; y0: number; x1: number; y1: number };

/** Where one pill is drawn: its initials' left edge and middle, as Pill takes them. */
export type Anchor = { x: number; y: number };

export const PILL_W = 30;
export const PILL_H = 22;
/** A pill further out sits one pill higher, or lower, than the one inside it: its height and a 2 px gap. */
export const PILL_STEP = PILL_H + 2;

/** The places of a ring's six, at its bottom left and bottom right, from which a stack grows down, away from its item (sc-140932). */
const GROWS_DOWN = [2, 3];

export function pillBox(at: Anchor): Box {
  return { x0: at.x - 4, y0: at.y - PILL_H / 2, x1: at.x - 4 + PILL_W, y1: at.y + PILL_H / 2 };
}

/** A round ring's six places for its pill, of radius r about (cx, cy): top left, top right, bottom left, bottom right, right, left. */
export function roundPlaces(cx: number, cy: number, r: number): Anchor[] {
  const d = r * 0.72;
  const across = PILL_W - 8;

  return [
    { x: cx - d, y: cy - d },
    { x: cx + d - across, y: cy - d },
    { x: cx - d, y: cy + d },
    { x: cx + d - across, y: cy + d },
    { x: cx + r - across / 2, y: cy },
    { x: cx - r - across / 2, y: cy },
  ];
}

/** A square ring's six places, gw and gh out from (cx, cy), turned with its item by rot degrees. */
export function squarePlaces(
  cx: number,
  cy: number,
  gw: number,
  gh: number,
  rot: number,
): Anchor[] {
  const rad = (rot * Math.PI) / 180;
  const at = (x: number, y: number): [number, number] => [
    cx + x * Math.cos(rad) - y * Math.sin(rad),
    cy + x * Math.sin(rad) + y * Math.cos(rad),
  ];
  const across = PILL_W - 8;
  const [tlx, tly] = at(-gw, -gh);
  const [trx, try_] = at(gw, -gh);
  const [blx, bly] = at(-gw, gh);
  const [brx, bry] = at(gw, gh);
  const [rx, ry] = at(gw, 0);
  const [lx, ly] = at(-gw, 0);

  return [
    { x: tlx, y: tly },
    { x: trx - across, y: try_ },
    { x: blx, y: bly },
    { x: brx - across, y: bry },
    { x: rx - across / 2, y: ry },
    { x: lx - across / 2, y: ly },
  ];
}

/** Where each pill of one stack sits at place i, the innermost ring first: at its own ring's place, or one pill further out than the pill inside it, up from a top or side place and down from a bottom one (sc-140932). */
export function stackPlaces(stack: readonly (readonly Anchor[])[], i: number): Anchor[] {
  const down = GROWS_DOWN.includes(i);
  const placed: Anchor[] = [];

  stack.forEach((places) => {
    const p = places[i];

    if (p == null) return;
    const inside = placed[placed.length - 1];

    placed.push(
      inside == null
        ? p
        : {
            x: p.x,
            y: down ? Math.max(p.y, inside.y + PILL_STEP) : Math.min(p.y, inside.y - PILL_STEP),
          },
    );
  });
  return placed;
}

function overlap(a: Box, b: Box): number {
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);

  return w > 0 && h > 0 ? w * h : 0;
}

/** Which of the six places one stack takes: the first where every pill is on the canvas and none covers a word, a pill or a tool; else the one that leaves least of it off the canvas or under a tool, then the one that covers least of the words and pills (sc-146691, as sc-140932 on a tablet). */
export function clearStack(
  stack: readonly (readonly Anchor[])[],
  canvas: Box,
  tools: readonly Box[],
  words: readonly Box[],
): number {
  const boxes = (i: number) => stackPlaces(stack, i).map(pillBox);
  const lost = (i: number) =>
    boxes(i).reduce(
      (n, p) =>
        n + PILL_W * PILL_H - overlap(p, canvas) + tools.reduce((t, b) => t + overlap(p, b), 0),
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
