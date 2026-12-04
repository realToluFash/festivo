import type { Box } from './printFeatures.ts';
import type { Point } from './seating.ts';

/** Where a name's line must end: its last run along the row `at` (across) or the column `at`, reaching the name's `edge`. */
export interface Goal {
  across: boolean;
  at: number;
  edge: number;
}

interface Run {
  across: boolean;
  line: number;
  low: number;
  high: number;
  from: Point;
  parent: Run | null;
  runs: number;
}

const OFF = 0.5;
const MOST_RUNS = 5;

/** sc-111738, as the API's MarginSearch routes a margin name's line: from the dot, straight runs and right-angle bends, at most four, past no box, searched breadth first so each goal is reached with the fewest bends. Returns the path from the goal's edge to the dot, by goal. */
export function routes(
  dot: Point,
  boxes: readonly Box[],
  area: Box,
  goals: readonly Goal[],
): Map<Goal, Point[]> {
  const stops = (low: (one: Box) => number, high: (one: Box) => number, more: number[]) =>
    [...new Set([...boxes.flatMap((one) => [low(one) - OFF, high(one) + OFF]), ...more])].sort(
      (a, b) => a - b,
    );
  const xs = stops(
    (one) => one.x0,
    (one) => one.x1,
    [dot[0], ...goals.filter((one) => !one.across).map((one) => one.at)],
  );
  const ys = stops(
    (one) => one.y0,
    (one) => one.y1,
    [dot[1], ...goals.filter((one) => one.across).map((one) => one.at)],
  );
  const seen = new Map<string, [number, number][]>();
  const byLine = new Map<string, Goal[]>();

  for (const goal of goals) {
    const key = `${goal.across ? 'h' : 'v'}${goal.at}`;

    byLine.set(key, [...(byLine.get(key) ?? []), goal]);
  }
  const found = new Map<Goal, Point[]>();
  const queue: Run[] = [];
  const enter = (across: boolean, line: number, through: number, parent: Run | null) => {
    const key = `${across ? 'h' : 'v'}${line}`;

    if ((seen.get(key) ?? []).some(([low, high]) => through > low && through < high)) return;
    const free = stretch(boxes, area, across, line, through);

    if (free == null) return;
    seen.set(key, [...(seen.get(key) ?? []), free]);
    const run: Run = {
      across,
      line,
      low: free[0],
      high: free[1],
      from: parent == null ? dot : across ? [parent.line, line] : [line, parent.line],
      parent,
      runs: (parent?.runs ?? 0) + 1,
    };

    for (const goal of byLine.get(key) ?? [])
      if (!found.has(goal) && goal.edge >= run.low && goal.edge <= run.high)
        found.set(goal, pathOf(goal, run));
    queue.push(run);
  };

  enter(true, dot[1], dot[0], null);
  enter(false, dot[0], dot[1], null);
  for (let at = 0; at < queue.length && found.size < goals.length; at += 1) {
    const run = queue[at]!;

    if (run.runs >= MOST_RUNS) continue;
    const turns = run.across ? xs : ys;

    for (let i = firstAbove(turns, run.low); i < turns.length && turns[i]! < run.high; i += 1)
      enter(!run.across, turns[i]!, run.line, run);
  }
  return found;
}

function pathOf(goal: Goal, run: Run): Point[] {
  const points: Point[] = [goal.across ? [goal.edge, goal.at] : [goal.at, goal.edge]];

  for (let one: Run | null = run; one != null; one = one.parent) points.push(one.from);
  return points.filter(
    (point, i) => i === 0 || point[0] !== points[i - 1]![0] || point[1] !== points[i - 1]![1],
  );
}

function firstAbove(sorted: readonly number[], low: number): number {
  let lo = 0;
  let hi = sorted.length;

  while (lo < hi) {
    const mid = (lo + hi) >> 1;

    if (sorted[mid]! <= low) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** The stretch of the row (across) or column `line` through `through` that no box's inside blocks, within the area; null when `through` is inside a box. */
function stretch(
  boxes: readonly Box[],
  area: Box,
  across: boolean,
  line: number,
  through: number,
): [number, number] | null {
  let low = across ? area.x0 : area.y0;
  let high = across ? area.x1 : area.y1;

  if (line <= (across ? area.y0 : area.x0) || line >= (across ? area.y1 : area.x1)) return null;
  for (const one of boxes) {
    const [a0, a1, b0, b1] = across
      ? [one.y0, one.y1, one.x0, one.x1]
      : [one.x0, one.x1, one.y0, one.y1];

    if (line <= a0 || line >= a1) continue;
    if (through > b0 && through < b1) return null;
    if (b1 <= through) low = Math.max(low, b1);
    else high = Math.min(high, b0);
  }
  return through < low || through > high ? null : [low, high];
}
