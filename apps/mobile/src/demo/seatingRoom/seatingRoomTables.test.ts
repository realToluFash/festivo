import { TABLE_SHAPES } from '@soirely/api-client';
import { floorItems, footprintOf, insideRoom, overlappingIds } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { PRESETS, startedPlan } from './seatingRoomRules.ts';
import {
  FULL_ROOM,
  SMALL_ROOM,
  TOP,
  WEDDING,
  guestId,
  onIPad,
  onPhone,
  phonePlan,
  table,
} from './seatingRoomSample.ts';
import { type Adding, addTable, changeTable } from './seatingRoomTables.ts';
import { ok, seat, seatOf } from './seatingRoomTesting.ts';

describe('tables', () => {
  it('refuses a table with nowhere to go on a phone, and centres it on an iPad', () => {
    const snug = phonePlan(1, SMALL_ROOM);
    for (const shape of TABLE_SHAPES)
      expect(addTable(snug, shape, onPhone('a'))).toEqual({ kind: 'noFit' });

    expect(addTable(FULL_ROOM, 'round', onPhone('a'))).toEqual({ kind: 'noFit' });
    const forced = ok(addTable(FULL_ROOM, 'round', onIPad('a')));
    expect(forced.plan.tables.at(-1)).toMatchObject({ xCm: 300, yCm: 400 });
  });

  it.each([
    ['privateDining', 4, 1],
    ['restaurant', 12, 15],
    ['banquetHall', 35, 35],
  ] as const)('fills %s with %i round tables on a phone, %i on an iPad', (key, phone, tablet) => {
    const { widthCm, lengthCm } = PRESETS.find((preset) => preset.key === key)!;
    const most = (adding: (id: string) => Adding) => {
      let plan = startedPlan('p', { roomName: null, widthCm, lengthCm }, []);
      for (let n = 1; ; n += 1) {
        const added = addTable(plan, 'round', { ...adding(`t${n}`), mustFit: true });
        if (added.kind !== 'done') return plan.tables.length;
        plan = added.plan;
        expect(overlappingIds(plan)).toEqual(new Set());
        expect(floorItems(plan).every((item) => insideRoom(footprintOf(item), plan))).toBe(true);
      }
    };

    expect([most(onPhone), most(onIPad)]).toEqual([phone, tablet]);
  });

  it('gives the lowest free number, whatever its case', () => {
    const renamed = ok(changeTable(phonePlan(3), table(2), { name: 'Family' })).plan;
    const next = ok(addTable(renamed, 'cocktail', onPhone('x'))).plan;

    expect(next.tables.at(-1)?.name).toBe('Table 2');
    expect(changeTable(next, table(1), { name: 'family' })).toEqual({ kind: 'nameTaken' });
  });

  it('moves whoever sat past the last chair, and keeps a table as large as its guests', () => {
    const { plan, moves } = ok(changeTable(WEDDING, table(5), { seats: 8 }));
    expect(moves).toEqual([]);
    const late = seat(plan, 'Marta Silva', table(7), 10);
    const fewer = ok(changeTable(late, table(7), { seats: 6 }));

    expect(seatOf(fewer.plan, 'Marta Silva')).toBe(`${table(7)} 1`);
    expect(changeTable(WEDDING, table(3), { seats: 7 })).toEqual({
      kind: 'belowSeated',
      seated: 8,
      keep: 8,
    });
    expect(changeTable(WEDDING, table(3), { unusableSeats: [4] })).toEqual({
      kind: 'inUse',
      guestId: guestId('Marta Silva'),
    });
  });

  it('starts a new shape from its own size and no turn', () => {
    const turned = ok(changeTable(WEDDING, TOP, { rotation: 45 })).plan;
    const round = ok(changeTable(turned, TOP, { shape: 'round', seats: 10 })).plan;

    expect(round.tables[0]).toMatchObject({ widthCm: 180, lengthCm: 180, rotation: 0, seats: 10 });
  });
});
