import type { SeatingPlan } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import { clearSeats, cutByWalls, duplicateTable, resizeRoom } from './seatingRoomArrange.ts';
import { countsOf } from './seatingRoomRules.ts';
import { WEDDING, table } from './seatingRoomSample.ts';
import { ok } from './seatingRoomTesting.ts';
import { tableNamed } from './seatingRoomWords.ts';

const copied = (plan: SeatingPlan, id: string) =>
  ok(duplicateTable(plan, id, 'copy', tableNamed('en'))).plan.tables.at(-1)!;

describe('a copy of a table', () => {
  it('has nobody at it, and the next name', () => {
    expect(copied(WEDDING, table(10))).toMatchObject({
      name: 'Table 11',
      sectionId: 'garden',
      unusableSeats: [10],
      seated: [],
    });
  });

  it('stands thirty centimetres off a stage', () => {
    const [stage] = WEDDING.features;
    const [one] = WEDDING.tables.filter(({ shape }) => shape === 'round');
    const plan = {
      ...WEDDING,
      features: [{ ...stage!, xCm: 1200, yCm: 900, widthCm: 600, lengthCm: 300 }],
      tables: [{ ...one!, seats: 10, xCm: 1200, yCm: 300 }],
      guests: [],
    };

    expect(copied(plan, one!.id)).toMatchObject({ xCm: 1530, yCm: 580 });
  });
});

it('sends everyone at a cleared table back, held companions too', () => {
  const { plan, moves } = clearSeats(WEDDING, table(5));
  expect(moves).toHaveLength(8);
  expect(countsOf(plan)).toMatchObject({ withoutSeat: 48, held: 1 });
});

describe('walls', () => {
  const smaller = { roomName: 'Main hall', widthCm: 1000, lengthCm: 1500 };

  it('cut what they would cross moving in, and nothing moving out', () => {
    expect(cutByWalls(WEDDING, smaller)).toHaveLength(10);
    expect(cutByWalls(WEDDING, { widthCm: 3000, lengthCm: 1800 })).toEqual([]);
  });

  it('are refused where they would cut the furniture, and the plan is kept', () => {
    const refused = resizeRoom(WEDDING, smaller);
    expect(refused.kind === 'outside' && refused.ids).toHaveLength(10);
    expect(ok(resizeRoom(WEDDING, { ...smaller, widthCm: 3000, lengthCm: 1800 })).plan.guests).toBe(
      WEDDING.guests,
    );
  });
});
