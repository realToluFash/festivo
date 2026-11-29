import { describe, expect, it } from 'vitest';

import type { FloorRead, FloorTable } from './serviceFloor.ts';
import {
  REQUEST_WORDS_MAX,
  type GuestRequestRead,
  addAttempt,
  takeAttempt,
  type RequestForm,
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
    canTake: true,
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
    words: '',
    ...extra,
  });

  it('names the kind, then the words, each when missing', () => {
    expect(missingRequestFields(form({}))).toEqual(['kind', 'words']);
    expect(missingRequestFields(form({ kind: 'other' }))).toEqual(['words']);
    expect(missingRequestFields(form({ kind: 'other', words: '   ' }))).toEqual(['words']);
    expect(missingRequestFields(form({ kind: 'moment', words: 'Song' }))).toEqual([]);
  });

  it('counts the words in letters a person sees, not code units', () => {
    const decomposed = 'e\u0301'.repeat(REQUEST_WORDS_MAX);

    expect(missingRequestFields(form({ kind: 'other', words: decomposed }))).toEqual([]);
    expect(missingRequestFields(form({ kind: 'other', words: `${decomposed}a` }))).toEqual([
      'words',
    ]);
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
  const form: RequestForm = { kind: 'other', seat: null, words: 'Water' };
  const offline = { state: 'noConnection', asOf: null, waiting: 0 } as const;
  const connected = { state: 'connected', asOf: NOW } as const;

  it('sends nothing with a field missing, whether or not there is a connection', () => {
    expect(addAttempt({ ...form, words: '' }, connected)).toEqual({
      kind: 'missing',
      fields: ['words'],
    });
    expect(addAttempt({ kind: null, seat: null, words: '' }, offline)).toEqual({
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
});
