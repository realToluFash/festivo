import type { SeatingGuest, SeatingPlan } from '@soirely/api-client';
import { type SeatCard, seatCardOf, withSeatRows } from '@soirely/domain';
import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';

import {
  NO_PROPOSED,
  proposedAt,
  proposedAtPlace,
  proposedChairSaid,
  proposedChairWord,
  proposedLine,
  proposedPlaceSaid,
  proposedSeatsAt,
  proposedSeatsOf,
} from './seatingProposed.ts';

const t = ((key: string, values?: Record<string, unknown>) =>
  `${key}:${String(values?.host ?? values?.name ?? '')}${values?.count == null ? '' : `:${String(values.count)}`}`) as unknown as TFunction;

const say = ((key: string, values?: Record<string, unknown>) => {
  const count = Number(values?.count);
  if (key === 'seatAssist.proposedChair') return `Proposed: ${String(values?.name)}`;
  if (key === 'seatAssist.plusUnnamed') return `${String(values?.names)} + ${count}`;
  if (key === 'seatAssist.guestsOf')
    return `${count} guest${count === 1 ? '' : 's'} of ${String(values?.name)}`;
  if (key === 'seatAssist.proposedLineHeld')
    return count === 1
      ? 'Proposed: held for a companion'
      : `Proposed: held for ${count} companions`;
  return key;
}) as unknown as TFunction;

function guest(id: string, name: string | null, over: Partial<SeatingGuest> = {}): SeatingGuest {
  return {
    id,
    fullName: name,
    leadId: null,
    position: 0,
    reply: 'coming',
    groupId: null,
    groupName: null,
    seat: null,
    ...over,
  };
}

const GUESTS = [
  guest('amaka', 'Amaka Eze'),
  guest('amaka2', null, { leadId: 'amaka' }),
  guest('ines', 'Inês Duarte'),
];

function plan(proposal: SeatingPlan['proposal'] = null): SeatingPlan {
  return {
    tables: [
      { id: 't4', name: 'Table 4' },
      { id: 't8', name: 'Table 8' },
    ],
    guests: GUESTS,
    proposal,
  } as unknown as SeatingPlan;
}

function card(): SeatCard {
  return seatCardOf(
    {
      interactionId: 'i1',
      references: {
        gamaka: { guestId: 'amaka', name: 'Amaka Eze' },
        gamaka2: { guestId: 'amaka2', name: '' },
        gines: { guestId: 'ines', name: 'Inês Duarte' },
      },
    },
    { callId: 'c1', args: {} },
    {
      parts: [
        { tableId: 't8', seat: 6, guest: 'gamaka2', why: 'Together.', stamp: 's8' },
        { tableId: 't8', seat: 5, guest: 'gamaka', why: 'Together.', stamp: 's8' },
        { tableId: 't4', seat: 1, guest: 'gines', why: 'Near the door.', stamp: 's4' },
      ],
      leftOut: [],
    },
    plan(),
  );
}

describe('the assistant’s proposed chairs in Seating (sc-147449)', () => {
  it('names each pending chair by first name, and an unnamed companion as their lead’s guest', () => {
    const seats = proposedSeatsOf(t, card(), plan());

    expect(proposedAt(seats, 't8', 5)).toBe('Amaka');
    expect(proposedAt(seats, 't8', 6)).toBe('guestList.guestOf:Amaka Eze');
    expect(proposedAt(seats, 't4', 1)).toBe('Inês');
    expect(proposedAt(seats, 't4', 2)).toBeNull();
  });

  it('names an unnamed place of a household coming without its named guest as theirs (sc-5223)', () => {
    const household = guest('place', null, {
      leadId: 'chief',
      household: 'Chief Okonkwo-Williams',
    });
    const withHousehold = { ...plan(), guests: [...GUESTS, household] } as SeatingPlan;
    const proposed = seatCardOf(
      {
        interactionId: 'i1',
        references: { gplace: { guestId: 'place', name: '' } },
      },
      { callId: 'c1', args: {} },
      {
        parts: [{ tableId: 't4', seat: 3, guest: 'gplace', why: 'Together.', stamp: 's4' }],
        leftOut: [],
      },
      withHousehold,
    );
    const seats = proposedSeatsOf(t, proposed, withHousehold);

    expect(proposedAt(seats, 't4', 3)).toBe('guestList.guestOf:Chief Okonkwo-Williams');
  });

  it('lists a place’s proposed chairs in seat order', () => {
    const seats = proposedSeatsOf(t, card(), plan());

    expect(proposedSeatsAt(seats, 't8')).toEqual([5, 6]);
    expect(proposedAtPlace(seats, 't8')).toEqual(['Amaka', 'guestList.guestOf:Amaka Eze']);
    expect(proposedSeatsAt(seats, 't1')).toEqual([]);
  });

  it('draws nothing while the event has an Auto-seat proposal, which still reads as free', () => {
    const auto = { by: 'Priya', at: '', tables: [], leftOver: [] };

    expect(proposedSeatsOf(t, card(), plan(auto))).toBe(NO_PROPOSED);
  });

  it('draws nothing once the card has ended, been discarded or there is none', () => {
    expect(proposedSeatsOf(t, { ...card(), ended: true }, plan())).toBe(NO_PROPOSED);
    expect(proposedSeatsOf(t, null, plan())).toBe(NO_PROPOSED);
    expect(proposedSeatsOf(t, card(), null)).toBe(NO_PROPOSED);
  });

  it('still draws a row the server refused as changed, which stays on the card with its Discard', () => {
    const refused = withSeatRows(card(), (row) =>
      row.tableId === 't8' ? { ...row, at: 'stale', refused: true } : { ...row, at: 'accepted' },
    );
    const seats = proposedSeatsOf(t, refused, plan());

    expect(proposedSeatsAt(seats, 't8')).toEqual([5, 6]);
    expect(proposedSeatsAt(seats, 't4')).toEqual([]);
  });

  it('writes a table’s proposed chairs as one line, each count right after its guest, and none without', () => {
    const lucia = guest('lucia', 'Lucía Pérez');
    const withLucia = { ...plan(), guests: [...GUESTS, lucia] } as SeatingPlan;
    const proposed = withSeatRows(card(), (row) =>
      row.tableId === 't8' ? { ...row, seats: [...row.seats, { guestId: 'lucia', seat: 7 }] } : row,
    );
    const seats = proposedSeatsOf(say, proposed, withLucia);

    expect(proposedLine(say, 'en', seats, 't8')).toBe('Proposed: Amaka + 1, Lucía');
    expect(proposedLine(say, 'en', seats, 't4')).toBe('Proposed: Inês');
    expect(proposedLine(say, 'en', seats, 't1')).toBeNull();
  });

  it('counts companions as their guest’s, by full name, with that guest not at the table', () => {
    const chief = { leadId: 'chief', household: 'Chief Okonkwo-Williams' };
    const household = {
      ...plan(),
      guests: [
        ...GUESTS,
        guest('ifeoma', 'Ifeoma Okonkwo', chief),
        guest('place1', null, chief),
        guest('place2', null, chief),
      ],
    } as SeatingPlan;
    const at4 = (ids: string[]) =>
      proposedSeatsOf(
        say,
        withSeatRows(card(), (row) =>
          row.tableId === 't4'
            ? { ...row, seats: ids.map((guestId, seat) => ({ guestId, seat: seat + 1 })) }
            : row,
        ),
        household,
      );

    expect(proposedLine(say, 'en', at4(['ifeoma', 'place1', 'ines']), 't4')).toBe(
      'Proposed: Ifeoma, 1 guest of Chief Okonkwo-Williams, Inês',
    );
    expect(proposedLine(say, 'en', at4(['place1']), 't4')).toBe('Proposed: held for a companion');
    expect(proposedLine(say, 'en', at4(['place1', 'place2']), 't4')).toBe(
      'Proposed: held for 2 companions',
    );
  });

  it('names a proposed chair and counts a table’s proposed chairs in what is heard', () => {
    const seats = proposedSeatsOf(t, card(), plan());

    expect(proposedChairWord(t, seats, 't4', 1, 'empty')).toBe('seatAssist.proposedChair:Inês');
    expect(proposedChairWord(t, seats, 't4', 1, 'taken')).toBeNull();
    expect(proposedChairWord(t, seats, 't4', 2, 'empty')).toBeNull();
    expect(proposedChairWord(t, seats, 't8', 6, 'empty')).toBe('seatAssist.proposedChairHeld:');
    expect(proposedChairSaid(t, seats, 't4', 1, 'Table 4')).toBe('seatAssist.chairProposed:Inês');
    expect(proposedChairSaid(t, seats, 't8', 6, 'Table 8')).toBe('seatAssist.chairProposedHeld:');
    expect(proposedPlaceSaid(t, seats, 't8', 'Table 8')).toBe(
      'seatAssist.tableProposedCount:Table 8:2',
    );
    expect(proposedPlaceSaid(t, seats, 't1', 'Table 1')).toBe('Table 1');
  });
});
