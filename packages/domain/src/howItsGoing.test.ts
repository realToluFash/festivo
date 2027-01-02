import { describe, expect, it } from 'vitest';

import {
  alertTeamPlace,
  countsSection,
  type HowItsGoingRead,
  alertButton,
  giveCandidates,
  openingServiceView,
} from './howItsGoing.ts';

const read: HowItsGoingRead = {
  phase: 'on',
  course: { id: 'main', name: 'Mains' },
  counts: { due: 4, served: 1, onTray: 1, kitchen: 1, choice: 0, toServe: 1, notHere: 0 },
  sections: [
    {
      id: 'a',
      name: 'Section A',
      people: 3,
      due: 4,
      served: 1,
      toServe: 1,
      behind: false,
      leftEach: 1,
      waiters: [
        { id: 's1', name: 'Kunle Ajayi', user: 'u1', trays: [] },
        {
          id: 's2',
          name: 'Bisi Lawal',
          user: 'u2',
          trays: [
            {
              id: 't2',
              table: 'table:11',
              plates: 2,
              stage: 'dishing',
              paused: false,
              waiter: { id: 'u2', name: 'Bisi Lawal' },
              expected: {},
            },
          ],
        },
        { id: 's3', name: 'Grace Udo', user: null, trays: [] },
      ],
    },
  ],
  kitchen: [],
  alerts: [],
  earlier: [],
  tables: [
    { key: 'table:9', kind: 'table', name: 'Table 9', seats: [], section: 'a' },
    { key: 'table:4', kind: 'table', name: 'Table 4', seats: [], section: null },
  ],
};

describe('How it’s going (sc-34107)', () => {
  it('gives a paused tray only to somebody else on its section with an account', () => {
    expect(giveCandidates(read, { table: 'table:9', waiter: 'u1' })).toEqual([
      { user: 'u2', name: 'Bisi Lawal', inHand: 'table:11' },
    ]);
    expect(giveCandidates(read, { table: 'table:4', waiter: 'u1' })).toEqual([]);
  });

  it('shows no Team button until Team lands, and Give to… only on a paused tray', () => {
    const since = '2027-03-06T19:00:00.000Z';
    expect(
      alertButton({ kind: 'nobody', id: 'n', section: { id: 'a', name: 'A' }, since }),
    ).toBeNull();
    expect(
      alertButton(
        { kind: 'stationNobody', id: 's', station: { id: 'g', name: 'Grill' }, since },
        true,
      ),
    ).toBe('team');
    expect(
      alertButton({
        kind: 'paused',
        id: 'p',
        table: 'table:9',
        tray: 't',
        waiter: { id: 'u1', name: 'Kunle' },
        pausedBy: { id: 'u1', name: 'Kunle' },
        since,
      }),
    ).toBe('giveTo');
    expect(
      alertButton({
        kind: 'request',
        id: 'r',
        table: 'table:9',
        request: 'q',
        words: 'Water',
        since,
      }),
    ).toBe('goToTable');
  });

  it('counts a section only while somebody is due there, all of them served included (sc-223966)', () => {
    expect(countsSection({ due: 0 })).toBe(false);
    expect(countsSection({ due: 8 })).toBe(true);
  });

  it('opens on How it’s going with service.manage, then on the view last chosen', () => {
    expect(openingServiceView(null, true, true)).toBe('going');
    expect(openingServiceView('list', true, true)).toBe('list');
    expect(openingServiceView('team', true, true)).toBe('team');
    expect(openingServiceView('team', true, false)).toBe('plan');
    expect(openingServiceView('going', true, false)).toBe('plan');
    expect(openingServiceView(null, false, false)).toBe('list');
  });
});

describe('the place an alert’s Team opens on (sc-36034)', () => {
  const since = '2026-12-09T19:00:00Z';

  it('is the section with nobody, the station with nobody, and the held-up item’s station or the Pass', () => {
    expect(
      alertTeamPlace({ kind: 'nobody', id: 'n', section: { id: 'a', name: 'A' }, since }, 'pass'),
    ).toBe('a');
    expect(
      alertTeamPlace(
        { kind: 'stationNobody', id: 's', station: { id: 'g', name: 'Grill' }, since },
        'pass',
      ),
    ).toBe('g');
    const held = {
      kind: 'heldUp' as const,
      id: 'h',
      item: { key: 'jollof', name: 'Jollof' },
      minutes: 4,
      since,
    };
    expect(alertTeamPlace({ ...held, station: { id: 'g', name: 'Grill' } }, 'pass')).toBe('g');
    expect(alertTeamPlace({ ...held, station: null }, 'pass')).toBe('pass');
  });
});
