import { describe, expect, it } from 'vitest';

import {
  type Anchor,
  type Box,
  PILL_STEP,
  clearStack,
  pillBox,
  roundPlaces,
  stackPlaces,
} from './pillStacks.ts';

const CANVAS: Box = { x0: 0, y0: 0, x1: 900, y1: 700 };
const TOP_LEFT = 0;
const TOP_RIGHT = 1;
const BOTTOM_LEFT = 2;

/** Five rings about a table at (cx, cy), each 5 px outside the last, as the desk draws them. */
function five(cx: number, cy: number): Anchor[][] {
  return [0, 1, 2, 3, 4].map((k) => roundPlaces(cx, cy, 60 + 5 * k));
}

function meets(a: Box, b: Box): boolean {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}

describe('a desk places a stack of pills at the first clear place (sc-146691)', () => {
  it('takes top left when nothing is there', () => {
    expect(clearStack(five(450, 350), CANVAS, [], [])).toBe(TOP_LEFT);
  });

  it('leaves one colleague’s pill at its ring’s top left when nothing is there', () => {
    const one = [roundPlaces(450, 350, 60)];

    expect(stackPlaces(one, clearStack(one, CANVAS, [], []))).toEqual([
      roundPlaces(450, 350, 60)[TOP_LEFT],
    ]);
  });

  it('passes over the bar under the view switch, and the view switch', () => {
    const stack = five(300, 260);
    const views: Box = { x0: 16, y0: 16, x1: 300, y1: 60 };
    const bar: Box = { x0: 12, y0: 72, x1: 440, y1: 124 };
    const i = clearStack(stack, CANVAS, [views, bar], []);

    expect(i).not.toBe(TOP_LEFT);
    expect(i).not.toBe(TOP_RIGHT);
    for (const p of stackPlaces(stack, i).map(pillBox)) {
      expect(meets(p, views)).toBe(false);
      expect(meets(p, bar)).toBe(false);
    }
  });

  it('passes over Saved and Print at the canvas’s top right', () => {
    const stack = five(700, 180);
    const print: Box = { x0: 600, y0: 16, x1: 884, y1: 60 };
    const i = clearStack(stack, CANVAS, [print], []);

    expect(i).not.toBe(TOP_LEFT);
    expect(i).not.toBe(TOP_RIGHT);
    for (const p of stackPlaces(stack, i).map(pillBox)) {
      expect(meets(p, print)).toBe(false);
    }
  });

  it('passes over the canvas’s edge, as a table by the room’s top wall', () => {
    const stack = five(300, 90);
    const i = clearStack(stack, CANVAS, [], []);

    expect(i).toBe(BOTTOM_LEFT);
    for (const p of stackPlaces(stack, i).map(pillBox)) {
      expect(p.y0).toBeGreaterThanOrEqual(0);
      expect(p.x0).toBeGreaterThanOrEqual(0);
    }
  });

  it('passes over a word on the plan', () => {
    const stack = five(450, 350);
    const name: Box = { x0: 330, y0: 250, x1: 420, y1: 300 };

    expect(clearStack(stack, CANVAS, [], [name])).toBe(TOP_RIGHT);
  });

  it('grows up from a top place and down from a bottom one, a pill a step', () => {
    const stack = five(450, 350);
    const up = stackPlaces(stack, TOP_LEFT);
    const down = stackPlaces(stack, BOTTOM_LEFT);

    up.slice(1).forEach((p, k) => expect(p.y).toBeLessThanOrEqual(up[k]!.y - PILL_STEP));
    down.slice(1).forEach((p, k) => expect(p.y).toBeGreaterThanOrEqual(down[k]!.y + PILL_STEP));
  });

  it('where no place fits, takes the one that leaves least off the canvas or under a tool', () => {
    const stack = five(70, 90);
    const canvas: Box = { x0: 0, y0: 0, x1: 900, y1: 200 };
    const lost = (at: number) =>
      stackPlaces(stack, at)
        .map(pillBox)
        .reduce((n, p) => {
          const w = Math.min(p.x1, canvas.x1) - Math.max(p.x0, canvas.x0);
          const h = Math.min(p.y1, canvas.y1) - Math.max(p.y0, canvas.y0);

          return n + (p.x1 - p.x0) * (p.y1 - p.y0) - Math.max(0, w) * Math.max(0, h);
        }, 0);
    const all = [0, 1, 2, 3, 4, 5].map(lost);
    const i = clearStack(stack, canvas, [], []);

    expect(Math.min(...all)).toBeGreaterThan(0);
    expect(lost(i)).toBe(Math.min(...all));
  });
});
