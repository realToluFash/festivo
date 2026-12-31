import { expect, it } from 'vitest';

import { besideOf } from './calendarPlaces.ts';
import { SECOND_BOOKING } from './calendarSample.ts';
import { CALENDAR_BOARDS, STATES, stateNamed } from './calendarStates.ts';

const listed = CALENDAR_BOARDS.flatMap(({ boards }) => boards);

it('lists every state it has', () => {
  expect(STATES.filter((state) => !listed.some(({ what }) => what === state))).toEqual([]);
});

it('gives every state a link of its own', () => {
  const links = listed.map(({ href }) => href);
  expect(new Set(links).size).toBe(links.length);
});

it.each([
  ['populated', 'month'],
  ['monthEdge', 'november'],
  ['needsReadOnly', 'needsDecember'],
  ['consultationSwitch', 'consultation'],
  ['nowhere', 'month'],
  [undefined, 'month'],
])('takes a link by an earlier name, %s, to %s', (name, state) => {
  expect(stateNamed(name)).toBe(state);
});

it('lists beside the month what is still to come, soonest first', () => {
  const now = new Date('2026-10-31T08:41:00Z');
  const turned = { ...SECOND_BOOKING, events: [...SECOND_BOOKING.events].reverse() };

  expect(besideOf(turned, now).map(({ name }) => name)).toEqual([
    'Ifeoma at 50',
    'Adaeze & Tunde’s wedding',
    'Ire Events end-of-year party',
    'Bisi & Kola’s engagement',
  ]);
});
