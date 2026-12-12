import type { Box } from './printFeatures.ts';
import type { Point } from './seating.ts';

type Segment = readonly [Point, Point];
type Stretch = readonly [number, number];

export const APART = 2.5;
const MOST_BENDS = 4;
const OFF = 0.5;

interface Node {
  across: boolean;
  line: number;
  through: number;
  low: number;
  high: number;
  parent: number | null;
  at: Point;
  depth: number;
  named: string;
}

function key(at: number): string {
  return at.toFixed(3);
}

function firstAbove(sorted: readonly number[], at: number): number {
  let low = 0;
  let high = sorted.length;

  while (low < high) {
    const middle = Math.floor((low + high) / 2);

    if (sorted[middle]! <= at) low = middle + 1;
    else high = middle;
  }
  return low;
}

function stops(low: number, high: number, values: readonly number[]): number[] {
  const once = new Map<string, number>();

  for (const value of values) if (value >= low && value <= high) once.set(key(value), value);
  return [...once.values()].sort((a, b) => a - b);
}

function near([from, to]: Segment, across: boolean, line: number): Stretch | null {
  const [a, b, c, d] = across ? [from[1], to[1], from[0], to[0]] : [from[0], to[0], from[1], to[1]];
  const low = line - APART;
  const high = line + APART;

  if (Math.max(a, b) <= low || Math.min(a, b) >= high) return null;
  const [first, last] =
    Math.abs(b - a) < 1e-9 ? [0, 1] : [(low - a) / (b - a), (high - a) / (b - a)];
  const start = c + Math.max(0, Math.min(first, last)) * (d - c);
  const end = c + Math.min(1, Math.max(first, last)) * (d - c);

  return [Math.min(start, end) - APART, Math.max(start, end) + APART];
}

/** sc-126590: a port of the build's MarginLine and MarginSearch; a margin line the build routes differently is a demo bug, so change both together. */
export class MarginRoutes {
  private readonly xs: number[];
  private readonly xNames: string[];
  private readonly ys: number[];
  private readonly yNames: string[];
  private readonly lastYs: number[];
  private readonly lastNames: string[];
  private readonly edges = new Map<string, number>();
  private readonly merged = new Map<string, [number[], number[]]>();

  constructor(
    private readonly walls: readonly Box[],
    private readonly drawn: readonly Segment[],
    room: Box,
    starts: readonly (readonly [number, number])[],
  ) {
    this.xs = stops(
      room.x0,
      room.x1,
      walls.flatMap((one) => [one.x0 - OFF, one.x1 + OFF]),
    );
    this.xNames = this.xs.map((x) => `v${key(x)}`);
    this.ys = stops(room.y0 - OFF, room.y1 + OFF, [
      ...walls.flatMap((one) => [one.y0 - OFF, one.y1 + OFF]),
      ...starts.map(([y]) => y),
    ]);
    this.yNames = this.ys.map((y) => `h${key(y)}`);
    this.lastYs = starts.map(([y]) => y).sort((a, b) => a - b);
    this.lastNames = this.lastYs.map((y) => `h${key(y)}`);
    for (const [y, edge] of starts) this.edges.set(key(y), edge);
  }

  from(dot: Point): MarginSearch {
    return new MarginSearch(dot, this);
  }

  get grid() {
    return {
      xs: this.xs,
      xNames: this.xNames,
      ys: this.ys,
      yNames: this.yNames,
      lastYs: this.lastYs,
      lastNames: this.lastNames,
      edges: this.edges,
    };
  }

  free(across: boolean, line: number, through: number, named: string): Stretch | null {
    let merged = this.merged.get(named);

    if (merged == null) {
      merged = this.join(across, line);
      this.merged.set(named, merged);
    }
    const [froms, tos] = merged;
    const after = firstAbove(froms, through);

    if (after > 0 && tos[after - 1]! >= through) return null;
    return [after > 0 ? tos[after - 1]! : -Infinity, froms[after] ?? Infinity];
  }

  private join(across: boolean, line: number): [number[], number[]] {
    const blocked: Stretch[] = [];

    for (const one of this.walls)
      if (across ? one.y0 < line && line < one.y1 : one.x0 < line && line < one.x1)
        blocked.push(across ? [one.x0, one.x1] : [one.y0, one.y1]);
    for (const one of this.drawn) {
      const close = near(one, across, line);

      if (close != null) blocked.push(close);
    }
    const froms: number[] = [];
    const tos: number[] = [];

    for (const [from, to] of blocked.sort((a, b) => a[0] - b[0])) {
      const last = tos.length - 1;

      if (last >= 0 && from <= tos[last]!) tos[last] = Math.max(tos[last]!, to);
      else {
        froms.push(from);
        tos.push(to);
      }
    }
    return [froms, tos];
  }
}

export class MarginSearch {
  private readonly nodes: Node[] = [];
  private readonly seen = new Map<string, Stretch[]>();
  private readonly found = new Map<string, Point[]>();
  private next = 0;
  private over = false;
  private readonly dotX: string;
  private readonly dotY: string;

  constructor(
    private readonly dot: Point,
    private readonly routes: MarginRoutes,
  ) {
    this.dotX = `v${key(dot[0])}`;
    this.dotY = `h${key(dot[1])}`;
    this.enter(true, dot[1], this.dotY, dot[0], null, dot);
    this.enter(false, dot[0], this.dotX, dot[1], null, dot);
  }

  to(row: number): Point[] | null {
    const named = key(row);

    while (!this.found.has(named)) if (!this.step()) return null;
    return this.found.get(named)!;
  }

  private step(): boolean {
    const grid = this.routes.grid;

    if (this.over || this.next >= this.nodes.length) {
      this.over = true;
      return false;
    }
    const at = this.next;

    this.next += 1;
    const { across, line, through, low, high, depth, named } = this.nodes[at]!;
    const row = named.slice(1);
    const edge = across ? grid.edges.get(row) : undefined;

    if (edge !== undefined && !this.found.has(row) && (edge < through ? low <= edge : high >= edge))
      this.found.set(row, [[edge, line], ...this.pathTo(at)]);
    if (this.found.size === grid.edges.size) {
      this.over = true;
      return false;
    }
    if (depth > MOST_BENDS || (across && depth === MOST_BENDS)) return true;
    const [turns, names] = across
      ? [grid.xs, grid.xNames]
      : depth === MOST_BENDS
        ? [grid.lastYs, grid.lastNames]
        : [grid.ys, grid.yNames];

    for (let i = firstAbove(turns, low); i < turns.length && turns[i]! < high; i += 1) {
      const turn = turns[i]!;
      const name = names[i]!;

      if (Math.abs(turn - through) <= 1e-6) continue;
      if ((this.seen.get(name) ?? []).some(([from, to]) => line > from && line < to)) continue;
      const free = this.routes.free(!across, turn, line, name);

      if (free != null) {
        this.seenOf(name).push(free);
        this.nodes.push({
          across: !across,
          line: turn,
          through: line,
          low: free[0],
          high: free[1],
          parent: at,
          at: across ? [turn, line] : [line, turn],
          depth: depth + 1,
          named: name,
        });
      }
    }
    const turn = across ? this.dot[0] : this.dot[1];

    if (turn > low && turn < high && Math.abs(turn - through) > 1e-6)
      this.enter(
        !across,
        turn,
        across ? this.dotX : this.dotY,
        line,
        at,
        across ? [turn, line] : [line, turn],
      );
    return true;
  }

  private seenOf(name: string): Stretch[] {
    let list = this.seen.get(name);

    if (list == null) {
      list = [];
      this.seen.set(name, list);
    }
    return list;
  }

  private enter(
    across: boolean,
    line: number,
    named: string,
    through: number,
    parent: number | null,
    at: Point,
  ): void {
    if ((this.seen.get(named) ?? []).some(([low, high]) => through > low && through < high)) return;
    const free = this.routes.free(across, line, through, named);

    if (free == null) return;
    this.seenOf(named).push(free);
    this.nodes.push({
      across,
      line,
      through,
      low: free[0],
      high: free[1],
      parent,
      at,
      depth: parent == null ? 1 : this.nodes[parent]!.depth + 1,
      named,
    });
  }

  private pathTo(at: number): Point[] {
    const points: Point[] = [];

    for (let node: number | null = at; node != null; node = this.nodes[node]!.parent)
      points.push(this.nodes[node]!.at);
    return points;
  }
}

export function within(a: Segment, b: Segment, by: number): boolean {
  return distance(a, b) < by;
}

function distance(a: Segment, b: Segment): number {
  if (crossing(a, b)) return 0;
  return Math.min(toSegment(a, b[0]), toSegment(a, b[1]), toSegment(b, a[0]), toSegment(b, a[1]));
}

function crossing([a, b]: Segment, [c, d]: Segment): boolean {
  const side = ([ax, ay]: Point, [bx, by]: Point, [cx, cy]: Point) =>
    Math.sign((bx - ax) * (cy - ay) - (by - ay) * (cx - ax));

  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}

function toSegment([[ax, ay], [bx, by]]: Segment, [px, py]: Point): number {
  const dx = bx - ax;
  const dy = by - ay;
  const t =
    dx === 0 && dy === 0
      ? 0
      : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));

  return Math.hypot(ax + t * dx - px, ay + t * dy - py);
}
