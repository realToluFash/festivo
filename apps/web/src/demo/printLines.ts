import {
  type Box,
  type Chip,
  type Fit,
  type Solid,
  chipBox,
  crosses,
  cuts,
  grown,
  meets,
  segmentsOf,
} from './printFeatures.ts';
import { type Item, type Plan, type Point, CHAIR_R, chairsOf, turn } from './seating.ts';

export const LINE_PT = 0.75;
export const DOT_R = 1.6;
/** Two lines keep this much between their centres, so 0.45 pt of white shows between them. */
const LINE_ROOM = 1.2;
const PART_ROOM = 0.3 + LINE_PT / 2;
const BEND = 3;
/** A line passing this close to another item squeezes past it, and costs as much as this much more line: a line goes the way that passes fewest tables. */
const SQUEEZE = 3;
const SQUEEZE_COST = 12;
/** A line shorter than this reads as a mark, not a line. */
const SHORTEST = 4;
const NEAR_X = 30;
const NEAR_Y = 30;
const FAR = 200;

type Segment = readonly [Point, Point];

export interface Part {
  owner: string;
  top: boolean;
  round: boolean;
  x: number;
  y: number;
  r: number;
  box: Box;
}

export function partsOf(plan: Plan, fit: Fit): Part[] {
  const out: Part[] = [];

  for (const item of plan.items) {
    const cx = fit.ox + item.x * fit.s;
    const cy = fit.oy + item.y * fit.s;
    const chairR = CHAIR_R * fit.s;

    if (item.kind === 'round' || item.kind === 'cocktail') {
      const r = ((item.d ?? 180) / 2) * fit.s;

      out.push({ owner: item.id, top: true, round: true, x: cx, y: cy, r, box: square(cx, cy, r) });
    } else if (item.kind === 'rect' || item.kind === 'head') {
      const w = ((item.w ?? 180) / 2) * fit.s;
      const l = ((item.l ?? 76) / 2) * fit.s;
      const corners = (
        [
          [-w, -l],
          [w, -l],
          [w, l],
          [-w, l],
        ] as Point[]
      ).map((one) => turn(one, item.rot));
      const box = {
        x0: cx + Math.min(...corners.map(([x]) => x)),
        y0: cy + Math.min(...corners.map(([, y]) => y)),
        x1: cx + Math.max(...corners.map(([x]) => x)),
        y1: cy + Math.max(...corners.map(([, y]) => y)),
      };

      out.push({ owner: item.id, top: true, round: false, x: cx, y: cy, r: 0, box });
    }
    for (const point of chairsOf(item)) {
      const [px, py] = turn(point, item.rot);
      const x = cx + px * fit.s;
      const y = cy + py * fit.s;

      out.push({
        owner: item.id,
        top: false,
        round: true,
        x,
        y,
        r: chairR,
        box: square(x, y, chairR),
      });
    }
  }
  return out;
}

export class Spatial<T> {
  private readonly cells = new Map<string, T[]>();

  add(box: Box, one: T): void {
    for (const cell of cellsOf(box)) {
      const list = this.cells.get(cell);

      if (list == null) this.cells.set(cell, [one]);
      else list.push(one);
    }
  }

  near(box: Box): Set<T> {
    const out = new Set<T>();

    for (const cell of cellsOf(box)) for (const one of this.cells.get(cell) ?? []) out.add(one);
    return out;
  }
}

export function solidBox(solid: Solid): Box {
  return solid.round ? square(solid.x, solid.y, solid.r) : solid;
}

function square(x: number, y: number, r: number): Box {
  return { x0: x - r, y0: y - r, x1: x + r, y1: y + r };
}

/** Where a line ends on its item: a table's or a seat's centre, a row's middle chair. */
export function dotOf(item: Item, fit: Fit): Point {
  const cx = fit.ox + item.x * fit.s;
  const cy = fit.oy + item.y * fit.s;

  if (item.kind !== 'row') return [cx, cy];
  const chairs = chairsOf(item);
  const [px, py] = turn(chairs[Math.floor((chairs.length - 1) / 2)] ?? [0, 0], item.rot);

  return [cx + px * fit.s, cy + py * fit.s];
}

export function toSegment([ax, ay]: Point, [bx, by]: Point, [px, py]: Point): number {
  const dx = bx - ax;
  const dy = by - ay;
  const t =
    dx === 0 && dy === 0
      ? 0
      : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));

  return Math.hypot(ax + t * dx - px, ay + t * dy - py);
}

export function apart(a: Segment, b: Segment): number {
  if (meets(a, b)) return 0;
  return Math.min(
    toSegment(a[0], a[1], b[0]),
    toSegment(a[0], a[1], b[1]),
    toSegment(b[0], b[1], a[0]),
    toSegment(b[0], b[1], a[1]),
  );
}

function boxOfSegment([[ax, ay], [bx, by]]: Segment, room: number): Box {
  return {
    x0: Math.min(ax, bx) - room,
    y0: Math.min(ay, by) - room,
    x1: Math.max(ax, bx) + room,
    y1: Math.max(ay, by) + room,
  };
}

function length(path: readonly Point[]): number {
  return segmentsOf(path).reduce(
    (sum, [[ax, ay], [bx, by]]) => sum + Math.hypot(bx - ax, by - ay),
    0,
  );
}

function within(box: Box, [x, y]: Point): boolean {
  return x >= box.x0 && x <= box.x1 && y >= box.y0 && y <= box.y1;
}

function exitOf(box: Box, [tx, ty]: Point, by: number): Point {
  const cx = (box.x0 + box.x1) / 2;
  const cy = (box.y0 + box.y1) / 2;
  const hw = (box.x1 - box.x0) / 2 + by;
  const hh = (box.y1 - box.y0) / 2 + by;
  const dx = tx - cx;
  const dy = ty - cy;
  const t = Math.min(
    dx === 0 ? Infinity : hw / Math.abs(dx),
    dy === 0 ? Infinity : hh / Math.abs(dy),
  );

  return [cx + dx * t, cy + dy * t];
}

export interface Placed {
  box: Box;
  leader: Point[] | null;
}

export interface LineRoom {
  parts: Part[];
  chips: readonly Chip[];
  placed: Placed[];
}

const CELL = 16;

interface Obstacles {
  cells: Map<string, Part[]>;
  lines: Spatial<Segment>;
  boxes: Spatial<Box>;
}

function cellsOf(box: Box): string[] {
  const out: string[] = [];

  for (let i = Math.floor(box.x0 / CELL); i <= Math.floor(box.x1 / CELL); i += 1)
    for (let j = Math.floor(box.y0 / CELL); j <= Math.floor(box.y1 / CELL); j += 1)
      out.push(`${i},${j}`);
  return out;
}

function obstaclesOf(room: LineRoom): Obstacles {
  const cells = new Map<string, Part[]>();
  const lines = new Spatial<Segment>();
  const boxes = new Spatial<Box>();

  for (const part of room.parts)
    for (const cell of cellsOf(part.box)) {
      const list = cells.get(cell);

      if (list == null) cells.set(cell, [part]);
      else list.push(part);
    }
  for (const segment of [
    ...room.placed.flatMap((one) => segmentsOf(one.leader)),
    ...room.chips.flatMap((one) => segmentsOf(one.leader)),
  ])
    lines.add(boxOfSegment(segment, LINE_ROOM), segment);
  for (const box of [
    ...room.placed.map((one) => grown(one.box, 0.5)),
    ...room.chips.map((one) => grown(chipBox(one.x, one.y, one.w, one.h), 1)),
  ])
    boxes.add(box, box);
  return { cells, lines, boxes };
}

/** Whether a line from a reference to its item runs clear: of every other item's top (and, unless `overChairs`, chair), of every reference, name and chip, and at least 1.2 pt from every other line, crossing none. Clear, it gives how many other items the line squeezes past; else -1. */
function clearOf(
  path: readonly Point[],
  owner: string,
  near: Obstacles,
  overChairs: boolean,
): number {
  const squeezed = new Set<string>();

  for (const segment of segmentsOf(path)) {
    const span = boxOfSegment(segment, PART_ROOM + SQUEEZE);
    const seen = new Set<Part>();

    for (const cell of cellsOf(span))
      for (const part of near.cells.get(cell) ?? []) {
        if (seen.has(part) || part.owner === owner) continue;
        seen.add(part);
        if (!crosses(span, part.box)) continue;
        const gap = part.round
          ? toSegment(segment[0], segment[1], [part.x, part.y]) - part.r
          : cuts(segment, grown(part.box, PART_ROOM))
            ? 0
            : SQUEEZE;

        if (gap < PART_ROOM && !(overChairs && !part.top)) return -1;
        if (gap < PART_ROOM + SQUEEZE) squeezed.add(part.owner);
      }
    const reach = boxOfSegment(segment, 0);

    for (const box of near.boxes.near(reach)) if (cuts(segment, box)) return -1;
    for (const other of near.lines.near(reach)) if (apart(segment, other) < LINE_ROOM) return -1;
  }
  return squeezed.size;
}

interface Spot {
  x: number;
  y: number;
  cost: number;
}

function steps(near: number, far: number, fine: number, coarse: number): number[] {
  const out = [0];

  for (let at = fine; at <= near; at += fine) out.push(at, -at);
  for (let at = near + coarse; at <= far; at += coarse) out.push(at, -at);
  return out;
}

const DX = steps(NEAR_X, 160, 1.2, 4);
const DY = steps(NEAR_Y, FAR, 1.5, 4);

/** Places one reference off its item: the nearest spot whose box is clear and whose line reaches the dot straight, or with one bend along an aisle. */
export function routeOne(
  dot: Point,
  w: number,
  h: number,
  owner: string,
  room: LineRoom,
  boxClear: (box: Box) => boolean,
): Placed | null {
  const spots: Spot[] = [];

  for (const dx of DX)
    for (const dy of DY) {
      const reach = Math.hypot(dx, dy);

      if (Math.abs(dx) < w / 2 + DOT_R + 1 && Math.abs(dy) < h / 2 + DOT_R + 1) continue;
      spots.push({ x: dot[0] + dx, y: dot[1] + dy, cost: reach });
    }
  spots.sort((a, b) => a.cost - b.cost);
  const near = obstaclesOf(room);
  const close = spots.filter(
    (spot) => Math.abs(spot.x - dot[0]) <= 40 && Math.abs(spot.y - dot[1]) <= 60,
  );

  return (
    nearest(close, dot, w, h, owner, near, boxClear, false) ??
    nearest(spots, dot, w, h, owner, near, boxClear, false) ??
    nearest(spots, dot, w, h, owner, near, boxClear, true)
  );
}

function nearest(
  spots: readonly Spot[],
  dot: Point,
  w: number,
  h: number,
  owner: string,
  near: Obstacles,
  boxClear: (box: Box) => boolean,
  overChairs: boolean,
): Placed | null {
  let best: (Placed & { cost: number }) | null = null;

  for (const spot of spots) {
    if (best != null && spot.cost > best.cost) break;
    const box = { x0: spot.x - w / 2, y0: spot.y - h / 2, x1: spot.x + w / 2, y1: spot.y + h / 2 };

    if (!boxClear(box)) continue;
    const straight: Point[] = [exitOf(box, dot, 1), dot];
    const down: Point = [spot.x, dot[1]];
    const across: Point = [dot[0], spot.y];
    const bent = Math.abs(spot.x - dot[0]) + Math.abs(spot.y - dot[1]) + BEND;
    const options: [Point[], number][] = [[straight, spot.cost]];

    for (const corner of [down, across])
      if (!within(grown(box, 1), corner) && corner.some((v, at) => v !== dot[at]))
        options.push([[exitOf(box, corner, 1), corner, dot], bent]);

    for (const [path, cost] of options.sort((a, b) => a[1] - b[1])) {
      if (best != null && cost >= best.cost) break;
      if (length(path) < SHORTEST) continue;
      const squeezed = clearOf(path, owner, near, overChairs);

      if (squeezed >= 0 && (best == null || cost + squeezed * SQUEEZE_COST < best.cost))
        best = { box, leader: path, cost: cost + squeezed * SQUEEZE_COST };
    }
  }
  return best == null ? null : { box: best.box, leader: best.leader };
}
