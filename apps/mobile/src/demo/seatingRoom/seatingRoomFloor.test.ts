import type { SeatingPlan, SingleSeat } from '@soirely/api-client';
import { floorItems, footprintOf, insideRoom, overlappingIds } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { listRows } from '../../kit/seatingList.ts';
import { placeName } from '../../kit/seatingWords.ts';
import { featureBox, nearestFree } from './seatingRoomFloor.ts';
import { type Answer, PRESETS, startedPlan } from './seatingRoomRules.ts';
import { FULL_ROOM, WEDDING, onIPad, onPhone, phonePlan } from './seatingRoomSample.ts';
import { addTable } from './seatingRoomTables.ts';
import { ok } from './seatingRoomTesting.ts';
import { speechIn } from './seatingRoomWords.ts';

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

  it('keeps a table thirty centimetres off a stage', () => {
    const added = planOf(addTable(withStage, 'round', onIPad('a')));
    expect(added.tables[0]).toMatchObject({ xCm: 1200, yCm: 1220 });
  });
});

describe('a table on a phone', () => {
  const at = ({ tables }: SeatingPlan) => tables.map((one) => [one.xCm, one.yCm]);

  it('goes beside the last one, tightly if it must, before a new row starts below', () => {
    expect(at(FULL_ROOM)).toEqual([
      [140, 140],
      [420, 140],
      [140, 470],
      [420, 470],
    ]);
  });

  it.each(PRESETS)('is listed in the order it was added, until $key is full', (preset) => {
    let plan = startedPlan('p', { roomName: null, ...preset }, []);
    for (let n = 1; ; n += 1) {
      const added = addTable(plan, 'round', onPhone(`t${n}`));
      if (added.kind !== 'done') break;
      plan = added.plan;
    }

    expect(plan.tables.length).toBeGreaterThan(3);
    expect(listRows(plan).map((row) => placeName(speechIn('en').t, row))).toEqual(
      plan.tables.map((_, index) => `Table ${index + 1}`),
    );
  });

  it('joins the row a plan made elsewhere has, goes below it, then takes what is free above', () => {
    const made = planOf(addTable(phonePlan(0), 'round', onIPad('middle')));
    const filled = Array.from({ length: 7 }).reduce<SeatingPlan>(
      (plan, _, n) => planOf(addTable(plan, 'round', onPhone(`t${n}`))),
      made,
    );

    expect(at(filled)).toEqual([
      [500, 750],
      [140, 750],
      [830, 750],
      [140, 1080],
      [470, 1080],
      [800, 1080],
      [140, 1360],
      [420, 1360],
    ]);
  });

  it('stays inside the room beside a shallower table', () => {
    const plan = planOf(addTable(phonePlan(0), 'cocktail', onPhone('small')));
    const next = planOf(addTable(plan, 'round', onPhone('large')));

    expect(overlappingIds(next)).toEqual(new Set());
    expect(floorItems(next).every((item) => insideRoom(footprintOf(item), next))).toBe(true);
  });
});

describe('landmarks', () => {
  it('turns a landmark’s box with it, and an oval’s by its curve', () => {
    const stage = { ...WEDDING.features[0]!, xCm: 0, yCm: 0, widthCm: 200, lengthCm: 100 };
    const across = (feature: typeof stage) => Math.round(featureBox(feature).x1);

    expect(across({ ...stage, rotation: 90 })).toBe(50);
    expect(across({ ...stage, rotation: 45 })).toBe(106);
    expect(across({ ...stage, rotation: 45, shape: 'oval' })).toBe(79);
  });
});
