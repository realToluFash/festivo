import type { SingleSeat } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import { cutByWalls, featureBox, nearestFree } from './seatingRoomFloor.ts';
import { type Answer, startedPlan } from './seatingRoomRules.ts';
import { WEDDING, onPhone, phonePlan } from './seatingRoomSample.ts';
import { addTable, duplicateTable } from './seatingRoomTables.ts';
import { ok } from './seatingRoomTesting.ts';

const planOf = (answer: Answer) => ok(answer).plan;

describe('where the API’s own tests put things', () => {
  const room = (widthCm: number, lengthCm: number) =>
    startedPlan('p', { roomName: null, widthCm, lengthCm }, []);
  const single = (id: string, xCm: number, yCm: number): SingleSeat => ({
    id,
    name: id,
    sectionId: null,
    xCm,
    yCm,
    unusable: false,
    version: 1,
    changedBy: null,
    seated: [],
  });
  const beside = (widthCm: number, at: number) => {
    const plan = { ...room(widthCm, 100), singleSeats: [single('there', at, 50)] };

    return nearestFree(plan, { kind: 'seat', one: single('new', 0, 0) }, [at, 50]);
  };
  const withStage = {
    ...room(2400, 1800),
    features: [{ ...WEDDING.features[0]!, xCm: 1200, yCm: 900, widthCm: 600, lengthCm: 300 }],
  };

  it('keeps a single seat’s name clear, then settles for no overlap, then has no spot', () => {
    expect(beside(1000, 500)).toEqual([750, 50]);
    expect(beside(500, 250)).toEqual([300, 50]);
    expect(beside(60, 30)).toBeNull();
  });

  it('keeps a table and its copy thirty centimetres off a stage', () => {
    const added = planOf(addTable(withStage, 'round', onPhone('a')));
    expect(added.tables[0]).toMatchObject({ xCm: 1200, yCm: 1220 });

    const moved = { ...added, tables: [{ ...added.tables[0]!, xCm: 1200, yCm: 300 }] };
    const copied = planOf(duplicateTable(moved, 'a', onPhone('b')));
    expect(copied.tables[1]).toMatchObject({ xCm: 1530, yCm: 580 });
  });
});

describe('a table on a phone', () => {
  it('lands in the middle, then below, above and to the right', () => {
    const at = phonePlan(4).tables.map((one) => [one.xCm, one.yCm]);

    expect(at).toEqual([
      [500, 750],
      [500, 1080],
      [500, 420],
      [830, 750],
    ]);
  });

  it('takes one starting point, so a corner can stand in for the middle', () => {
    const corner = { ...onPhone('a'), startsAt: () => [140, 140] as const };
    const one = planOf(addTable(phonePlan(0, SMALLEST), 'round', corner));
    const two = planOf(addTable(one, 'round', { ...corner, id: 'b' }));

    expect(one.tables[0]).toMatchObject({ xCm: 140, yCm: 140 });
    expect(two.tables).toHaveLength(2);
  });
});

const SMALLEST = { roomName: null, widthCm: 600, lengthCm: 800 };

describe('walls and landmarks', () => {
  it('cuts what a wall moving in would cross, and nothing for one moving out', () => {
    expect(cutByWalls(WEDDING, { widthCm: 1000, lengthCm: 1500 })).toHaveLength(10);
    expect(cutByWalls(WEDDING, { widthCm: 3000, lengthCm: 1800 })).toEqual([]);
  });

  it('turns a landmark’s box with it, and an oval’s by its curve', () => {
    const stage = { ...WEDDING.features[0]!, xCm: 0, yCm: 0, widthCm: 200, lengthCm: 100 };
    const across = (feature: typeof stage) => Math.round(featureBox(feature).x1);

    expect(across({ ...stage, rotation: 90 })).toBe(50);
    expect(across({ ...stage, rotation: 45 })).toBe(106);
    expect(across({ ...stage, rotation: 45, shape: 'oval' })).toBe(79);
  });
});
