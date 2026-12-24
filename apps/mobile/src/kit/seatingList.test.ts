import { type SeatingGuest, type SeatingPlan, asSeating } from '@soirely/api-client';
import { describe, expect, it } from 'vitest';

import { listRows, openingTab, tabRows, trayChips, withoutSeat } from './seatingList.ts';
import { chairStateOf, waitingParties } from '@soirely/domain';

function guest(id: string, over: Partial<SeatingGuest> = {}): SeatingGuest {
  return {
    id,
    fullName: id,
    leadId: null,
    position: Number(id.replace(/\D/gu, '')) || 0,
    reply: 'coming',
    groupId: null,
    groupName: null,
    seat: null,
    ...over,
  };
}

function table(id: string, seats: number, x: number, unusable: number[] = []) {
  return {
    id,
    name: id,
    sectionId: null,
    shape: 'round' as const,
    seats,
    widthCm: 180,
    lengthCm: 180,
    endSeats: 0,
    rotation: 0,
    xCm: x,
    yCm: 200,
    unusableSeats: unusable,
    wheelchairSpaces: [],
    version: 1,
    changedBy: null,
    seated: [],
  };
}

function plan(guests: SeatingGuest[]): SeatingPlan {
  return {
    id: 'p',
    roomName: null,
    widthCm: 2400,
    lengthCm: 1800,
    version: 1,
    changedBy: null,
    sharing: { sharedAt: null, shareBy: null },
    sections: [],
    tables: [table('t1', 2, 300), table('t2', 2, 700, [2])],
    rows: [],
    singleSeats: [],
    features: [],
    withoutSection: { tables: 2, rows: 0, singleSeats: 0, seats: 4 },
    guests,
    proposal: null,
    counts: { sections: 0, tables: 2, rows: 0, singleSeats: 0, seatedGuests: 0 },
  };
}

describe('the List', () => {
  const seated = plan([
    guest('g1', { seat: { kind: 'table', id: 't1', seat: 1 } }),
    guest('g2', { seat: { kind: 'table', id: 't1', seat: 2 } }),
    guest('g3', { seat: { kind: 'table', id: 't2', seat: 1 } }),
  ]);

  it('reads the room left to right and counts free chairs, an unusable one never free', () => {
    const rows = listRows(seated);

    expect(rows.map((row) => [row.id, row.taken, row.free])).toEqual([
      ['t1', 2, 0],
      ['t2', 1, 0],
    ]);
  });

  it('splits With space and Full, and opens on All when nothing has space', () => {
    const rows = listRows(seated);

    expect(tabRows(rows, 'space')).toEqual([]);
    expect(tabRows(rows, 'full').map((row) => row.id)).toEqual(['t1', 't2']);
    expect(openingTab(rows)).toBe('all');
    expect(openingTab(listRows(plan([])))).toBe('space');
  });

  it('lists who sits at a place in chair order', () => {
    expect(listRows(seated)[0]!.seated).toEqual(['g1', 'g2']);
  });
});

describe('Without a seat', () => {
  it('counts the guests coming with their companions, apart from those not sure', () => {
    const guests = [
      guest('g1'),
      guest('g2', { leadId: 'g1', reply: 'coming' }),
      guest('g3', { reply: 'maybe' }),
    ];

    expect(withoutSeat(guests)).toMatchObject({ coming: 2, undecided: 1 });
  });
});

describe('the tray’s group chips', () => {
  const parties = (groups: (string | null)[]) =>
    waitingParties(groups.map((name, index) => guest(`g${index + 1}`, { groupName: name })));

  it('shows none with one group, and none for No group alone', () => {
    expect(trayChips(parties(['Family', 'Family']))).toEqual([]);
    expect(trayChips(parties([null, null]))).toEqual([]);
  });

  it('shows them from two groups, No group counting as one and coming last', () => {
    expect(trayChips(parties([null, 'Family', 'Work', 'Family']))).toEqual([
      { group: 'Family', count: 2 },
      { group: 'Work', count: 1 },
      { group: null, count: 1 },
    ]);
    expect(trayChips(parties(['Family', null]))).toHaveLength(2);
  });
});

describe('with an Auto-seat proposal present (sc-4019)', () => {
  const read = asSeating({
    measurementSystem: 'metric',
    plan: {
      ...plan([guest('g1'), guest('g2', { leadId: 'g1' }), guest('g3')]),
      proposal: {
        by: 'Amara Nwosu',
        at: '2026-11-03T20:14:00+01:00',
        tables: [
          {
            tableId: 't1',
            changed: false,
            seats: [
              { seat: 1, guestId: 'g1' },
              { seat: 2, guestId: 'g2' },
            ],
          },
        ],
        leftOver: [],
      },
    },
  })!.plan!;

  it('reads the proposal apart from who is seated', () => {
    expect(read.proposal?.tables[0]?.seats.map((one) => one.guestId)).toEqual(['g1', 'g2']);
    expect(read.guests.every((one) => one.seat == null)).toBe(true);
    expect(read.tables[0]!.seated).toEqual([]);
  });

  it('shows a proposed chair as free and keeps its guest under Without a seat', () => {
    expect(chairStateOf(read, 't1', 1, false).state).toBe('empty');
    expect(listRows(read).map((row) => [row.id, row.taken, row.free])).toEqual([
      ['t1', 0, 2],
      ['t2', 0, 1],
    ]);
    expect(withoutSeat(read.guests)).toMatchObject({ coming: 3, undecided: 0 });
  });
});
