import type { SeatingGuest, SeatingPlan } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import { NO_LIST_CHOICES, checkList, readList } from './seatFromList.ts';
import {
  listChairs,
  listPlanChanges,
  listWorldOf,
  listedTables,
  planAfterList,
} from './seatFromListPlan.ts';

const t = (key: string, values?: Record<string, unknown>): string =>
  values == null ? key : `${key} ${Object.values(values).join(' ')}`;

const guest = (id: string, fullName: string | null, more: Partial<SeatingGuest> = {}) =>
  ({
    id,
    fullName,
    leadId: null,
    household: null,
    position: 1,
    reply: 'coming',
    groupId: null,
    groupName: null,
    seat: null,
    ...more,
  }) satisfies SeatingGuest;
const at = (id: string, seat: number) => ({ kind: 'table' as const, id, seat });

function planOf(
  guests: SeatingGuest[],
  tables: { id: string; name: string; seats: number; unusableSeats?: number[] }[],
): SeatingPlan {
  return {
    guests,
    tables: tables.map((one) => ({ unusableSeats: [], ...one })),
    rows: [{ id: 'r1', label: 'A' }],
    singleSeats: [{ id: 's1', name: 'Seat 1' }],
  } as unknown as SeatingPlan;
}

const book = (
  guests: SeatingGuest[],
  more: { id: string; fullName: string; leadId?: string }[],
) => ({
  guests: [
    ...guests.flatMap((one) =>
      one.fullName == null ? [] : [{ id: one.id, fullName: one.fullName, access: [] }],
    ),
    ...more.map((one) => ({ ...one, access: [] })),
  ],
});

function checked(plan: SeatingPlan, text: string, more: Parameters<typeof book>[1] = []) {
  const world = listWorldOf(t, plan, book(plan.guests, more), 'GB');

  return { world, check: checkList(readList(text, world), NO_LIST_CHOICES, world) };
}

describe('the chairs a save gives, as the API’s ListChairsTest has them', () => {
  it.each([
    ['the largest party first', [1, 3, 4, 5], [], [1, 3], [[1], [3, 4, 5]]],
    ['a run past the last chair', [1, 2, 8], [], [3], [[8, 1, 2]]],
    ['emptied chairs last', [1, 2, 3, 4], [1, 2], [2], [[3, 4]]],
    ['together in an emptied chair rather than apart', [1, 3, 4], [4], [2], [[3, 4]]],
    [
      'an emptied chair sooner than a party apart',
      [1, 2, 3, 4, 5, 6, 7, 8],
      [1, 2, 3, 4, 5, 8],
      [4, 2, 2],
      [
        [1, 2, 3, 4],
        [5, 6],
        [7, 8],
      ],
    ],
    [
      'every party together around a kept chair',
      [1, 2, 3, 4, 6, 7, 8],
      [],
      [3, 2, 2],
      [
        [6, 7, 8],
        [1, 2],
        [3, 4],
      ],
    ],
    ['the shortest run that fits', [1, 2, 3, 5, 6], [], [2], [[5, 6]]],
    ['apart when no chairs neighbour', [1, 3, 5], [1], [2], [[3, 5]]],
  ])('%s', (_, free, emptied, sizes, expected) => {
    expect(listChairs({ seats: 8 }, free, emptied, sizes)).toEqual(expected);
  });
});

describe('the plan a list is read against', () => {
  const guests = [
    guest('ada', 'Ada Obi', { seat: at('t1', 3) }),
    guest('ada+', null, { leadId: 'ada' }),
    guest('kemi', 'Kemi Ade', { reply: 'maybe' }),
  ];
  const plan = planOf(guests, [{ id: 't1', name: 'Table 1', seats: 8, unusableSeats: [8] }]);
  const { world } = checked(plan, 'Table 1', [
    { id: 'ngozi', fullName: 'Ngozi Eze', leadId: 'kemi' },
  ]);

  it('says who holds a chair, who came with whom, and who is not coming', () => {
    expect(world.people).toEqual([
      expect.objectContaining({ id: 'ada', seat: 't1', chair: 2, reply: 'coming', party: 'ada' }),
      expect.objectContaining({
        id: 'ada+',
        name: 'guestList.guestOf Ada Obi',
        host: 'ada',
        reply: 'held',
        unnamed: true,
      }),
      expect.objectContaining({ id: 'kemi', seat: null, reply: 'notSure' }),
      expect.objectContaining({ id: 'ngozi', host: 'kemi', party: 'kemi', reply: 'notComing' }),
    ]);
  });

  it('names every place, and counts the chairs that cannot be used', () => {
    expect(world.tables).toEqual([{ id: 't1', name: 'Table 1', chairs: 8, unusable: 1 }]);
    expect(world.places).toEqual({ t1: 'Table 1', r1: 'seating.rowName A', s1: 'Seat 1' });
  });
});

describe('what Seat sends and leaves', () => {
  const plan = planOf(
    [
      guest('ada', 'Ada Obi', { seat: at('t1', 1) }),
      guest('kemi', 'Kemi Ade', { seat: at('t2', 1) }),
      guest('segun', 'Segun Ojo'),
      guest('bola', 'Bola Ade', { leadId: 'segun' }),
    ],
    [
      { id: 't1', name: 'Table 1', seats: 4, unusableSeats: [2] },
      { id: 't2', name: 'Table 2', seats: 4 },
    ],
  );
  const { check } = checked(plan, 'Table 1\nAda Obi\nSegun Ojo\n\nTable 2\nKemi Ade');

  it('sends each table with the place everyone at it is at now, whether or not they move', () => {
    const [first, second] = listedTables(check);

    expect(first).toMatchObject({ tableId: 't1', name: 'Table 1' });
    expect(first?.people).toHaveLength(3);
    expect(first?.people).toEqual(
      expect.arrayContaining([
        { guestId: 'ada', at: 't1' },
        { guestId: 'segun', at: null },
        { guestId: 'bola', at: null },
      ]),
    );
    expect(second).toEqual({
      tableId: 't2',
      name: 'Table 2',
      people: [{ guestId: 'kemi', at: 't2' }],
    });
  });

  it('puts a party side by side in chairs that can be used, and moves nobody else', () => {
    const seats = Object.fromEntries(
      planAfterList(plan, check).guests.map((one) => [one.id, one.seat]),
    );

    expect(seats).toEqual({
      ada: at('t1', 1),
      kemi: at('t2', 1),
      segun: at('t1', 3),
      bola: at('t1', 4),
    });
  });
});

describe('a refused list', () => {
  const tables = [{ id: 't1', name: 'Table 1', seats: 4 }];
  const names = 'Ada Ben Cara Dayo'.split(' ').map((name) => `${name} Obi`);
  const list = `Table 1\n${names.join('\n')}`;
  const guests = names.map((name, index) => guest(`g${index}`, name));
  const before = checked(planOf(guests, tables), list).check;

  it('names the people a table gained', () => {
    const taken = guest('new', 'Efe Ojo', { seat: at('t1', 1) });
    const after = checked(planOf([...guests, taken], tables), list).check;

    expect(listPlanChanges([{ kind: 'filled', tableId: 't1', over: 1 }], before, after)).toEqual([
      { kind: 'filled', table: 'Table 1', more: 1 },
    ]);
  });

  it('gives the people and the chairs when the table lost chairs instead', () => {
    const fewer = [{ ...tables[0], id: 't1', name: 'Table 1', seats: 4, unusableSeats: [4] }];
    const after = checked(planOf(guests, fewer), list).check;

    expect(listPlanChanges([{ kind: 'filled', tableId: 't1', over: 1 }], before, after)).toEqual([
      { kind: 'crowded', table: 'Table 1', people: 4, chairs: 3 },
    ]);
  });

  it('names tables and guests as the check knew them', () => {
    expect(
      listPlanChanges(
        [
          { kind: 'renamed', tableId: 't1', to: 'Garden' },
          { kind: 'gone', tableId: 't1' },
          { kind: 'removed', guestId: 'g0' },
          { kind: 'moved', guestId: 'g1', to: 'Table 9' },
          { kind: 'notComing', guestId: 'unknown' },
        ],
        before,
        before,
      ),
    ).toEqual([
      { kind: 'renamed', table: 'Table 1', to: 'Garden' },
      { kind: 'gone', table: 'Table 1' },
      { kind: 'removed', who: 'Ada Obi' },
      { kind: 'moved', who: 'Ben Obi', table: 'Table 9' },
    ]);
  });
});
