import type { SeatingGuest, SeatingPlan } from '@soirely/api-client';
import { type SeatCard, seatCardOf } from '@soirely/domain';
import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';

import {
  NO_PROPOSED,
  proposedAt,
  proposedAtPlace,
  proposedSeatsAt,
  proposedSeatsOf,
} from './seatingProposed.ts';

const t = ((key: string, values?: Record<string, unknown>) =>
  `${key}:${String(values?.host ?? '')}`) as unknown as TFunction;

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
});
