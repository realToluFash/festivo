import type { SeatingNote, SeatingPlan } from '@soirely/api-client';
import i18next from 'i18next';
import { describe, expect, it } from 'vitest';
import '../../../i18n/index.ts';
import { brokenNotes, offered, stateOf } from './seatingNotes.ts';

function guest(
  id: string,
  seat: SeatingPlan['guests'][number]['seat'],
  fullName: string | null = id,
) {
  return {
    id,
    fullName,
    leadId: null,
    position: 1,
    reply: 'coming' as const,
    groupId: null,
    groupName: null,
    seat,
  };
}

function plan(guests: SeatingPlan['guests']): SeatingPlan {
  const place = { sectionId: null, xCm: 0, yCm: 0, version: 1, changedBy: null };

  return {
    rows: [
      { ...place, id: 'r1', label: 'A', seats: 6, spacingCm: 50, rotation: 0, unusableSeats: [] },
    ],
    singleSeats: [
      { ...place, id: 's1', name: 'Seat 1', unusable: false },
      { ...place, id: 's2', name: 'Seat 2', unusable: false },
    ],
    tables: [],
    guests,
  } as unknown as SeatingPlan;
}

const apart = (a: string, b: string): SeatingNote => ({
  id: `${a}${b}`,
  kind: 'apart',
  guestId: a,
  otherGuestId: b,
});
const together = (a: string, b: string): SeatingNote => ({ ...apart(a, b), kind: 'together' });
const book = (notes: SeatingNote[]) => ({
  notes,
  guests: ['ada', 'bola', 'kemi'].map((id) => ({ id, fullName: id, access: [] })),
});

const METRIC = { system: 'metric', locale: 'en' } as const;

describe('A broken seating note (sc-1364)', () => {
  const t = i18next.getFixedT('en');

  it('counts a row as a table, so two guests apart in one row break their note', () => {
    const room = plan([
      guest('ada', { kind: 'row', id: 'r1', seat: 1 }),
      guest('bola', { kind: 'row', id: 'r1', seat: 4 }),
    ]);

    expect(
      brokenNotes(t, room, book([apart('ada', 'bola')]), METRIC).map((one) => one.words),
    ).toEqual(['Apart: ada and bola are both at Row A.']);
  });

  it('counts each single seat as its own table, so two single seats break a Together', () => {
    const room = plan([
      guest('ada', { kind: 'seat', id: 's1', seat: 1 }),
      guest('bola', { kind: 'seat', id: 's2', seat: 1 }),
    ]);

    expect(stateOf(room, together('ada', 'bola')).state).toBe('broken');
    expect(stateOf(room, apart('ada', 'bola')).state).toBe('kept');
  });

  it('waits, unbroken, while either guest has no seat, whoever holds a seat for their companion', () => {
    const room = plan([
      guest('ada', { kind: 'row', id: 'r1', seat: 1 }),
      guest('held', { kind: 'row', id: 'r1', seat: 2 }, null),
      guest('bola', null),
    ]);

    expect(stateOf(room, apart('ada', 'bola')).state).toBe('waiting');
    expect(brokenNotes(t, room, book([apart('ada', 'bola')]), METRIC)).toEqual([]);
  });

  it('offers everyone but the guest themselves, matched without accents', () => {
    const named = {
      notes: [],
      guests: [
        { id: 'a', fullName: 'Ada', access: [] },
        { id: 'b', fullName: 'Bọ́lá', access: [] },
      ],
    };

    expect(offered(named, 'a', '', 'en').map((one) => one.id)).toEqual(['b']);
    expect(offered(named, 'x', 'bola', 'en').map((one) => one.id)).toEqual(['b']);
  });
});
