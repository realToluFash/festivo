import { type FloorItem, footprintOf, insideRoom, snapToGrid } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import {
  draggedTo,
  gripAt,
  gripOf,
  onGrid,
  placeOf,
  turnedOn,
  twistShown,
  twisting,
} from './seatingGrips.ts';

const room = { widthCm: 2000, lengthCm: 1500 };
const table = (change: Record<string, unknown>): FloorItem =>
  ({
    kind: 'table',
    one: {
      id: 't1',
      shape: 'round',
      seats: 8,
      endSeats: 0,
      widthCm: 180,
      lengthCm: 180,
      rotation: 0,
      xCm: 500,
      yCm: 400,
      unusableSeats: [],
      ...change,
    },
  }) as unknown as FloorItem;
const seat = { kind: 'seat', one: { id: 's1', xCm: 900, yCm: 900 } } as unknown as FloorItem;

describe('finding what a finger is on', () => {
  const grips = [table({}), table({ id: 't2', xCm: 1500 })].map((one) => gripOf(one, room));

  it('finds the table under a point, and nothing on the empty floor', () => {
    expect(gripAt(grips, [520, 410], 0)).toBe(0);
    expect(gripAt(grips, [1000, 1000], 0)).toBe(-1);
  });

  it('takes the nearer of two that both reach it', () => {
    const near = [table({}), table({ id: 't2', xCm: 800 })].map((one) => gripOf(one, room));

    expect(gripAt(near, [640, 400], 100)).toBe(0);
    expect(gripAt(near, [660, 400], 100)).toBe(1);
  });

  it('turns the point with a long table', () => {
    const long = { shape: 'rectangular', widthCm: 400, lengthCm: 80, rotation: 90 };

    expect(gripAt([gripOf(table(long), room)], [500, 580], 0)).toBe(0);
    expect(gripAt([gripOf(table(long), room)], [680, 400], 0)).toBe(-1);
  });

  it('reaches as far as its slop, and no further', () => {
    const edge = 500 + gripOf(table({}), room).half[0];

    expect(gripAt(grips, [edge + 24, 400], 24)).toBe(0);
    expect(gripAt(grips, [edge + 25, 400], 24)).toBe(-1);
  });
});

describe('a one-finger drag', () => {
  const grip = gripOf(table({}), room);

  it('moves by the finger at the zoom, on the grid or to the cm', () => {
    expect(draggedTo(grip, [123, -47], 0.5, 10)).toEqual([750, 310]);
    expect(draggedTo(grip, [123, -47], 0.5, null)).toEqual([746, 306]);
  });

  it('is held at the wall where the table still fits, as the demo has it', () => {
    expect(draggedTo(grip, [5000, 0], 1, 10)).toEqual([1860, 400]);
    expect(draggedTo(grip, [0, -5000], 1, 10)).toEqual([500, 140]);
  });

  it('stops a turned one at the wall on a whole centimetre, all the API takes, still inside', () => {
    const long = { shape: 'rectangular', widthCm: 180, lengthCm: 76, seats: 6 };

    for (let rotation = 0; rotation < 360; rotation += 15)
      for (const drag of [
        [-5000, -5000],
        [5000, 5000],
      ] as const) {
        const item = table({ ...long, rotation });
        const at = draggedTo(gripOf(item, room), drag, 1, 10);

        expect(at.every(Number.isInteger)).toBe(true);
        expect(insideRoom(footprintOf(item), room, at)).toBe(true);
      }
  });

  it('leaves one already past a wall where it is, and lets it come back in', () => {
    const out = gripOf(table({ xCm: 100 }), room);

    expect(draggedTo(out, [-50, 0], 1, null)).toEqual([100, 400]);
    expect(draggedTo(out, [90, 0], 1, null)).toEqual([190, 400]);
  });

  it('snaps to the grid the panel’s fields and the web snap to', () => {
    for (const cm of [0, 4, 5, 347, 1999.6])
      for (const units of ['metric', 'us'] as const) {
        expect(onGrid(cm, units === 'us' ? 15.24 : 10)).toBe(snapToGrid(cm, units, true));
        expect(onGrid(cm, null)).toBe(snapToGrid(cm, units, false));
      }
  });
});

describe('a two-finger twist', () => {
  it('is told from a pinch by its angle, with the fingers no nearer or further', () => {
    expect(twisting(12, 1.05)).toBe(true);
    expect(twisting(-12, 0.95)).toBe(true);
    expect(twisting(9, 1)).toBe(false);
    expect(twisting(40, 1.2)).toBe(false);
  });

  it('starts the item from still and has it with the fingers from 25°, with no jump between', () => {
    expect(twistShown(10)).toBe(0);
    expect(twistShown(-10)).toBeCloseTo(0);
    expect(twistShown(25)).toBe(25);
    expect(twistShown(-70)).toBe(-70);
    for (let at = -60; at < 60; at += 1)
      expect(Math.abs(twistShown(at + 1) - twistShown(at))).toBeLessThan(2);
  });

  it('goes on past half a circle, where the angle between two fingers starts again', () => {
    const near = (180 * Math.PI) / 180 - 0.01;

    expect(turnedOn(179, -near)).toBeCloseTo(180.57, 1);
    expect(turnedOn(-179, near)).toBeCloseTo(-180.57, 1);
    expect(turnedOn(350, 0.1)).toBeCloseTo(365.73, 1);
  });
});

it('keeps a seat, which does not turn, at no angle', () => {
  expect(placeOf(seat)).toEqual({ xCm: 900, yCm: 900, rotation: 0 });
  expect(gripOf(seat, room).turns).toBe(false);
  expect(gripOf(table({}), room).turns).toBe(false);
  expect(gripOf(table({ shape: 'square' }), room).turns).toBe(true);
});
