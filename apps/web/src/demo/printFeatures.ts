import { semiBold } from './instrumentSans.ts';
import { letterEm } from './letterEm.ts';
import { APART, MarginRoutes, type MarginSearch, within } from './printMarginLine.ts';
import {
  type Feature,
  type FeatureKind,
  FW,
  boxOf,
  corners,
  featured,
  nameOf,
  withSpace,
} from './roomFeatures.ts';
import {
  type Item,
  type Plan,
  type Point,
  type Room,
  bounds,
  CHAIR_R,
  chairsOf,
  extent,
  filled,
  SW,
  samplePlan,
  sectionName,
  turn,
  usable,
} from './seating.ts';

export interface Fit {
  s: number;
  ox: number;
  oy: number;
  w: number;
  h: number;
  /** sc-111738: with a key beside the plan, the line the plan centres on and the right edge its margin names may reach. */
  mid?: number | undefined;
  right?: number | undefined;
}

export function rightOf(fit: Fit): number {
  return fit.right ?? fit.w - PRINTABLE;
}

function midOf(fit: Fit): number {
  return fit.mid ?? fit.w / 2;
}

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export const TOP = 92;
export const PLAN_FOOT = 108;
export const SCALE_CM = 500;

export function floorFit(room: Room, size: readonly [number, number]): Fit {
  const [w, h] = size;
  const s = Math.min((w - 72) / room.w, (h - TOP - PLAN_FOOT) / room.l);

  return { s, ox: (w - room.w * s) / 2, oy: TOP, w, h };
}

/** letterEm's estimate, for the key and the parts sheet; a name, a chip or the scale on the plan is measured with semiBold, the build's one table. */
export function textWidth(text: string, px = 12): number {
  let em = 0;

  for (const one of text) em += letterEm(one);
  return em * px;
}

/** The build's spacing, which stands (pm, sc-126590 'Decided, 6 Dec 2026'): a name 1.6 mm under its chairs, a section's line 13.8 pt under it. */
export const NAME_GAP = (1.6 / 25.4) * 72;
export const SECTION_PITCH = 13.8;

/** The build's single seat (FloorPlanPaper::besideOf): its name starts 6 cm past the chair's edge, and its first line sets 14 cm above the seat's middle. */
const BESIDE_GAP = 6;
const BESIDE_HALF = 14;

export interface Label {
  id: string;
  text: string;
  section: { text: string; y: number } | undefined;
  x: number;
  y: number;
  anchor: 'start' | 'middle';
  box: Box;
}

export function labelsOf(plan: Plan, fit: Fit): Label[] {
  return plan.items.map((item) => {
    const cx = fit.ox + item.x * fit.s;
    const cy = fit.oy + item.y * fit.s;
    const single = item.kind === 'single';
    const text = single ? item.name : `${item.name} ${filled(item)}/${usable(item)}`;
    const below =
      item.kind === 'row'
        ? 16
        : single
          ? 0
          : ((item.kind === 'round' || item.kind === 'cocktail'
              ? (item.d ?? 180)
              : (item.l ?? 76)) /
              2 +
              50) *
              fit.s +
            7 +
            NAME_GAP;
    const x = single ? cx + (CHAIR_R + BESIDE_GAP) * fit.s : cx;
    const y = single ? cy - BESIDE_HALF * fit.s + SECTION_PITCH / 2 : cy + below;
    const section = item.sec ? { text: sectionName(plan, item), y: y + SECTION_PITCH } : undefined;
    const wide = Math.max(semiBold(text), section ? semiBold(section.text) : 0);
    const x0 = single ? x : x - wide / 2;

    return {
      id: item.id,
      text,
      section,
      x,
      y,
      anchor: single ? 'start' : 'middle',
      box: { x0, y0: y - 7, x1: x0 + wide, y1: (section?.y ?? y) + 7 },
    };
  });
}

function scaled(box: Box, fit: Fit): Box {
  return {
    x0: fit.ox + box.x0 * fit.s,
    y0: fit.oy + box.y0 * fit.s,
    x1: fit.ox + box.x1 * fit.s,
    y1: fit.oy + box.y1 * fit.s,
  };
}

export type Solid = { round: true; x: number; y: number; r: number } | ({ round: false } & Box);

export function furnitureOf(plan: Plan, fit: Fit): Solid[] {
  return plan.items.map((item): Solid => {
    if (item.kind === 'round' || item.kind === 'cocktail') {
      const [r] = extent(item);

      return { round: true, x: fit.ox + item.x * fit.s, y: fit.oy + item.y * fit.s, r: r * fit.s };
    }
    return { round: false, ...scaled(bounds(item), fit) };
  });
}

export function hits(box: Box, solid: Solid): boolean {
  if (!solid.round) return crosses(box, solid);
  const dx = Math.max(box.x0 - solid.x, 0, solid.x - box.x1);
  const dy = Math.max(box.y0 - solid.y, 0, solid.y - box.y1);

  return Math.hypot(dx, dy) < solid.r;
}

export function gapTo(box: Box, solid: Solid): number {
  if (!solid.round) return apart(box, solid);
  const dx = Math.max(box.x0 - solid.x, 0, solid.x - box.x1);
  const dy = Math.max(box.y0 - solid.y, 0, solid.y - box.y1);

  return Math.max(0, Math.hypot(dx, dy) - solid.r);
}

export function featureBox(feature: Feature, fit: Fit): Box {
  return scaled(boxOf(corners(feature)), fit);
}

export function crosses(a: Box, b: Box): boolean {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}

export function grown(box: Box, by: number): Box {
  return { x0: box.x0 - by, y0: box.y0 - by, x1: box.x1 + by, y1: box.y1 + by };
}

export function between(a: Box, b: Box): Box {
  const span = (a0: number, a1: number, b0: number, b1: number): [number, number] =>
    a1 <= b0 ? [a1, b0] : b1 <= a0 ? [b1, a0] : [Math.max(a0, b0), Math.min(a1, b1)];
  const [x0, x1] = span(a.x0, a.x1, b.x0, b.x1);
  const [y0, y1] = span(a.y0, a.y1, b.y0, b.y1);

  return { x0, y0, x1, y1 };
}

export function apart(a: Box, b: Box): number {
  const dx = Math.max(0, a.x0 - b.x1, b.x0 - a.x1);
  const dy = Math.max(0, a.y0 - b.y1, b.y0 - a.y1);

  return Math.hypot(dx, dy);
}

export const CHIP_PX = 12;
export const CHIP_LINE = 13;
export const CHIP_PAD = 4;
export const PRINTABLE = 12;
export const CHIP_MOST = 132;
export const EXIT_MARK = 13;
export const RINGS = [3, 22, 44] as const;
export const BESIDE_MOST = RINGS[2];

const SLIVER = 1;

/** What of a feature's upright box no name covers, as boxes; a part under 1 pt across is not hatching a reader can see. */
export function uncovered(own: Box, names: readonly Box[]): Box[] {
  const kept = (one: Box) => one.x1 >= one.x0 && one.y1 >= one.y0;
  let corners: Box[] = [{ ...own, x1: own.x1 - SLIVER, y1: own.y1 - SLIVER }].filter(kept);

  for (const name of names) {
    const reach = { ...name, x0: name.x0 - SLIVER, y0: name.y0 - SLIVER };

    corners = corners.flatMap((part) => {
      if (!crosses(part, reach)) return [part];
      const y0 = Math.max(part.y0, reach.y0);
      const y1 = Math.min(part.y1, reach.y1);

      return [
        { ...part, y1: reach.y0 },
        { ...part, y0: reach.y1 },
        { x0: part.x0, y0, x1: reach.x0, y1 },
        { x0: reach.x1, y0, x1: part.x1, y1 },
      ].filter(kept);
    });
  }
  return corners.map((one) => ({ ...one, x1: one.x1 + SLIVER, y1: one.y1 + SLIVER }));
}

/** Just beside: within 44 pt of the whole box, with a band clear of words from the chip to a part of the feature no name covers. */
export function besideClear(chip: Box, own: Box, names: readonly Box[]): boolean {
  return (
    apart(chip, own) <= BESIDE_MOST + 0.01 &&
    uncovered(own, names).some((part) => {
      const strip = between(chip, part);

      return names.every((one) => !crosses(strip, one));
    })
  );
}

export function chipLines(words: string, most = CHIP_MOST): string[] {
  const lines: string[] = [];

  for (const word of words.split(' ')) {
    const last = lines.at(-1);

    if (last != null && semiBold(`${last} ${word}`) <= most)
      lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

export interface Chip {
  id: string;
  kind: FeatureKind;
  lines: string[];
  x: number;
  y: number;
  w: number;
  h: number;
  where: 'on' | 'beside' | 'margin' | 'band';
  leader: Point[] | null;
  fits: boolean;
}

type Segment = readonly [Point, Point];

/** Whether a segment passes through a box's inside (Liang–Barsky); touching an edge does not count. */
export function cuts([[ax, ay], [bx, by]]: Segment, box: Box): boolean {
  if (
    Math.max(ax, bx) < box.x0 - 1 ||
    Math.min(ax, bx) > box.x1 + 1 ||
    Math.max(ay, by) < box.y0 - 1 ||
    Math.min(ay, by) > box.y1 + 1
  )
    return false;
  const dx = bx - ax;
  const dy = by - ay;
  const clip = { t0: 0, t1: 1 };

  return (
    narrows(clip, -dx, ax - box.x0) &&
    narrows(clip, dx, box.x1 - ax) &&
    narrows(clip, -dy, ay - box.y0) &&
    narrows(clip, dy, box.y1 - ay) &&
    clip.t1 - clip.t0 > 1e-6
  );
}

function narrows(clip: { t0: number; t1: number }, p: number, q: number): boolean {
  if (p === 0) return q > 0;
  const t = q / p;

  if (p < 0) clip.t0 = Math.max(clip.t0, t);
  else clip.t1 = Math.min(clip.t1, t);
  return true;
}

function side([ax, ay]: Point, [bx, by]: Point, [cx, cy]: Point): number {
  return Math.sign((bx - ax) * (cy - ay) - (by - ay) * (cx - ax));
}

export function meets([a, b]: Segment, [c, d]: Segment): boolean {
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}

export function segmentsOf(leader: readonly Point[] | null): Segment[] {
  return (leader ?? []).slice(1).map((to, i): Segment => [leader![i]!, to]);
}

export function sized(feature: Feature): Pick<Chip, 'lines' | 'w' | 'h'> {
  const exit = feature.kind === 'exit';
  const name = nameOf(feature);
  const lines = !exit
    ? chipLines(name)
    : name === FW.exit
      ? [FW.exit]
      : [FW.exit, ...chipLines(name)];
  const text = Math.max(...lines.map((line) => semiBold(line)));

  return {
    lines,
    w: text + 2 * CHIP_PAD + (exit ? EXIT_MARK + 4 : 0),
    h: lines.length * CHIP_LINE + 3,
  };
}

export function chipBox(x: number, y: number, w: number, h: number): Box {
  return { x0: x - w / 2, y0: y - h / 2, x1: x + w / 2, y1: y + h / 2 };
}

/** Whether the chip sits wholly inside its feature's 1.2 pt edge, 0.6 pt in from the outline, whatever the feature's turn. */
function holds(feature: Feature, box: Box, fit: Fit): boolean {
  const pad = 0.6 / fit.s;
  const points: Point[] = [
    [box.x0, box.y0],
    [box.x1, box.y0],
    [box.x1, box.y1],
    [box.x0, box.y1],
  ];

  return points.every(([px, py]) => {
    const at: Point = [(px - fit.ox) / fit.s - feature.x, (py - fit.oy) / fit.s - feature.y];
    const [lx, ly] = turn(at, -feature.rot);
    const ex = feature.w / 2 - pad;
    const ey = feature.l / 2 - pad;

    if (ex <= 0 || ey <= 0) return false;
    if (feature.shape === 'oval') return (lx / ex) ** 2 + (ly / ey) ** 2 <= 1;
    return Math.abs(lx) <= ex && Math.abs(ly) <= ey;
  });
}

export function onFeature(feature: Feature, fit: Fit, w: number, h: number): Point[] {
  const cx = fit.ox + feature.x * fit.s;
  const cy = fit.oy + feature.y * fit.s;
  const [ux, uy] = turn(feature.w >= feature.l ? [1, 0] : [0, 1], feature.rot);
  const half = (Math.max(feature.w, feature.l) / 2) * fit.s;
  const spots: Point[] = [];

  for (let d = 0; d <= half; d += 4)
    for (const sign of d === 0 ? [1] : [1, -1]) {
      const at: Point = [cx + sign * d * ux, cy + sign * d * uy];

      if (holds(feature, chipBox(at[0], at[1], w, h), fit)) spots.push(at);
    }
  return spots;
}

export function inward(feature: Feature, room: Room): 'right' | 'left' | 'below' | 'above' {
  const walls = [
    { side: 'right', d: feature.x },
    { side: 'left', d: room.w - feature.x },
    { side: 'below', d: feature.y },
    { side: 'above', d: room.l - feature.y },
  ] as const;

  return walls.reduce((least, one) => (one.d < least.d ? one : least)).side;
}

export function besideFeature(
  feature: Feature,
  fit: Fit,
  room: Room,
  w: number,
  h: number,
  gap: number,
  within: Box = { x0: 0, y0: 0, x1: room.w, y1: room.l },
): { side: string; at: Point; out?: boolean }[] {
  const box = featureBox(feature, fit);
  const cx = (box.x0 + box.x1) / 2;
  const cy = (box.y0 + box.y1) / 2;
  const walls = scaled(within, fit);
  const inside = ([x, y]: Point): Point => [
    Math.min(Math.max(x, walls.x0 + 3 + w / 2), walls.x1 - 3 - w / 2),
    Math.min(Math.max(y, walls.y0 + 3 + h / 2), walls.y1 - 3 - h / 2),
  ];
  const near = 1.5;
  const outside: { side: string; at: Point; out: boolean }[] = [
    ...(box.x0 - walls.x0 < near
      ? [{ side: 'wall', at: [walls.x0 - 4 - w / 2, cy] as Point, out: true }]
      : []),
    ...(walls.x1 - box.x1 < near
      ? [{ side: 'wall', at: [walls.x1 + 4 + w / 2, cy] as Point, out: true }]
      : []),
    ...(box.y0 - walls.y0 < near
      ? [{ side: 'wall', at: [cx, walls.y0 - 4 - h / 2] as Point, out: true }]
      : []),
    ...(walls.y1 - box.y1 < near
      ? [{ side: 'wall', at: [cx, walls.y1 + 4 + h / 2] as Point, out: true }]
      : []),
  ];

  return [
    { side: 'right', at: inside([box.x1 + gap + w / 2, cy]) },
    { side: 'left', at: inside([box.x0 - gap - w / 2, cy]) },
    { side: 'below', at: inside([cx, box.y1 + gap + h / 2]) },
    { side: 'above', at: inside([cx, box.y0 - gap - h / 2]) },
    ...(gap === RINGS[0] ? outside : []),
  ];
}

/** On the feature, else slid along it, else beside it away from the tables, else the margin with a line: never over a table's name or count or a wheelchair space (sc-126585), and on a keyed sheet never over a table or chair either (sc-111738, AC bullet 1). */
export function placeChips(
  plan: Plan,
  fit: Fit,
  marks: readonly Box[] = labelsOf(plan, fit).map((label) => label.box),
  bands: Bands | null = null,
): Chip[] {
  const room = plan.room;
  const features = plan.features ?? [];

  if (room == null || features.length === 0) return [];
  const labels = marks.map((box) => grown(box, 2));
  const furniture = furnitureOf(plan, fit);
  const exits = features.filter((one) => one.kind === 'exit').map((one) => featureBox(one, fit));
  const spaces = spacesOf(plan, fit, CHAIR_R).map(({ x, y, r }) =>
    grown({ x0: x, y0: y, x1: x, y1: y }, r),
  );
  const placed: Chip[] = [];
  const middles = features.map((one): [string, Point] => [
    one.id,
    [fit.ox + one.x * fit.s, fit.oy + one.y * fit.s],
  ]);
  const ends = [
    ...middles,
    ...features.map((one): [string, Point] => [one.id, firstDot(one, fit, labels)]),
  ];
  const hard = (box: Box, id: string) =>
    middles.every(
      ([other, [x, y]]) => other === id || !crosses(box, grown({ x0: x, y0: y, x1: x, y1: y }, 3)),
    ) &&
    labels.every((one) => !crosses(box, one)) &&
    spaces.every((one) => !crosses(box, one)) &&
    placed.every(
      (one) =>
        !crosses(box, grown(chipBox(one.x, one.y, one.w, one.h), 2)) &&
        segmentsOf(one.leader).every((line) => !cuts(line, grown(box, 2))),
    );
  const soft = (box: Box) =>
    furniture.every((one) => !hits(box, one)) && exits.every((one) => !crosses(box, one));
  const sheet = (box: Box) =>
    box.x0 >= PRINTABLE &&
    box.x1 <= rightOf(fit) &&
    box.y0 >= fit.oy &&
    box.y1 <= fit.oy + room.l * fit.s + 12;
  const room0 = wallsOf(room, fit);
  const beside = (box: Box, own: Box) =>
    besideClear(box, own, [...marks, ...placed.map((one) => chipBox(one.x, one.y, one.w, one.h))]);

  for (const feature of features) {
    const { lines, w, h } = sized(feature);
    const own = featureBox(feature, fit);
    const on = feature.kind === 'exit' ? [] : onFeature(feature, fit, w, h);
    const clearance = ([x, y]: Point) =>
      Math.min(Infinity, ...furniture.map((one) => gapTo(chipBox(x, y, w, h), one)));
    const rings = RINGS.map((gap) => {
      const first = feature.kind === 'exit' ? inward(feature, room) : null;

      return besideFeature(feature, fit, room, w, h, gap)
        .filter(({ at }) => !crosses(chipBox(at[0], at[1], w, h), grown(own, 1)))
        .filter(({ at, out }) => out !== true || sheet(chipBox(at[0], at[1], w, h)))
        .filter(({ at }) => beside(chipBox(at[0], at[1], w, h), own))
        .sort(
          (a, b) =>
            Number(b.side === first) - Number(a.side === first) ||
            Number(a.out === true) - Number(b.out === true) ||
            clearance(b.at) - clearance(a.at),
        )
        .map(({ at }) => at);
    });
    const tiers: { spots: Point[]; strict: boolean; where: Chip['where'] }[] = [
      { spots: on, strict: true, where: 'on' },
      ...rings.map((spots) => ({ spots, strict: true, where: 'beside' as const })),
      ...(fit.mid === undefined
        ? [
            { spots: on, strict: false, where: 'on' as const },
            ...rings.map((spots) => ({ spots, strict: false, where: 'beside' as const })),
          ]
        : []),
    ];
    let chip: Chip | null = null;

    for (const tier of tiers) {
      const at = tier.spots.find(([x, y]) => {
        const box = chipBox(x, y, w, h);

        return hard(box, feature.id) && (!tier.strict || soft(box));
      });

      if (at != null) {
        chip = {
          id: feature.id,
          kind: feature.kind,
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
    chip ??= inMargin(feature, fit, room0, placed, labels, ends);
    if (bands != null && (!chip.fits || overrun([chip], fit) > 0))
      chip = inBand(feature, fit, room, placed, labels, furniture, bands) ?? chip;
    placed.push(chip);
  }
  return placed;
}

export interface ScaleBar {
  bar: { x: number; y: number; w: number; h: number };
  label: { x: number; y: number; text: string };
  box: Box;
}

export function wallsOf(room: Room, fit: Fit): Box {
  return scaled({ x0: 0, y0: 0, x1: room.w, y1: room.l }, fit);
}

export function scaleBar(fit: Fit, walls: Box): ScaleBar {
  const w = SCALE_CM * fit.s;
  const y = walls.y1 + 14;
  const label = { x: fit.ox + w + 6, y: y + 2.5, text: SW.scale };

  return {
    bar: { x: fit.ox, y, w, h: 5 },
    label,
    box: { x0: fit.ox, y0: y - 5, x1: label.x + semiBold(label.text), y1: y + 10 },
  };
}

export function dotsOn(feature: Feature, fit: Fit): Point[] {
  const cx = fit.ox + feature.x * fit.s;
  const cy = fit.oy + feature.y * fit.s;
  const [ux, uy] = turn(feature.w >= feature.l ? [1, 0] : [0, 1], feature.rot);
  const half = (Math.max(feature.w, feature.l) / 2) * fit.s;

  return [0, 0.3, -0.3, 0.6, -0.6].map((t): Point => [cx + t * half * ux, cy + t * half * uy]);
}

/** Where a feature's line would end with no other name placed yet: its first dot on a part no name covers, else its middle (the build's FeatureChips::firstDots, without its nearest-clear search past the five dots). */
function firstDot(feature: Feature, fit: Fit, labels: readonly Box[]): Point {
  const parts = uncovered(featureBox(feature, fit), labels);
  const on = (box: Box, [x, y]: Point) => box.x0 <= x && x <= box.x1 && box.y0 <= y && y <= box.y1;
  const middle: Point = [fit.ox + feature.x * fit.s, fit.oy + feature.y * fit.s];

  return (
    dotsOn(feature, fit).find(
      (dot) => parts.some((part) => on(part, dot)) && !labels.some((one) => on(one, dot)),
    ) ?? middle
  );
}

/** Last resort: beside the wall nearest the feature, outside the room, with a line to a dot on the feature that runs clear of every table's name and count, every chip and every other feature's middle and first dot (FeatureChips::middlesBut), and keeps 2.5 pt from every other line: straight, else the build's fewest right-angle bends from the name's row (MarginLine::search, sc-126590). */
function inMargin(
  feature: Feature,
  fit: Fit,
  walls: Box,
  placed: readonly Chip[],
  labels: readonly Box[],
  avoid: readonly (readonly [string, Point])[],
): Chip {
  const cx = fit.ox + feature.x * fit.s;
  const cy = fit.oy + feature.y * fit.s;
  const left = cx < (walls.x0 + walls.x1) / 2;
  const { lines, w, h } = sized(feature);
  const x = left ? walls.x0 - 8 - w / 2 : walls.x1 + 8 + w / 2;
  const edge = left ? x + w / 2 : x - w / 2;
  const chips = [
    ...placed.map((one) => grown(chipBox(one.x, one.y, one.w, one.h), 2)),
    scaleBar(fit, walls).box,
  ];
  const others = avoid
    .filter(([id]) => id !== feature.id)
    .map(([, [mx, my]]) => grown({ x0: mx, y0: my, x1: mx, y1: my }, APART));
  const blocks = [...labels, ...chips, ...others];
  const drawn = placed.flatMap((one) => segmentsOf(one.leader));
  const clearOf = (path: Point[]) =>
    segmentsOf(path).every(
      (line) =>
        blocks.every((one) => !cuts(line, one)) && drawn.every((one) => !within(line, one, APART)),
    );
  const top = fit.oy;
  const foot = fit.h - PLAN_FOOT + 12;
  const free = (y: number) =>
    y - h / 2 >= top &&
    y + h / 2 <= foot &&
    chips.every((one) => !crosses(chipBox(x, y, w, h), grown(one, 1))) &&
    drawn.every((one) => !cuts(one, grown(chipBox(x, y, w, h), 2)));
  const start = Math.min(Math.max(cy, walls.y0 + h / 2), walls.y1 - h / 2);
  const ys = Array.from(
    { length: Math.ceil((2 * (foot - top)) / 6) + 2 },
    (_, step) => start + (step % 2 === 0 ? 1 : -1) * Math.ceil(step / 2) * 6,
  ).filter(free);
  const routes = new MarginRoutes(
    blocks,
    drawn,
    { x0: walls.x0, y0: walls.y0, x1: walls.x1, y1: foot },
    ys.map((y) => [y, edge] as const),
  );
  const dots = dotsOn(feature, fit);
  const searches = new Map<number, MarginSearch>();
  let best: { y: number; leader: Point[] } | null = null;

  for (const y of ys) {
    for (const [at, dot] of dots.entries()) {
      const straight: Point[] = [[edge, y], dot];

      if (clearOf(straight)) {
        best = { y, leader: straight };
        break;
      }
      let search = searches.get(at);

      if (search == null) {
        search = routes.from(dot);
        searches.set(at, search);
      }
      const bent = search.to(y);

      if (bent != null && clearOf(bent)) {
        best = { y, leader: bent };
        break;
      }
    }
    if (best != null) break;
  }
  const fits = best != null;

  best ??= {
    y: ys[0] ?? start,
    leader: [
      [edge, ys[0] ?? start],
      [cx, cy],
    ],
  };

  return {
    id: feature.id,
    kind: feature.kind,
    lines,
    x,
    y: best.y,
    w,
    h,
    where: 'margin',
    leader: best.leader,
    fits,
  };
}

/** sc-111738 ('Decided, 3 Dec'): on a keyed sheet, the band above the plan or the one below it, the nearer to the feature first (above when tied); with `near`, that band only. */
export type Bands = 'near' | 'any';

const BAND_GAP = 4;
const BAND_STEP = 2;
const BAND_REACH = 120;

function bandSides(feature: Feature, room: Room, bands: Bands): ('above' | 'below')[] {
  const nearer = feature.y <= room.l - feature.y ? 'above' : 'below';
  const other = nearer === 'above' ? 'below' : 'above';

  return bands === 'near' ? [nearer] : [nearer, other];
}

function bends(path: readonly Point[]): number {
  return Math.max(0, path.length - 2);
}

/** A name that a side margin could hold only by drawing the plan smaller: in the band above or below the plan, 12 pt, 12 pt from the paper's edge, clear of every name, reference and chip, with sc-110753's line and dot, at most four right-angle bends, crossing no line. */
function inBand(
  feature: Feature,
  fit: Fit,
  room: Room,
  placed: readonly Chip[],
  labels: readonly Box[],
  furniture: readonly Solid[],
  bands: Bands,
): Chip | null {
  const walls = wallsOf(room, fit);
  const { lines, w, h } = sized(feature);
  const chips = [
    ...placed.map((one) => grown(chipBox(one.x, one.y, one.w, one.h), 2)),
    scaleBar(fit, walls).box,
  ];
  const drawn = placed.flatMap((one) => segmentsOf(one.leader));
  const solids = furniture.map((one) =>
    one.round
      ? { x0: one.x - one.r, y0: one.y - one.r, x1: one.x + one.r, y1: one.y + one.r }
      : one,
  );
  const own = featureBox(feature, fit);
  const near = gridOf(
    [...labels, ...chips, ...solids.filter((one) => !crosses(one, own))],
    (one) => one,
  );
  const nearDrawn = gridOf(drawn, boundsOf);
  const lineClear = (line: Segment) =>
    near(line, (one) => !cuts(line, one)) &&
    nearDrawn(line, (one) => !meets(line, one) && !touches(line, one));
  const clearOf = (path: readonly Point[]) =>
    bends(path) <= 4 && segmentsOf(path as Point[]).every(lineClear);
  const left = PRINTABLE + w / 2;
  const right = rightOf(fit) - w / 2;
  const foot = fit.h - PLAN_FOOT + 12;

  if (left > right) return null;
  for (const where of bandSides(feature, room, bands)) {
    const above = where === 'above';
    const ys: number[] = [];

    if (above)
      for (let y = walls.y0 - BAND_GAP - h / 2; y - h / 2 >= TOP; y -= BAND_STEP) ys.push(y);
    else for (let y = walls.y1 + BAND_GAP + h / 2; y + h / 2 <= foot; y += BAND_STEP) ys.push(y);
    if (ys.length === 0) continue;
    const dots = dotsOn(feature, fit);
    const band = {
      x0: left - w / 2,
      y0: Math.min(...ys) - h / 2,
      x1: right + w / 2,
      y1: Math.max(...ys) + h / 2,
    };
    const nearChips = chips.filter((one) => crosses(band, grown(one, 1)));
    const nearLabels = labels.filter((one) => crosses(band, one));
    const inTheBand = drawn.filter((one) => cuts(one, grown(band, 2)));

    for (const y of ys) {
      const edge = above ? y + h / 2 : y - h / 2;
      const turnAt = above ? walls.y0 - BAND_GAP / 2 : walls.y1 + BAND_GAP / 2;

      for (const shift of reach())
        for (const dot of dots) {
          const x = Math.min(Math.max(dot[0] + shift, left), right);
          const box = chipBox(x, y, w, h);

          if (
            nearChips.some((one) => crosses(box, grown(one, 1))) ||
            nearLabels.some((one) => crosses(box, one)) ||
            inTheBand.some((one) => cuts(one, grown(box, 2)))
          )
            continue;
          const paths: Point[][] =
            Math.abs(x - dot[0]) < 0.01
              ? [[[x, edge], dot]]
              : [
                  [[x, edge], [x, turnAt], [dot[0], turnAt], dot],
                  [[x, edge], [x, dot[1]], dot],
                ];
          const leader = paths.find(clearOf);

          if (leader != null)
            return {
              id: feature.id,
              kind: feature.kind,
              lines,
              x,
              y,
              w,
              h,
              where: 'band',
              leader,
              fits: true,
            };
        }
    }
  }
  return null;
}

const CELL = 24;

function boundsOf([[ax, ay], [bx, by]]: Segment): Box {
  return { x0: Math.min(ax, bx), y0: Math.min(ay, by), x1: Math.max(ax, bx), y1: Math.max(ay, by) };
}

/** Items bucketed by cell, so a segment is tested only against those near it; `cuts`, `meets` and `touches` all miss anything more than 1 pt from the segment's bounds. */
function gridOf<T>(
  items: readonly T[],
  boxOf: (item: T) => Box,
): (line: Segment, clear: (item: T) => boolean) => boolean {
  const cells = new Map<number, T[]>();
  const cell = (cx: number, cy: number) => (cx + 32768) * 65536 + cy + 32768;
  const lo = (v: number) => Math.floor((v - 1) / CELL);
  const hi = (v: number) => Math.floor((v + 1) / CELL);

  for (const item of items) {
    const box = boxOf(item);

    for (let cx = lo(box.x0); cx <= hi(box.x1); cx += 1)
      for (let cy = lo(box.y0); cy <= hi(box.y1); cy += 1) {
        const list = cells.get(cell(cx, cy));

        if (list == null) cells.set(cell(cx, cy), [item]);
        else list.push(item);
      }
  }
  return ([[ax, ay], [bx, by]], clear) => {
    for (let cx = lo(Math.min(ax, bx)); cx <= hi(Math.max(ax, bx)); cx += 1)
      for (let cy = lo(Math.min(ay, by)); cy <= hi(Math.max(ay, by)); cy += 1) {
        const list = cells.get(cell(cx, cy));

        if (list != null && !list.every(clear)) return false;
      }
    return true;
  };
}

function reach(): number[] {
  const out = [0];

  for (let d = BAND_STEP * 3; d <= BAND_REACH; d += BAND_STEP * 3) out.push(d, -d);
  return out;
}

function touches([a, b]: Segment, [c, d]: Segment): boolean {
  const box = (p: Point, q: Point): Box => ({
    x0: Math.min(p[0], q[0]) - 1,
    y0: Math.min(p[1], q[1]) - 1,
    x1: Math.max(p[0], q[0]) + 1,
    y1: Math.max(p[1], q[1]) + 1,
  });

  return crosses(box(a, b), box(c, d)) && (a[0] === b[0]) === (c[0] === d[0]);
}

export function overrun(chips: readonly Chip[], fit: Fit): number {
  return Math.max(
    0,
    ...chips.map((one) =>
      Math.max(PRINTABLE - (one.x - one.w / 2), one.x + one.w / 2 - rightOf(fit)),
    ),
  );
}

/** The build's wall, which a keyed plan's move keeps on the paper as it does a name (KeyedSheet::over). */
const WALL_PT = 3;

/** sc-111738: beside a key the plan moves away from the side a margin name runs over, and draws smaller only by what still does not fit; drawing smaller never frees a name the references hem in, so it stops there. */
function besideKey(fit: Fit, chips: readonly Chip[], roomW: number): Fit | null {
  const wide = roomW * fit.s;
  const left = Math.max(
    PRINTABLE - (fit.ox - WALL_PT),
    ...chips.map((one) => PRINTABLE - (one.x - one.w / 2)),
  );
  const right = Math.max(
    fit.ox + wide + WALL_PT - rightOf(fit),
    ...chips.map((one) => one.x + one.w / 2 - rightOf(fit)),
  );

  if (left <= 0 && right <= 0) return null;
  if (left + right < 0) {
    const ox = fit.ox + (left > 0 ? left + 1 : -(right + 1));

    return { ...fit, ox, mid: ox + wide / 2 };
  }
  const s = Math.max(0.01, (wide - left - right - 2) / roomW);
  const ox = fit.ox + Math.max(0, left) + 1;

  return { ...fit, s, ox, mid: ox + (roomW * s) / 2 };
}

export interface Layout {
  fit: Fit;
  chips: Chip[];
}

/** sc-5032's fit, drawn smaller and centred until every margin name fits 12 pt from the paper's edge with a clear line; names stay 12 pt. */
export function printLayout(
  plan: Plan,
  size: readonly [number, number],
  start: Fit = floorFit(plan.room!, size),
  marks?: (fit: Fit) => Box[],
): Layout {
  const room = plan.room!;
  let fit = start;
  let chips = placeChips(plan, fit, marks?.(fit));

  for (let tries = 0; tries < 24; tries += 1) {
    const over = overrun(chips, fit);
    const stuck = chips.some((one) => !one.fits);

    if (over <= 0 && !stuck) break;
    if (fit.mid !== undefined) {
      const next = besideKey(fit, chips, room.w);

      if (next == null) {
        const banded = stuck ? intoBands(plan, fit, marks) : null;

        if (banded != null) ({ fit, chips } = banded);
        break;
      }
      if (next.s < fit.s) {
        const banded = intoBands(plan, fit, marks);

        if (banded != null) {
          ({ fit, chips } = banded);
          break;
        }
      }
      fit = next;
      chips = placeChips(plan, fit, marks?.(fit));
      continue;
    }
    const s = Math.max(
      0.01,
      Math.min(stuck ? fit.s * 0.94 : Infinity, (room.w * fit.s - 2 * (over + 1)) / room.w),
    );

    fit = { ...fit, s, ox: midOf(fit) - (room.w * s) / 2 };
    chips = placeChips(plan, fit, marks?.(fit));
  }
  return { fit, chips };
}

/** sc-111738: before a keyed plan draws smaller for a margin name, the plan moves down into the height the sheet leaves free, only as far as the band above needs, so the name goes in the band nearer its feature; else the other band. */
function intoBands(plan: Plan, fit: Fit, marks?: (fit: Fit) => Box[]): Layout | null {
  const room = plan.room!;
  const slack = Math.max(0, fit.h - PLAN_FOOT - (fit.oy + room.l * fit.s));

  const first = Math.max(0, TOP + CHIP_LINE + 3 + BAND_GAP - fit.oy);
  const drops = [0];

  for (let d = first; d < slack; d += BAND_STEP * 2) if (d > 0) drops.push(d);
  if (slack > 0) drops.push(slack);
  for (const bands of ['near', 'any'] as const)
    for (const d of drops) {
      const at = { ...fit, oy: fit.oy + d };
      const chips = placeChips(plan, at, marks?.(at), bands);

      if (overrun(chips, at) <= 0 && chips.every((one) => one.fits)) return { fit: at, chips };
    }
  return null;
}

export function printFit(plan: Plan, size: readonly [number, number]): Fit {
  return printLayout(plan, size).fit;
}

export interface Space {
  id: string;
  x: number;
  y: number;
  r: number;
  taken: boolean;
}

export function spacesOf(plan: Plan, fit: Fit, chairR: number): Space[] {
  return plan.items.flatMap((item: Item) =>
    chairsOf(item).flatMap(([px, py], index) => {
      const chair = item.chairs[index];

      if (chair?.space !== true) return [];
      const [tx, ty] = turn([px, py], item.rot);

      return [
        {
          id: `${item.id}-${index + 1}`,
          x: fit.ox + (item.x + tx) * fit.s,
          y: fit.oy + (item.y + ty) * fit.s,
          r: chairR * fit.s,
          taken: chair.state === 'taken',
        },
      ];
    }),
  );
}

export function hasMarks(plan: Plan): boolean {
  return (
    (plan.features ?? []).length > 0 ||
    plan.items.some((item) => item.chairs.some((chair) => chair.space === true))
  );
}

function changed(plan: Plan, id: string, change: Partial<Feature>): Plan {
  return {
    ...plan,
    features: (plan.features ?? []).map((one) => (one.id === id ? { ...one, ...change } : one)),
  };
}

const SECOND_ROW = new Set(['t6', 't7', 't8', 't9', 't10']);

/** sc-5032's floor sheet: the build sets a name 1.6 mm under its chairs and a section 13.8 pt under that, which reaches the second row in the sample room and keys it, so the paper states space that row 40 cm further down and print named in both (pm #133593). */
export function spacedRoom(plan: Plan = samplePlan()): Plan {
  return {
    ...plan,
    items: plan.items.map((item) => (SECOND_ROW.has(item.id) ? { ...item, y: item.y + 40 } : item)),
  };
}

/** The build keys the sample room with its sections: Table 1's section line ends 0.33 pt above Table 6 here and touches it at the build's 13.8 pt line pitch, so every features sheet is drawn on the room without them (qa5, 5 Dec; qa2 #133546). */
export function printedRoom(plan: Plan = samplePlan()): Plan {
  return unsectioned(featured(plan));
}

export function withSpaces(plan?: Plan): Plan {
  return withSpace(printedRoom(plan), 't10', 0);
}

export function turnedOval(plan?: Plan): Plan {
  return changed(printedRoom(plan), 'f7', {
    shape: 'oval',
    w: 460,
    l: 300,
    x: 2150,
    y: 320,
    rot: 45,
  });
}

export const LONG_NAMES = {
  area: 'Zona de fotografía con los novios',
  bar: 'Bar à champagne et cocktails',
  danceFloor: 'Pista de dança dos noivos',
} as const;

export function longNames(start?: Plan): Plan {
  const plan = changed(
    changed(changed(printedRoom(start), 'f7', { name: LONG_NAMES.area, w: 300 }), 'f3', {
      name: LONG_NAMES.bar,
    }),
    'f2',
    { name: LONG_NAMES.danceFloor },
  );

  return plan;
}

export function crowded(plan?: Plan): Plan {
  return changed(printedRoom(plan), 'f3', { x: 2050, y: 1200, w: 500 });
}

/** A 70 cm pillar whose top edge Table 9's name covers: the only clear spot above it is beyond that name, so its name goes to the margin. */
export function edgePillar(plan?: Plan): Plan {
  return changed(printedRoom(plan), 'f6', { x: 1500, y: 1205, w: 70, l: 70 });
}

/** A pillar whose top-left corner Table 2's name clips: the chip below it reaches the uncovered part with nothing between, so it stays beside. */
export function cornerPillar(plan?: Plan): Plan {
  return changed(printedRoom(plan), 'f6', { x: 985, y: 845 });
}

/** A 30 cm pillar, the smallest the API takes, just under Table 9's name: every spot within 44 pt has Table 9's name or the Dance floor's between it and the pillar, so its name goes to the margin. */
export function hemmedPillar(plan?: Plan): Plan {
  return changed(printedRoom(plan), 'f6', { x: 1480, y: 1220, w: 30, l: 30 });
}

function unsectioned(plan: Plan): Plan {
  return { ...plan, sections: [], items: plan.items.map((item) => ({ ...item, sec: null })) };
}

/** A 30 cm pillar just left of Table 7, whose chair 9 there is a wheelchair space: the name's first spot beside the pillar would cover it, so the name takes the next (sc-126585). */
export function spacePillar(plan?: Plan, taken = false): Plan {
  const spaced = withSpace(
    changed(printedRoom(plan), 'f6', { x: 575, y: 980, w: 30, l: 30 }),
    't7',
    8,
  );

  return taken ? seatedIn(spaced, 't7', 8) : spaced;
}

/** The same pillar with no wheelchair space beside it: its name keeps the spot sc-110753 gives it. */
export function plainPillar(plan?: Plan): Plan {
  return changed(printedRoom(plan), 'f6', { x: 575, y: 980, w: 30, l: 30 });
}

/** A 30 cm pillar below and left of Table 5, whose chair 8 is a wheelchair space: every spot within 44 pt covers it or a name, so the name goes to the margin, where with chair 8 a plain chair it stays beside. */
export function boxedPillar(plan?: Plan): Plan {
  return withSpace(changed(printedRoom(plan), 'f6', { x: 1870, y: 750, w: 30, l: 30 }), 't5', 7);
}

function seatedIn(plan: Plan, table: string, chair: number): Plan {
  return {
    ...plan,
    items: plan.items.map((item) =>
      item.id === table
        ? {
            ...item,
            chairs: item.chairs.map((one, i) => (i === chair ? { ...one, state: 'taken' } : one)),
          }
        : item,
    ),
  };
}

function round(id: string, name: string, x: number, y: number, taken: number): Item {
  return {
    id,
    kind: 'round',
    name,
    x,
    y,
    d: 150,
    rot: 0,
    sec: null,
    chairs: Array.from({ length: 8 }, (_, index) =>
      index < taken
        ? { state: 'taken' as const, who: `Guest ${id}-${index + 1}` }
        : { state: 'empty' as const },
    ),
  };
}

const DENSE_ROOM: Room = { name: 'Grand ballroom', w: 7800, l: 4900 };
const DENSE_PITCH = { x: 600, y: 462, left: 300, top: 585 } as const;

function feature(
  id: string,
  kind: FeatureKind,
  x: number,
  y: number,
  w: number,
  l: number,
  rot = 0,
  name = '',
): Feature {
  return { id, kind, name, shape: kind === 'pillar' ? 'oval' : 'rect', x, y, w, l, rot };
}

/** 120 tables of 8 and 20 features in a 78 m by 49 m ballroom: the plan sc-110753's time limit is measured on. */
export function densePlan(): Plan {
  const items: Item[] = [];
  const floor = { c0: 5, c1: 7, r0: 3, r1: 5 };
  let n = 0;

  for (let row = 0; row < 10; row += 1)
    for (let col = 0; col < 13; col += 1) {
      const onFloor = col >= floor.c0 && col <= floor.c1 && row >= floor.r0 && row <= floor.r1;

      if (onFloor || n >= 120) continue;
      n += 1;
      items.push(
        round(
          `d${n}`,
          String(n),
          DENSE_PITCH.left + col * DENSE_PITCH.x,
          DENSE_PITCH.top + row * DENSE_PITCH.y,
          (n * 5) % 9,
        ),
      );
    }
  const features: Feature[] = [
    feature('g1', 'stage', 3900, 230, 1200, 400),
    feature('g2', 'danceFloor', 3900, 2400, 1500, 1100),
    feature('g3', 'bar', 900, 160, 600, 100),
    feature('g4', 'bar', 6900, 160, 600, 100),
    feature('g5', 'bar', 50, 2400, 600, 100, 90, 'West bar'),
    feature('g6', 'bar', 7750, 2400, 600, 100, 90, 'East bar'),
    feature('g7', 'exit', 15, 1100, 200, 30, 90),
    feature('g8', 'exit', 15, 3900, 200, 30, 90),
    feature('g9', 'exit', 7785, 1100, 200, 30, 90),
    feature('g10', 'exit', 7785, 3900, 200, 30, 90),
    feature('g11', 'exit', 2400, 4885, 200, 30),
    feature('g12', 'exit', 5400, 4885, 200, 30),
    feature('g13', 'pillar', 1800, 1300, 60, 60),
    feature('g14', 'pillar', 3600, 1300, 60, 60),
    feature('g15', 'pillar', 6000, 1300, 60, 60),
    feature('g16', 'pillar', 1800, 3500, 60, 60),
    feature('g17', 'pillar', 3600, 3500, 60, 60),
    feature('g18', 'pillar', 6000, 3500, 60, 60),
    feature('g19', 'area', 2400, 230, 400, 200, 0, 'Cake table'),
    feature('g20', 'area', 5400, 230, 400, 200, 0, 'Photo booth'),
  ];

  return { room: { ...DENSE_ROOM }, items, sections: [], features };
}

const WIDE_ROOM: Room = { name: 'Long gallery', w: 4400, l: 1000 };

/** A long gallery that fills A4's width, with an Exit among the tables' names on its far wall: its name goes to a margin too narrow for it, so the plan draws smaller. */
export function widePlan(): Plan {
  const items: Item[] = [];
  let n = 0;

  for (const y of [160, 430, 700])
    for (let x = 250; x + 125 <= WIDE_ROOM.w; x += 390) {
      n += 1;
      items.push(round(`w${n}`, String(n), x, y, (n * 5) % 9));
    }
  const features: Feature[] = [
    feature('h1', 'bar', 2200, 50, 500, 100),
    feature('h2', 'exit', 4100, 985, 200, 30),
  ];

  return { room: { ...WIDE_ROOM }, items, sections: [], features };
}

const TALL_ROOM: Room = { name: 'Garden room', w: 2400, l: 1800 };

export function lowExits(): Plan {
  const items: Item[] = [];
  let n = 0;

  for (let y = 200; y <= 1700; y += 250)
    for (let x = 400; x <= 2200; x += 300) {
      n += 1;
      items.push(round(`l${n}`, String(n), x, y, (n * 5) % 9));
    }
  for (let y = 1080; y <= 1700; y += 155) {
    n += 1;
    items.push({ ...round(`l${n}`, String(n), 150, y, (n * 5) % 9), d: 90 });
  }
  const features: Feature[] = [1380, 1460, 1540, 1620, 1700, 1780].map((y, index) =>
    feature(`e${index + 1}`, 'exit', 15, y, 70, 30, 90),
  );

  return { room: { ...TALL_ROOM }, items, sections: [], features };
}
