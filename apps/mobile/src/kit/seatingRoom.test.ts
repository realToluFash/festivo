import type { SeatingTable } from '@soirely/api-client';
import type { FloorItem } from '@soirely/domain';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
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
  tipArea,
  tipPlace,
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
    const floor = { room, items: [item] };
    const east = handlePoints(item, v, floor)[3]!;

    expect(handleAt(item, v, floor, east.x + 20, east.y - 20)).toBe(3);
    expect(handleAt(item, v, floor, 500, 400)).toBeNull();
  });
});

describe("a table's handles", () => {
  const v = { s: 1, ox: 0, oy: 0 };

  it("puts a round table's four at the corners of its frame, past its chairs", () => {
    const item = table({});

    expect(handlePoints(item, v, { room, items: [item] })).toEqual([
      { x: 334, y: 234 },
      { x: 666, y: 234 },
      { x: 666, y: 566 },
      { x: 334, y: 566 },
    ]);
  });

  it('holds a handle inside the wall, half a drawn handle in', () => {
    const item = table({ xCm: 100, yCm: 100 });
    const [corner] = handlePoints(item, v, { room, items: [item] });

    expect(corner).toEqual({ x: 12, y: 12 });
  });

  it("draws a handle in off a neighbour's chairs", () => {
    const item = table({});
    const alone = handlePoints(item, v, { room, items: [item] })[1]!;
    const near = handlePoints(item, v, {
      room,
      items: [item, table({ id: 't2', xCm: 666, yCm: 94 })],
    })[1]!;

    expect(near.x).toBeLessThan(alone.x);
  });
});

describe('a handle drag and a twist', () => {
  const v = { s: 1, ox: 0, oy: 0 };

  it('resizes only the side its handle pulls, mirrored about the middle', () => {
    const item = table({ shape: 'rectangular', widthCm: 180, lengthCm: 76 });
    const floor = { room, items: [item] };

    expect(resizedBy(item, 3, handlePoints(item, v, floor)[3]!, v, 646, 400)).toEqual({
      widthCm: 240,
      lengthCm: 76,
    });
  });

  it('keeps the size a handle is picked up at, its reach taken off', () => {
    const round = table({});
    const long = table({ shape: 'rectangular', widthCm: 180, lengthCm: 76 });
    const fit = { s: 0.285, ox: 0, oy: 0 };

    for (const [item, widthCm, lengthCm] of [
      [round, 180, 180],
      [long, 180, 76],
    ] as const)
      for (const view of [v, fit]) {
        const floor = { room, items: [item] };
        handlePoints(item, view, floor).forEach((h, i) => {
          const size = resizedBy(item, i, h, view, h.x, h.y)!;

          expect(size.widthCm).toBeCloseTo(widthCm, -1);
          expect(size.lengthCm).toBeCloseTo(lengthCm, -1);
        });
      }
  });

  it('keeps a round table round', () => {
    const item = table({});

    const floor = { room, items: [item] };

    expect(resizedBy(item, 1, handlePoints(item, v, floor)[1]!, v, 676, 234)).toEqual({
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

describe('tipPlace', () => {
  const area = { x: 0, y: 60, w: 700, h: 500 };
  const size = { w: 220, h: 26 };

  it('sits right of and below its point where that is whole', () => {
    expect(tipPlace({ x: 100, y: 200 }, size, area)).toEqual({ x: 126, y: 230 });
  });

  it('flips left at the same distance where the right edge would cut it', () => {
    expect(tipPlace({ x: 600, y: 200 }, size, area)).toEqual({ x: 354, y: 230 });
  });

  it('flips above at the same distance where the bottom edge would cut it', () => {
    expect(tipPlace({ x: 100, y: 520 }, size, area)).toEqual({ x: 126, y: 464 });
  });

  it('flips left and above in the bottom right corner', () => {
    expect(tipPlace({ x: 600, y: 520 }, size, area)).toEqual({ x: 354, y: 464 });
  });

  it('flips back right as the point moves away from the wall', () => {
    expect(tipPlace({ x: 454, y: 200 }, size, area).x).toBe(480);
    expect(tipPlace({ x: 455, y: 200 }, size, area).x).toBe(209);
  });

  it('sits against the edge it would cross where neither side fits', () => {
    expect(tipPlace({ x: 150, y: 200 }, { w: 260, h: 26 }, { ...area, w: 300 })).toEqual({
      x: 40,
      y: 230,
    });
  });

  it('never sits above the bar over the room', () => {
    expect(tipPlace({ x: 100, y: 20 }, size, area).y).toBe(60);
  });

  it('sits whole against the edge where its point is past it', () => {
    expect(tipPlace({ x: 780, y: 200 }, size, area).x).toBe(480);
    expect(tipPlace({ x: 100, y: 640 }, size, area).y).toBe(534);
  });

  it('keeps to the top where the area is shorter than the label', () => {
    expect(tipPlace({ x: 100, y: 200 }, size, { ...area, h: 10 }).y).toBe(60);
  });
});

describe('tipArea', () => {
  const box = { w: 700, h: 560 };

  it('runs from the bar over the room down to the higher of the controls at its foot', () => {
    expect(tipArea(box, 60, [488, 360])).toEqual({ x: 0, y: 60, w: 700, h: 300 });
    expect(tipArea(box, 0, [430, 488])).toEqual({ x: 0, y: 0, w: 700, h: 430 });
  });

  it('is the whole room with no bar and no controls measured', () => {
    expect(tipArea(box, 0, [])).toEqual({ x: 0, y: 0, w: 700, h: 560 });
  });

  it('has no height where the controls reach the bar', () => {
    expect(tipArea(box, 140, [120]).h).toBe(0);
  });

  it('flips the label above before it would reach the controls', () => {
    const size = { w: 220, h: 26 };
    const area = tipArea(box, 0, [488]);

    expect(tipPlace({ x: 100, y: 432 }, size, area).y).toBe(462);
    expect(tipPlace({ x: 100, y: 433 }, size, area).y).toBe(377);
  });

  it('is given the measured top of both groups of controls on the tablet', () => {
    const source = (name: string) =>
      readFileSync(join(__dirname, '../components/seating', name), 'utf8');
    const tablet = source('SeatingTablet.tsx');
    const group = (style: string, set: string) =>
      new RegExp(
        `<View\\s+style=\\{[^>]*styles\\.${style}\\b[^>]*onLayout=\\{\\(e\\) => ${set}\\(`,
      );

    expect(tablet).toMatch(group('bottomLeft', 'setAddTop'));
    expect(tablet).toMatch(group('bottomRight', 'setZoomTop'));
    expect(tablet).toContain('[builds ? addTop : null, zoomTop]');
    expect(tablet).toContain('footTops={footTops}');
    expect(source('SeatingRoomSurface.tsx')).toMatch(/area=\{tipArea\([^\n]*, footTops\)\}/);
  });
});
