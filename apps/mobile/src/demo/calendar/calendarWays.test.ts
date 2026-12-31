import { expect, it } from 'vitest';

import { type ConsultationState, consultationStart } from '../enquiries/ConsultationsModel.ts';
import { sampleEvent } from '../events/EventsSample.ts';
import type { CalEvent, Diary } from './calendarSample.ts';
import { rowTitle, speechIn } from './calendarSpeech.ts';
import { STATES, startOf } from './calendarStates.ts';
import { hasPage, wayOf } from './calendarWays.ts';
import { type Row, daysOf } from './dayRules.ts';

const EN = speechIn('en');
const diaries = [...new Set(STATES.map((state) => startOf(state).diary))];
const rowsOf = (diary: Diary): Row[] =>
  [...daysOf(diary, 'all', (row) => rowTitle(row, EN), 'en-GB').values()].flat();
const rows = diaries.flatMap(rowsOf);
const NOW = new Date('2026-10-24T12:00:00Z');
const said = (row: Row) => {
  const way = wayOf(row, NOW);

  return 'says' in way ? way.says : null;
};
const eventIn = (id: string, day: string) =>
  rows.find((row) => row.kind === 'event' && row.event.id === id && row.day === day)!;

it('opens the enquiry of the client and the hour that were pressed, still ahead of its clock', () => {
  const meetings = diaries.flatMap(({ meetings: held }) => held);
  expect(new Set(meetings.map(({ client }) => client)).size).toBe(2);
  for (const { client, startsAt, zone, opens } of meetings) {
    const { enquiry, list, now } = consultationStart(opens satisfies ConsultationState);
    expect(enquiry.client).toBe(client);
    expect(list.map((one) => [Date.parse(one.startsAt), one.timeZone])).toEqual([
      [Date.parse(startsAt), zone],
    ]);
    expect(Date.parse(startsAt)).toBeGreaterThan(Date.parse(now));
  }
});

it('opens no page that keeps another venue, day or status under the same id', () => {
  const events = new Map(diaries.flatMap(({ events: held }) => held.map((one) => [one.id, one])));
  const opened = [...events.values()].filter(hasPage);
  expect(opened.map(({ id }) => id)).toContain('evt-wed-4');
  for (const { id, place } of opened) expect(sampleEvent(id)?.venue?.place ?? null).toBe(place);
  for (const id of ['evt-party-2', 'evt-ireti-2']) {
    expect(sampleEvent(id)).not.toBeNull();
    expect(hasPage(events.get(id)!)).toBe(false);
  }
});

it.each<[string, Partial<CalEvent>]>([
  ['venue', { place: 'Fenwood Hall, London' }],
  ['status', { kept: 'paused' }],
  ['days', { endsAt: '2026-11-08T15:00:00Z' }],
])('takes an event whose %s differs for one it has no page of', (_, differs) => {
  const wedding = eventIn('evt-wed-4', '2026-11-05');
  if (wedding.kind !== 'event') throw new Error('not an event');
  expect(said(wedding)).toBeNull();
  expect(said({ ...wedding, event: { ...wedding.event, ...differs } })).not.toBeNull();
});

it('says of every run of show that the demo has no schedule for it', () => {
  const runs = rows.filter((row) => row.kind === 'milestone');
  expect(runs.map((row) => row.milestone.event.id)).toContain('evt-wed-4');
  for (const run of runs) expect(said(run)).toMatch(/^The demo has no schedule for /);
});

it('opens the engagement’s page at the hour its row has', () => {
  const engagement = eventIn('evt-draft-4', '2027-01-09');
  if (engagement.kind !== 'event') throw new Error('not an event');
  expect(said(engagement)).toBeNull();
  expect(Date.parse(sampleEvent('evt-draft-4')!.startsAt)).toBe(
    Date.parse(engagement.event.startsAt),
  );
});

it('tells two bookings of one name apart where it has a page of neither', () => {
  expect(
    ['evt-farida-court', 'evt-farida-hall'].map((id) => said(eventIn(id, '2026-11-28'))),
  ).toEqual([
    'The demo has no page for Farida & Ekene’s wedding, Tamarind Court, London, Sat 28 Nov at 11:00.',
    'The demo has no page for Farida & Ekene’s wedding, Fenwood Hall, London, Sat 28 Nov at 15:00.',
  ]);
  const run = rows.find(
    (row) => row.kind === 'milestone' && row.milestone.event.id === 'evt-ifeoma',
  );
  expect(said(run!)).toBe(
    'The demo has no schedule for Ifeoma at 50, Marlowe Hall, London, Sat 31 Oct at 19:30.',
  );
  expect(said(eventIn('evt-wuraola', '2026-11-28'))).toBe(
    'The demo has no page for Wuraola at 30, Sat 28 Nov at 13:00.',
  );
});
