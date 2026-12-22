import { APART, within as near } from './printMarginLine.ts';
import {
  type Box,
  type Chip,
  type Fit,
  type Solid,
  RINGS,
  PLAN_FOOT,
  PRINTABLE,
  besideClear,
  besideFeature,
  chipBox,
  crosses,
  cuts,
  dotsOn,
  featureBox,
  furnitureOf,
  gapTo,
  grown,
  hits,
  inward,
  meets,
  onFeature,
  rightOf,
  segmentsOf,
  sized,
  spacesOf,
} from './printFeatures.ts';
import type { Ref } from './printKey.ts';
import { type Feature, boxOf, corners } from './roomFeatures.ts';
import { type Item, type Plan, type Point, CHAIR_R } from './seating.ts';

type Segment = readonly [Point, Point];

/** What a part page knows when its features' names are placed: its references are already settled. */
export interface PartScene {
  plan: Plan;
  fit: Fit;
  cell: Box;
  part: Box;
  frame: Box;
  own: readonly Item[];
  grey: readonly Item[];
  refs: readonly Ref[];
  keyPlan: Box;
  matchNames: readonly Box[];
  scale: Box;
  top: number;
  size: readonly [number, number];
}

const CROSS_CM = 0.5;
const OFF_STEP = 4;
const OFF_MOST = 600;

function overlap(a: Box, b: Box): Box | null {
  const box = {
    x0: Math.max(a.x0, b.x0),
    y0: Math.max(a.y0, b.y0),
    x1: Math.min(a.x1, b.x1),
    y1: Math.min(a.y1, b.y1),
  };

  return box.x1 - box.x0 > CROSS_CM && box.y1 - box.y0 > CROSS_CM ? box : null;
}

/** sc-145401: the part of each feature that lies inside the part, in the room's cm; a feature wholly inside stays whole. */
export function piecesIn(plan: Plan, cell: Box): Feature[] {
  return (plan.features ?? []).flatMap((feature) => {
    const whole = boxOf(corners(feature));
    const inside = overlap(whole, cell);

    if (inside == null) return [];
    if (whole.x0 >= cell.x0 && whole.x1 <= cell.x1 && whole.y0 >= cell.y0 && whole.y1 <= cell.y1)
      return [feature];
    return [
      {
        ...feature,
        shape: 'rect' as const,
        rot: 0,
        x: (inside.x0 + inside.x1) / 2,
        y: (inside.y0 + inside.y1) / 2,
        w: inside.x1 - inside.x0,
        l: inside.y1 - inside.y0,
      },
    ];
  });
}

/** sc-145401: a feature that shows on a page only past a match line, which prints grey and unnamed. */
export function stripFeatures(plan: Plan, cell: Box, frame: Box, fit: Fit): Feature[] {
  return (plan.features ?? []).filter(
    (feature) =>
      overlap(boxOf(corners(feature)), cell) == null && crosses(featureBox(feature, fit), frame),
  );
}

function inside(box: Box, area: Box): boolean {
  return box.x0 >= area.x0 && box.x1 <= area.x1 && box.y0 >= area.y0 && box.y1 <= area.y1;
}

function stripsOf(part: Box, frame: Box): Box[] {
  return [
    { ...frame, y1: part.y0 },
    { ...frame, y0: part.y1 },
    { ...frame, x1: part.x0 },
    { ...frame, x0: part.x1 },
  ].filter((one) => one.x1 - one.x0 > 0.5 && one.y1 - one.y0 > 0.5);
}

function boxOfLine([[ax, ay], [bx, by]]: Segment): Box {
  return { x0: Math.min(ax, bx), y0: Math.min(ay, by), x1: Math.max(ax, bx), y1: Math.max(ay, by) };
}

function sideTowards(box: Box, [dx, dy]: Point): Point {
  const cx = (box.x0 + box.x1) / 2;
  const cy = (box.y0 + box.y1) / 2;

  if (dx < box.x0) return [box.x0, cy];
  if (dx > box.x1) return [box.x1, cy];
  return dy < box.y0 ? [cx, box.y0] : [cx, box.y1];
}

/** sc-145401: each feature a part page draws inside its part, named by sc-111738's rules for a keyed sheet, read on the part page: on, along or beside its piece clear of every table, chair, row and seat, else off the plan with sc-110753's line and dot; never over a reference or its line, another name, a match line or its name, the key plan, the key or the scale, and never in a strip past a match line. */
export function partChips(scene: PartScene): Chip[] {
  const { plan, fit, part, frame, refs, keyPlan, matchNames, scale, top, size } = scene;
  const room = plan.room!;
  const pieces = piecesIn(plan, scene.cell);

  if (pieces.length === 0) return [];
  const sheet: Box = {
    x0: PRINTABLE,
    y0: top,
    x1: rightOf(fit),
    y1: size[1] - PLAN_FOOT + 12,
  };
  const strips = stripsOf(part, frame).map((one) => grown(one, 1));
  const items = { ...plan, items: [...scene.own, ...scene.grey] };
  const furniture: Solid[] = furnitureOf(items, fit);
  const spaces = spacesOf(items, fit, CHAIR_R).map(({ x, y, r }) =>
    grown({ x0: x, y0: y, x1: x, y1: y }, r),
  );
  const refBoxes = refs.map((ref) => grown(ref.box, 2));
  const refLines = refs.flatMap((ref) => segmentsOf(ref.leader));
  const fixed = [grown(keyPlan, 2), grown(scale, 1), ...matchNames.map((one) => grown(one, 1))];
  const middles = pieces.map((one): [string, Point] => [
    one.id,
    [fit.ox + one.x * fit.s, fit.oy + one.y * fit.s],
  ]);
  const exits = pieces.filter((one) => one.kind === 'exit').map((one) => featureBox(one, fit));
  const placed: Chip[] = [];
  const chipBoxes = () => placed.map((one) => grown(chipBox(one.x, one.y, one.w, one.h), 2));
  const drawn = () => placed.flatMap((one) => segmentsOf(one.leader));
  const hard = (box: Box, id: string) =>
    inside(box, sheet) &&
    strips.every((one) => !crosses(box, one)) &&
    fixed.every((one) => !crosses(box, one)) &&
    refBoxes.every((one) => !crosses(box, one)) &&
    refLines.every((line) => !cuts(line, grown(box, 1))) &&
    spaces.every((one) => !crosses(box, one)) &&
    middles.every(
      ([other, [x, y]]) => other === id || !crosses(box, grown({ x0: x, y0: y, x1: x, y1: y }, 3)),
    ) &&
    chipBoxes().every((one) => !crosses(box, one)) &&
    drawn().every((line) => !cuts(line, grown(box, 2)));
  const soft = (box: Box, own: Box) =>
    furniture.every((one) => !hits(box, one)) &&
    exits.every((one) => one === own || !crosses(box, one));

  for (const piece of pieces) {
    const { lines, w, h } = sized(piece);
    const own = featureBox(piece, fit);
    const boxAt = ([x, y]: Point) => chipBox(x, y, w, h);
    const on = piece.kind === 'exit' ? [] : onFeature(piece, fit, w, h);
    const clearance = (at: Point) =>
      Math.min(Infinity, ...furniture.map((one) => gapTo(boxAt(at), one)));
    const first = piece.kind === 'exit' ? inward(piece, room) : null;
    const names = () => [...refs.map((ref) => ref.box), ...chipBoxes()];
    const rings = RINGS.map((gap) =>
      besideFeature(piece, fit, room, w, h, gap, scene.cell)
        .filter(({ at }) => !crosses(boxAt(at), grown(own, 1)))
        .sort(
          (a, b) =>
            Number(b.side === first) - Number(a.side === first) ||
            Number(a.out === true) - Number(b.out === true) ||
            clearance(b.at) - clearance(a.at),
        )
        .map(({ at }) => at),
    );
    const tiers: { spots: Point[]; where: Chip['where'] }[] = [
      { spots: on, where: 'on' },
      ...rings.map((spots) => ({ spots, where: 'beside' as const })),
    ];
    let chip: Chip | null = null;

    for (const tier of tiers) {
      const at = tier.spots.find((spot) => {
        const box = boxAt(spot);

        return (
          hard(box, piece.id) &&
          soft(box, own) &&
          (tier.where === 'on' || besideClear(box, own, names()))
        );
      });

      if (at != null) {
        chip = {
          id: piece.id,
          kind: piece.kind,
          lines,
          x: at[0],
          y: at[1],
          w,
          h,
          where: tier.where,
          leader: null,
          fits: true,
        };
        break;
      }
    }
    chip ??= offPlan(piece, scene, { w, h, lines }, hard, furniture, refLines, placed, [
      ...refBoxes,
      ...fixed,
      ...middles
        .filter(([id]) => id !== piece.id)
        .map(([, [x, y]]) => grown({ x0: x, y0: y, x1: x, y1: y }, APART)),
    ]);
    placed.push(chip);
  }
  return placed;
}

/** Off the plan: anywhere on the sheet outside the plan's frame, the nearest first, with a straight line or one right-angle bend to a dot on the piece, crossing no table, chair, reference, name or line. */
function offPlan(
  piece: Feature,
  scene: PartScene,
  { w, h, lines }: Pick<Chip, 'w' | 'h' | 'lines'>,
  hard: (box: Box, id: string) => boolean,
  furniture: readonly Solid[],
  refLines: readonly Segment[],
  placed: readonly Chip[],
  blocks: readonly Box[],
): Chip {
  const { fit, frame, part, top, size } = scene;
  const own = featureBox(piece, fit);
  const ownPart = grown(part, -0.5);
  const dots = dotsOn(piece, fit).filter(
    ([x, y]) => x >= ownPart.x0 && x <= ownPart.x1 && y >= ownPart.y0 && y <= ownPart.y1,
  );
  const ends = dots.length > 0 ? dots : [[(own.x0 + own.x1) / 2, (own.y0 + own.y1) / 2] as Point];
  const outside = grown(frame, 3);
  const spots: Point[] = [];

  for (let y = top + h / 2; y + h / 2 <= size[1] - PLAN_FOOT + 12; y += OFF_STEP)
    for (let x = PRINTABLE + w / 2; x + w / 2 <= rightOf(fit); x += OFF_STEP) {
      const box = chipBox(x, y, w, h);

      if (!crosses(box, outside) && hard(box, piece.id)) spots.push([x, y]);
    }
  const middle: Point = [(own.x0 + own.x1) / 2, (own.y0 + own.y1) / 2];
  const ranked = spots
    .sort(
      (a, b) =>
        Math.hypot(a[0] - middle[0], a[1] - middle[1]) -
        Math.hypot(b[0] - middle[0], b[1] - middle[1]),
    )
    .slice(0, OFF_MOST);
  const others = [
    ...placed.map((one) => grown(chipBox(one.x, one.y, one.w, one.h), 2)),
    ...blocks,
    ...furniture
      .filter((one) => !hits(own, one))
      .map((one) =>
        one.round ? grown({ x0: one.x, y0: one.y, x1: one.x, y1: one.y }, one.r) : one,
      ),
  ];
  const lineDrawn = [...refLines, ...placed.flatMap((one) => segmentsOf(one.leader))];
  const clear = (path: readonly Point[], box: Box) =>
    segmentsOf(path as Point[]).every((line) => {
      const span = grown(boxOfLine(line), 1);

      return (
        !cuts(line, grown(box, -0.5)) &&
        others.every((one) => !crosses(span, one) || !cuts(line, one)) &&
        lineDrawn.every((one) => !meets(line, one) && !near(line, one, APART))
      );
    });

  for (const at of ranked) {
    const box = chipBox(at[0], at[1], w, h);

    for (const dot of ends) {
      const start = sideTowards(box, dot);
      const paths: Point[][] = [
        [start, dot],
        [[start[0], start[1]], [dot[0], start[1]], dot],
        [[start[0], start[1]], [start[0], dot[1]], dot],
      ];
      const leader = paths.find((path) => clear(path, box));

      if (leader != null)
        return {
          id: piece.id,
          kind: piece.kind,
          lines,
          x: at[0],
          y: at[1],
          w,
          h,
          where: 'margin',
          leader,
          fits: true,
        };
    }
  }
  const [x, y] = ranked[0] ?? middle;

  return {
    id: piece.id,
    kind: piece.kind,
    lines,
    x,
    y,
    w,
    h,
    where: 'margin',
    leader: [sideTowards(chipBox(x, y, w, h), ends[0]!), ends[0]!],
    fits: false,
  };
}
