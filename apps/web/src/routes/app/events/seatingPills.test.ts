import { type ColleagueRing, type SeatingTable } from '@soirely/api-client';
import { type FloorBox } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { NAME_LINE } from './seatingCaption.ts';
import { AT_100 } from './seatingDraw.ts';
import { type FloorItem } from './seatingItems.ts';
import {
  type Anchor,
  PILL_STEP,
  chairKey,
  clearStack,
  nameBox,
  pillBox,
  placePills,
  ringStacks,
  roundPlaces,
  stackPlaces,
} from './seatingPills.ts';

const CANVAS: FloorBox = { x0: 0, y0: 0, x1: 900, y1: 700 };
const CANVAS_AT_FIT: FloorBox = { x0: 0, y0: 0, x1: 878, y1: 820 };
const TOP_LEFT = 0;
const TOP_RIGHT = 1;
const BOTTOM_LEFT = 2;

/** Five rings about a table at (cx, cy), each 5 px outside the last, as the desk draws them. */
function five(cx: number, cy: number): Anchor[][] {
  return [0, 1, 2, 3, 4].map((k) => roundPlaces(cx, cy, 60 + 5 * k));
}

function meets(a: FloorBox, b: FloorBox): boolean {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}

function offCanvas(stack: Anchor[][], at: number, canvas: FloorBox): number {
  return stackPlaces(stack, at)
    .map(pillBox)
    .reduce((n, p) => {
      const w = Math.min(p.x1, canvas.x1) - Math.max(p.x0, canvas.x0);
      const h = Math.min(p.y1, canvas.y1) - Math.max(p.y0, canvas.y0);

      return n + (p.x1 - p.x0) * (p.y1 - p.y0) - Math.max(0, w) * Math.max(0, h);
    }, 0);
}

function table(xCm: number, yCm: number): FloorItem {
  return {
    kind: 'table',
    one: {
      id: 't1',
      name: 'Table 1',
      sectionId: null,
      shape: 'round',
      seats: 10,
      widthCm: 180,
      lengthCm: 180,
      endSeats: 0,
      rotation: 0,
      xCm,
      yCm,
      unusableSeats: [],
      wheelchairSpaces: [],
      version: 1,
      changedBy: null,
    } as unknown as SeatingTable,
  } as FloorItem;
}

function ring(userId: string, tone: number, chair: number | null = null): ColleagueRing {
  return {
    userId,
    name: userId,
    initials: userId.slice(0, 2),
    tone,
    editor: true,
    chair,
  } as ColleagueRing;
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
    const views: FloorBox = { x0: 16, y0: 16, x1: 300, y1: 60 };
    const bar: FloorBox = { x0: 12, y0: 72, x1: 440, y1: 124 };
    const i = clearStack(stack, CANVAS, [views, bar], []);

    expect([TOP_LEFT, TOP_RIGHT]).not.toContain(i);
    for (const p of stackPlaces(stack, i).map(pillBox)) {
      expect(meets(p, views)).toBe(false);
      expect(meets(p, bar)).toBe(false);
    }
  });

  it('passes over Saved and Print at the canvas’s top right', () => {
    const stack = five(700, 180);
    const print: FloorBox = { x0: 600, y0: 16, x1: 884, y1: 60 };
    const i = clearStack(stack, CANVAS, [print], []);

    expect([TOP_LEFT, TOP_RIGHT]).not.toContain(i);
    for (const p of stackPlaces(stack, i).map(pillBox)) expect(meets(p, print)).toBe(false);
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
    const name: FloorBox = { x0: 330, y0: 250, x1: 420, y1: 300 };

    expect(clearStack(five(450, 350), CANVAS, [], [name])).toBe(TOP_RIGHT);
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
    const canvas: FloorBox = { x0: 0, y0: 0, x1: 900, y1: 200 };
    const all = [0, 1, 2, 3, 4, 5].map((at) => offCanvas(stack, at, canvas));
    const i = clearStack(stack, canvas, [], []);

    expect(Math.min(...all)).toBeGreaterThan(0);
    expect(offCanvas(stack, i, canvas)).toBe(Math.min(...all));
  });
});

describe('the Floor plan places every stack in reading order (sc-146691)', () => {
  const s = AT_100;

  it('puts a chosen chair’s stack about that chair, clear of the table’s own stack', () => {
    const item = table(900, 900);
    const rings = [ring('PS', 0), ring('AS', 1), ring('JM', 2, 2), ring('TB', 3, 2)];
    const stacks = ringStacks(item, rings, s, 0, 0, false);

    expect(stacks.map((one) => one.key)).toEqual(['t1', chairKey('t1', 2)]);
    expect(stacks[0]!.places).toHaveLength(2);
    expect(stacks[1]!.places).toHaveLength(2);

    const placed = placePills(stacks, CANVAS, [], []);
    const onTable = placed.get('t1')!.map(pillBox);
    const onChair = placed.get(chairKey('t1', 2))!.map(pillBox);

    for (const a of onChair) for (const b of onTable) expect(meets(a, b)).toBe(false);
  });

  it('takes the clear bottom left for a chair’s stack whose top places meet its own table’s name, at any pan (qa2, #152252)', () => {
    const item = table(1200, 140);
    const rings = [ring('PS', 0, 6), ring('AS', 1, 6), ring('JM', 2, 6)];
    const at64 = 0.32;
    const ox = 51.06;

    for (let step = 0; step < 1400; step += 1) {
      const oy = 140 + step * 0.0073 + Math.PI / 1000;
      const stacks = ringStacks(item, rings, at64, ox, oy, false);
      const name = nameBox(item, 'Table 1', at64, ox, oy, true)!;
      const chair = stacks.find((one) => one.key === chairKey('t1', 6))!;

      expect(
        stackPlaces(chair.places, TOP_LEFT)
          .map(pillBox)
          .some((p) => meets(p, name)),
      ).toBe(true);
      expect(placePills(stacks, CANVAS_AT_FIT, [], [name]).get(chair.key)).toEqual(
        stackPlaces(chair.places, BOTTOM_LEFT),
      );
    }
  });

  it('takes both lines of a single seat’s name broken at the canvas’s edge (sc-224520)', () => {
    const seat = { kind: 'seat', one: { id: 's1', xCm: 180, yCm: 600 } } as FloorItem;
    const whole = nameBox(seat, 'By the door', 0.125, -6, 0, false)!;
    const broken = nameBox(seat, 'By the door', 0.125, -6, 0, false, 288)!;

    expect(whole.x0).toBeLessThan(0);
    expect(broken.x0).toBe(4);
    expect(broken.y0).toBe(whole.y0);
    expect(broken.y1).toBe(whole.y1 + NAME_LINE);
  });

  it('rings every colleague on the table itself below 50%, where no chair is drawn', () => {
    const stacks = ringStacks(table(900, 900), [ring('PS', 0), ring('JM', 1, 2)], 0.2, 0, 0, false);

    expect(stacks.map((one) => one.key)).toEqual(['t1']);
    expect(stacks[0]!.places).toHaveLength(2);
  });

  it('five colleagues on a table by the room’s top wall, under the bar, all go below it', () => {
    const item = table(600, 150);
    const rings = ['PS', 'AS', 'JM', 'TB', 'NE'].map((who, k) => ring(who, k));
    const bar: FloorBox = { x0: 12, y0: 0, x1: 600, y1: 110 };
    const placed = placePills(ringStacks(item, rings, s, 40, 60, false), CANVAS, [bar], []);
    const pills = placed.get('t1')!.map(pillBox);

    expect(pills).toHaveLength(5);
    for (const p of pills) {
      expect(meets(p, bar)).toBe(false);
      expect(p.y1).toBeLessThanOrEqual(CANVAS.y1);
    }
  });
});
