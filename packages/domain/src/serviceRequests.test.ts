import { describe, expect, it } from 'vitest';

import type { FloorRead, FloorTable } from './serviceFloor.ts';
import {
  REQUEST_WORDS_MAX,
  type GuestRequestRead,
  addAttempt,
  changeableSeats,
  closedRequestsAt,
  declineAttempt,
  openRequestsAt,
  openSlotsAt,
  requestActions,
  takeAttempt,
  type RequestForm,
  type RequestPlate,
  type SeatPlateOptions,
  minutesOpen,
  missingRequestFields,
  ownerLine,
  requestsAt,
  routeLine,
} from './serviceRequests.ts';

const OPENED = '2027-03-06T19:00:00Z';
const NOW = new Date('2027-03-06T19:12:30Z');

function floor(extra: Partial<FloorRead> = {}): FloorRead {
  return {
    event: 'Owambe',
    courses: [],
    yours: [],
    floorLead: 'Ifeoma Nduka',
    manage: false,
    ...extra,
  };
}

function request(extra: Partial<GuestRequestRead> = {}): GuestRequestRead {
  return {
    id: 'r1',
    table: 'table:1',
    seat: null,
    kind: 'table',
    words: 'A high chair',
    openedAt: OPENED,
    takenBy: null,
    takenAt: null,
    closed: null,
    canTake: true,
    canDone: false,
    canDecline: true,
    ...extra,
  };
}

function table(people: string[], section: string | null = 'Section B', you = 0): FloorTable {
  return {
    section: section == null ? null : { id: 's', name: section },
    people: people.map((name, at) => ({ id: String(at), name, you: at === you })),
  } as FloorTable;
}

describe('missingRequestFields', () => {
  const form = (extra: Partial<RequestForm>): RequestForm => ({
    kind: null,
    seat: null,
    dish: null,
    words: '',
    ...extra,
  });

  it('names the kind, then the words, each when missing', () => {
    expect(missingRequestFields(form({}))).toEqual(['kind', 'words']);
    expect(missingRequestFields(form({ kind: 'other' }))).toEqual(['words']);
    expect(missingRequestFields(form({ kind: 'other', words: '   ' }))).toEqual(['words']);
    expect(missingRequestFields(form({ kind: 'moment', words: 'Song' }))).toEqual([]);
  });

  it('asks Change a plate for its seat and new dish, in the form’s order', () => {
    expect(missingRequestFields(form({ kind: 'plate' }))).toEqual(['seat', 'dish', 'words']);
    expect(missingRequestFields(form({ kind: 'plate', seat: '3', words: 'Fish' }))).toEqual([
      'dish',
    ]);
    expect(
      missingRequestFields(
        form({ kind: 'plate', seat: '3', dish: { dish: 'd', variant: null }, words: 'Fish' }),
      ),
    ).toEqual([]);
    expect(missingRequestFields(form({ kind: 'table', words: 'Water' }))).toEqual([]);
  });

  it('marks the new dish while the dishes are unread, whatever was picked before', () => {
    const unread = { unread: true, seatRuledOut: false };
    const picked = form({ kind: 'plate', seat: '3', dish: { dish: 'd', variant: null } });

    expect(missingRequestFields({ ...picked, words: 'Fish' }, unread)).toEqual(['dish']);
    expect(missingRequestFields(form({ kind: 'plate', words: 'Fish' }), unread)).toEqual([
      'seat',
      'dish',
    ]);
    expect(missingRequestFields(form({ kind: 'table', words: 'Water' }), unread)).toEqual([]);
  });

  it('marks a picked seat the read rules out, keeping it picked', () => {
    const ruledOut = { unread: false, seatRuledOut: true };

    expect(
      missingRequestFields(form({ kind: 'plate', seat: '3', words: 'Fish' }), ruledOut),
    ).toEqual(['seat', 'dish']);
  });

  it('counts the words in letters a person sees, not code units', () => {
    const decomposed = 'e\u0301'.repeat(REQUEST_WORDS_MAX);

    expect(missingRequestFields(form({ kind: 'other', words: decomposed }))).toEqual([]);
    expect(missingRequestFields(form({ kind: 'other', words: `${decomposed}a` }))).toEqual([
      'words',
    ]);
  });
});

describe('changeableSeats', () => {
  const seat = (name: string, changeable: boolean[]): SeatPlateOptions => ({
    seat: name,
    guestId: name,
    name: null,
    flags: { allergens: [], allergenOther: null, diet: [], dietOther: null },
    courses: changeable.map((open, i) => ({
      id: String(i),
      name: `Course ${String(i)}`,
      fired: true,
      stage: open ? 'toServe' : 'dishing',
      now: null,
      changeable: open,
      dishes: [],
    })),
  });

  it('keeps a seat with any course that can still change', () => {
    expect(
      changeableSeats([seat('1', [false, true]), seat('2', [false]), seat('3', [])]).map(
        (one) => one.seat,
      ),
    ).toEqual(['1']);
  });
});

describe('minutesOpen', () => {
  it('counts whole minutes and never goes below nought', () => {
    expect(minutesOpen(OPENED, NOW)).toBe(12);
    expect(minutesOpen(OPENED, new Date('2027-03-06T18:59:00Z'))).toBe(0);
  });
});

describe('ownerLine', () => {
  const connected = { state: 'connected', asOf: NOW } as const;

  it('says nobody, you, somebody else, and the lead for a moment', () => {
    expect(ownerLine(request(), floor(), connected, NOW)).toEqual({ kind: 'nobody', minutes: 12 });
    expect(
      ownerLine(request({ takenBy: { name: 'Bisi Lawal', you: true } }), floor(), connected, NOW),
    ).toEqual({ kind: 'you', minutes: 12 });
    expect(
      ownerLine(request({ takenBy: { name: 'Grace Udo', you: false } }), floor(), connected, NOW),
    ).toEqual({ kind: 'other', name: 'Grace Udo', minutes: 12 });
    expect(ownerLine(request({ kind: 'moment' }), floor(), connected, NOW)).toEqual({
      kind: 'lead',
      lead: 'Ifeoma Nduka',
      minutes: 12,
    });
  });

  it('counts to the last time the room was held when there is no connection', () => {
    const offline = {
      state: 'noConnection',
      asOf: new Date('2027-03-06T19:05:00Z'),
      waiting: 0,
    } as const;

    expect(ownerLine(request(), floor(), offline, NOW).minutes).toBe(5);
  });
});

describe('routeLine', () => {
  it('goes to the section’s people, marking which of them is you and writing no word for it', () => {
    expect(routeLine(floor(), table(['Bisi Lawal', 'Grace Udo']), 'table')).toEqual({
      kind: 'section',
      section: 'Section B',
      people: [
        { name: 'Bisi Lawal', you: true },
        { name: 'Grace Udo', you: false },
      ],
    });
  });

  it('marks as you only the caller, not a namesake on the same section', () => {
    expect(
      routeLine(floor(), table(['Bisi Lawal', 'Bisi Lawal'], 'Section B', 1), 'table'),
    ).toEqual({
      kind: 'section',
      section: 'Section B',
      people: [
        { name: 'Bisi Lawal', you: false },
        { name: 'Bisi Lawal', you: true },
      ],
    });
  });

  it('goes to the floor lead when nobody is on the section', () => {
    expect(routeLine(floor(), table([]), 'other')).toEqual({
      kind: 'lead',
      lead: 'Ifeoma Nduka',
      section: 'Section B',
    });
  });

  it('sends a moment to the floor lead whoever is on the section', () => {
    expect(routeLine(floor(), table(['Grace Udo']), 'moment')).toEqual({
      kind: 'moment',
      lead: 'Ifeoma Nduka',
    });
  });
});

describe('requestsAt', () => {
  it('keeps one table’s requests, oldest first as read', () => {
    const all = [
      request({ id: 'a' }),
      request({ id: 'b', table: 'table:2' }),
      request({ id: 'c' }),
    ];

    expect(requestsAt(floor({ requests: all }), 'table:1').map((one) => one.id)).toEqual([
      'a',
      'c',
    ]);
    expect(requestsAt(floor(), 'table:1')).toEqual([]);
  });
});

describe('addAttempt and takeAttempt', () => {
  const form: RequestForm = { kind: 'other', seat: null, dish: null, words: 'Water' };
  const offline = { state: 'noConnection', asOf: null, waiting: 0 } as const;
  const connected = { state: 'connected', asOf: NOW } as const;

  it('sends nothing with a field missing, whether or not there is a connection', () => {
    expect(addAttempt({ ...form, words: '' }, connected)).toEqual({
      kind: 'missing',
      fields: ['words'],
    });
    expect(addAttempt({ kind: null, seat: null, dish: null, words: '' }, offline)).toEqual({
      kind: 'missing',
      fields: ['kind', 'words'],
    });
  });

  it('refuses Add request and I’ll do it with No connection and sends them otherwise', () => {
    expect(addAttempt(form, offline)).toEqual({ kind: 'offline' });
    expect(addAttempt(form, connected)).toEqual({ kind: 'send' });
    expect(takeAttempt(offline)).toBe('offline');
    expect(takeAttempt(connected)).toBe('send');
  });

  it('refuses a filled Change a plate with No connection, so nothing is kept to send later, and Done on one the same way', () => {
    const plate: RequestForm = {
      kind: 'plate',
      seat: '1',
      dish: { dish: 'dish-stew', variant: null },
      words: 'Would like the stew',
    };

    expect(addAttempt(plate, offline)).toEqual({ kind: 'offline' });
    expect(addAttempt(plate, connected)).toEqual({ kind: 'send' });
    expect(addAttempt({ ...plate, seat: null, dish: null }, offline)).toEqual({
      kind: 'missing',
      fields: ['seat', 'dish'],
    });
    expect(takeAttempt(offline)).toBe('offline');
  });
});

describe('openRequestsAt and closedRequestsAt', () => {
  it('splits a table’s requests into the open list and Closed at this table', () => {
    const closed = {
      outcome: 'done',
      by: { name: 'Grace Udo', you: false },
      at: NOW.toISOString(),
      reason: null,
    } as const;
    const all = [
      request({ id: 'a' }),
      request({ id: 'b', closed }),
      request({ id: 'c', table: 'table:2', closed }),
    ];

    expect(openRequestsAt(floor({ requests: all }), 'table:1').map((one) => one.id)).toEqual(['a']);
    expect(closedRequestsAt(floor({ requests: all }), 'table:1').map((one) => one.id)).toEqual([
      'b',
    ]);
  });
});

describe('openSlotsAt', () => {
  it('keeps a request somebody closed first in its slot among the open ones', () => {
    const closed = {
      outcome: 'done',
      by: { name: 'Grace Udo', you: false },
      at: NOW.toISOString(),
      reason: null,
    } as const;
    const all = [
      request({ id: 'a' }),
      request({ id: 'b', closed }),
      request({ id: 'c' }),
      request({ id: 'd', closed }),
    ];
    const read = floor({ requests: all });

    expect(openSlotsAt(read, 'table:1', (one) => one.id === 'b').map((one) => one.id)).toEqual([
      'a',
      'b',
      'c',
    ]);
    expect(openSlotsAt(read, 'table:1', () => false).map((one) => one.id)).toEqual(['a', 'c']);
  });
});

describe('requestActions', () => {
  it('offers the buttons the API allows, I’ll do it first and Decline last', () => {
    expect(requestActions(request())).toEqual(['take', 'decline']);
    expect(requestActions(request({ canDone: true }))).toEqual(['take', 'done', 'decline']);
    expect(requestActions(request({ canTake: false, canDone: true }))).toEqual(['done', 'decline']);
    expect(requestActions(request({ canTake: false, canDecline: false }))).toEqual([]);
  });

  it('offers nothing on a closed request', () => {
    const closed = {
      outcome: 'declined',
      by: null,
      at: NOW.toISOString(),
      reason: 'No more',
    } as const;

    expect(requestActions(request({ canDone: true, closed }))).toEqual([]);
  });

  it('offers Decline only on a change of plate that can’t be made, read so or refused on Done', () => {
    const plate = {
      course: { id: 'mains', name: 'Mains' },
      now: null,
      next: { name: 'Fried rice', variant: null },
      flags: { allergens: [], allergenOther: null, diet: [], dietOther: null },
      blocked: 'flag',
    } satisfies RequestPlate;

    expect(requestActions(request({ kind: 'plate', canDone: true, plate }))).toEqual(['decline']);
    expect(requestActions(request({ canDone: true }), 'stage')).toEqual(['decline']);
    expect(requestActions(request({ canDecline: false }), 'flag')).toEqual([]);
  });
});

describe('declineAttempt', () => {
  const offline = { state: 'noConnection', asOf: null, waiting: 0 } as const;
  const connected = { state: 'connected', asOf: NOW } as const;

  it('refuses a blank or too long reason before anything else', () => {
    expect(declineAttempt('   ', connected)).toBe('blank');
    expect(declineAttempt('   ', offline)).toBe('blank');
    expect(declineAttempt('x'.repeat(201), connected)).toBe('blank');
  });

  it('refuses Decline request with No connection, keeping nothing, and sends it otherwise', () => {
    expect(declineAttempt('No high chair left', offline)).toBe('offline');
    expect(declineAttempt('No high chair left', connected)).toBe('send');
  });
});
