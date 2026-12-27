import {
  floorItems,
  footprintOf,
  insideRoom,
  overlappingIds,
  seatingName,
  unseatedComing,
  waitingParties,
} from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { listRows, tabRows } from '../../kit/seatingList.ts';
import { initialsOf } from '../guestList/guestListRules.ts';
import { countsOf, groupCounts, seatsNeeded } from './seatingRoomRules.ts';
import { rowsOf } from './seatingRoomRows.ts';
import {
  EVERYONE_SEATED,
  GROUP_ORDER,
  GUESTS,
  NEEDS_LEAD,
  SAVED_NEEDS,
  TOP,
  WEDDING,
  WITH_ROW_AND_SEAT,
  companionId,
  crowd,
  guestId,
  phonePlan,
  table,
} from './seatingRoomSample.ts';
import { speechIn } from './seatingRoomWords.ts';

const takenBy = (plan = WEDDING) =>
  Object.fromEntries(listRows(plan).map((row) => [row.id, `${row.taken} of ${row.seats}`]));

describe('the boards’ wedding', () => {
  it('counts as the boards do', () => {
    expect(countsOf(WEDDING)).toEqual({
      coming: 96,
      seated: 56,
      withoutSeat: 40,
      undecided: 31,
      chairs: 108,
      taken: 54,
      held: 2,
      free: 51,
      unusable: 1,
    });
    expect(tabRows(listRows(WEDDING), 'space')).toHaveLength(8);
    expect(tabRows(listRows(WEDDING), 'full')).toHaveLength(3);
  });

  it('has its rows worked out once, for every row to ask', () => {
    expect(rowsOf(WEDDING)).toEqual(listRows(WEDDING));
    expect(rowsOf(WEDDING)).toBe(rowsOf(WEDDING));
    expect(rowsOf({ ...WEDDING, tables: [] })).toEqual([]);
  });

  it('seats each table as drawn', () => {
    expect(takenBy()).toMatchObject({
      [TOP]: '6 of 8',
      [table(2)]: '10 of 10',
      [table(3)]: '8 of 10',
      [table(5)]: '8 of 10',
      [table(6)]: '4 of 10',
      [table(10)]: '0 of 9',
    });
  });

  it('groups the forty without a seat by person', () => {
    const waiting = waitingParties(WEDDING.guests).filter((one) => one.lead.reply === 'coming');

    expect(groupCounts(waiting, GROUP_ORDER)).toEqual([
      { group: 'Bride’s side', people: 14 },
      { group: 'Groom’s side', people: 11 },
      { group: 'Work', people: 9 },
      { group: 'Old school friends', people: 4 },
      { group: null, people: 2 },
    ]);
    expect(waiting.slice(0, 12).map((one) => one.lead.fullName)).toEqual([
      'Adaora Nnamdi',
      'Adebayo Ogunlesi',
      'Alhaji Musa Bello',
      'Amaka Eze',
      'André Moreau',
      'Anjali Mehta',
      'Ayodele Fashola',
      'Ifeanyi Obi',
      'Imani Njoroge',
      'Inês Duarte',
      'Isabel Carvalho',
      'Jide Akintola',
    ]);
  });

  it('has nobody twice, and no two chairs at one table with the same initials', () => {
    const names = GUESTS.flatMap((guest) => guest.fullName ?? []);
    expect(new Set(names).size).toBe(names.length);
    expect(new Set(GUESTS.map((guest) => guest.id)).size).toBe(GUESTS.length);

    for (const row of [...listRows(WEDDING), ...listRows(EVERYONE_SEATED)]) {
      const initials = row.seated.filter(Boolean).map(initialsOf);
      expect(new Set(initials).size, row.id).toBe(initials.length);
    }
  });

  it('keeps every chair inside the room and clear of the next', () => {
    for (const plan of [WEDDING, WITH_ROW_AND_SEAT, crowd(500), crowd(1000)]) {
      expect(overlappingIds(plan)).toEqual(new Set());
      expect(floorItems(plan).every((item) => insideRoom(footprintOf(item), plan))).toBe(true);
    }
  });

  it('saves each access need on the person who asked', () => {
    expect(SAVED_NEEDS[guestId(NEEDS_LEAD)]).toEqual(['near_exit']);
    expect(GUESTS.find((guest) => guest.id === companionId(NEEDS_LEAD))).toMatchObject({
      fullName: null,
      reply: 'maybe',
    });
  });
});

describe('a companion without a name', () => {
  it.each([
    ['the wedding', WEDDING],
    ['a crowd', crowd(500)],
  ])('is called by who invited them, in %s', (_, plan) => {
    const leads = new Map(plan.guests.map((guest) => [guest.id, guest.fullName]));
    const said = plan.guests.filter((guest) => guest.fullName == null);

    expect(said).not.toHaveLength(0);
    for (const guest of said)
      expect(seatingName(speechIn('en').t, guest)).toBe(
        `Guest of ${leads.get(guest.leadId ?? '')}`,
      );
  });
});

describe('the other plans', () => {
  it('seats everyone, with five chairs held', () => {
    expect(countsOf(EVERYONE_SEATED)).toMatchObject({
      seated: 96,
      withoutSeat: 0,
      taken: 91,
      held: 5,
      free: 11,
    });
    expect(unseatedComing(EVERYONE_SEATED.guests)).toEqual([]);
    expect(takenBy(EVERYONE_SEATED)).toMatchObject({
      [table(9)]: '8 of 10',
      [table(10)]: '0 of 9',
    });
    expect(tabRows(listRows(EVERYONE_SEATED), 'space').map((row) => row.id)).toEqual([
      table(9),
      table(10),
    ]);
  });

  it.each([
    [0, 96],
    [1, 86],
    [3, 66],
    [4, 56],
  ])('a phone’s plan with %i tables is %i seats short', (tables, short) => {
    expect(seatsNeeded(countsOf(phonePlan(tables)))).toBe(short);
  });

  it.each([500, 1000])('a crowd of %i agrees with its own plan', (people) => {
    const plan = crowd(people);
    const counts = countsOf(plan);
    const names = plan.guests.flatMap((guest) => guest.fullName ?? []);

    expect(plan.guests).toHaveLength(people);
    expect(new Set(names).size).toBe(names.length);
    expect(counts.seated + counts.withoutSeat).toBe(people);
    expect(counts.taken + counts.held).toBe(plan.counts.seatedGuests);
  });
});
