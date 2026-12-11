import type { SeatingTable } from '@soirely/api-client';
import type { FloorItem } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import {
  TARGET,
  chairPoints,
  detailOf,
  draggedTo,
  fitRoom,
  handleAt,
  handlePoints,
  itemAt,
  itemTarget,
  percentOf,
  resizedBy,
  twisted,
  zoomAbout,
  zoomStep,
} from './seatingRoom.ts';

const table = (one: Partial<SeatingTable>): FloorItem => ({
  kind: 'table',
  one: {
    id: 't1',
    name: '1',
    sectionId: null,
    shape: 'round',
    seats: 10,
    widthCm: 180,
    lengthCm: 180,
    endSeats: 0,
    rotation: 0,
    xCm: 500,
    yCm: 400,
    unusableSeats: [],
    wheelchairSpaces: [],
    version: 1,
    changedBy: null,
    seated: [],
    ...one,
  },
});

const room = { widthCm: 2000, lengthCm: 1200 };
const box = { w: 1000, h: 700 };

describe('the zoom', () => {
  it('fits the whole room inside the box less the bars', () => {
    const v = fitRoom(box, room);

    expect(v.ox).toBeGreaterThanOrEqual(16);
    expect(v.ox + room.widthCm * v.s).toBeLessThanOrEqual(box.w - 16 + 1e-9);
    expect(v.oy).toBeGreaterThanOrEqual(72);
    expect(v.oy + room.lengthCm * v.s).toBeLessThanOrEqual(box.h - 76 + 1e-9);
  });

  it('runs 25% to 400% and no further, by pinch or by button', () => {
    const v = { s: 0.5, ox: 0, oy: 0 };

    expect(percentOf(zoomAbout(v, 100, 0, 0).s)).toBe(400);
    expect(percentOf(zoomAbout(v, 0.01, 0, 0).s)).toBe(25);
    expect(percentOf(zoomStep(v, true, box).s)).toBe(150);
    expect(percentOf(zoomStep(v, false, box).s)).toBe(75);
    expect(percentOf(zoomStep({ s: 2, ox: 0, oy: 0 }, true, box).s)).toBe(400);
  });

  it('keeps the point under the fingers where it was', () => {
    const v = { s: 0.5, ox: 40, oy: 60 };
    const z = zoomAbout(v, 2, 300, 200);

    expect((300 - z.ox) / z.s).toBeCloseTo((300 - v.ox) / v.s);
    expect((200 - z.oy) / z.s).toBeCloseTo((200 - v.oy) / v.s);
  });
});

describe('what is a target at each zoom', () => {
  it('draws chairs at Fit the room but makes each one a target only from 150%', () => {
    expect(detailOf(0.23)).toBe('out');
    expect(detailOf(0.25)).toBe('fit');
    expect(detailOf(0.5)).toBe('fit');
    expect(detailOf(0.75)).toBe('near');
  });

  it('never makes a table a target under 48 either way', () => {
    const small = itemTarget(table({ shape: 'cocktail', widthCm: 60, seats: 4 }), {
      s: 0.125,
      ox: 0,
      oy: 0,
    });

    expect(small.width).toBeGreaterThanOrEqual(TARGET);
    expect(small.height).toBeGreaterThanOrEqual(TARGET);
  });

  it('puts each chair where the drawing has it, turned with its table', () => {
    const points = chairPoints(
      table({ shape: 'rectangular', seats: 2, widthCm: 180, lengthCm: 76, rotation: 90 }),
      {
        s: 1,
        ox: 0,
        oy: 0,
      },
    );

    expect(points).toHaveLength(2);
    expect(points[0]!.x).toBeGreaterThan(500);
    expect(points[0]!.y).toBeCloseTo(400);
  });
});

describe('finding what a finger touched', () => {
  it('finds the table under a point, and nothing on the empty floor', () => {
    const items = [table({}), table({ id: 't2', xCm: 1500 })];

    expect(itemAt(items, [520, 410], 0)?.one.id).toBe('t1');
    expect(itemAt(items, [1000, 1000], 0)).toBeNull();
  });

  it('finds a handle by its 48 target', () => {
    const item = table({ shape: 'rectangular', widthCm: 180, lengthCm: 76 });
    const v = { s: 1, ox: 0, oy: 0 };
    const east = handlePoints(item, v)[3]!;

    expect(handleAt(item, v, east.x + 20, east.y - 20)).toBe(3);
    expect(handleAt(item, v, 500, 400)).toBeNull();
  });
});

describe('a handle drag and a twist', () => {
  it('resizes only the side its handle pulls, mirrored about the middle', () => {
    const item = table({ shape: 'rectangular', widthCm: 180, lengthCm: 76 });

    expect(resizedBy(item, 3, { s: 1, ox: 0, oy: 0 }, 620, 400)).toEqual({
      widthCm: 240,
      lengthCm: 76,
    });
  });

  it('keeps a round table round', () => {
    expect(resizedBy(table({}), 1, { s: 1, ox: 0, oy: 0 }, 600, 400)).toEqual({
      widthCm: 200,
      lengthCm: 200,
    });
  });

  it('turns in 15° steps within a whole turn', () => {
    expect(twisted(0, 22)).toBe(15);
    expect(twisted(0, -20)).toBe(345);
    expect(twisted(345, 16)).toBe(0);
  });
});

describe('a one-finger drag', () => {
  const tenCm = (cm: number) => Math.round(cm / 10) * 10;

  it('moves by the finger at the zoom, snapped to the grid', () => {
    expect(draggedTo(table({}), [123, -47], 0.5, tenCm, room)).toEqual([750, 310]);
  });

  it('is held at the wall where the table still fits, as the demo has it', () => {
    expect(draggedTo(table({}), [5000, 0], 1, tenCm, room)).toEqual([1860, 400]);
    expect(draggedTo(table({}), [0, -5000], 1, tenCm, room)).toEqual([500, 140]);
  });
});
