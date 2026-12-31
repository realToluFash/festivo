import { expect, it } from 'vitest';

import { type ConsultationState, consultationStart } from '../enquiries/ConsultationsModel.ts';
import { homeOf } from '../eventsHome/eventsHomeRules.ts';
import { startOf as eventsAt } from '../eventsHome/eventsHomeStates.ts';
import { seenOf } from '../eventsHome/eventsHomeTold.ts';
import { VIEWER } from '../overviewStages/overviewStagesSample.ts';
import {
  type CalEvent,
  type Diary,
  NOTHING_LATE,
  TABLES_SHARED,
  USUAL,
  WITH_PAST,
} from './calendarSample.ts';
import { rowTitle, speechIn } from './calendarSpeech.ts';
import { STATES, startOf } from './calendarStates.ts';
import { AS_ON_EVENTS, eventWay, wayOf } from './calendarWays.ts';
import { type Row, daysOf } from './dayRules.ts';

const EN = speechIn('en');
const diaries = [...new Set(STATES.map((state) => startOf(state).diary))];
const rowsOf = (diary: Diary): Row[] =>
  [...daysOf(diary, 'all', (row) => rowTitle(row, EN), 'en-GB').values()].flat();
const rows = diaries.flatMap(rowsOf);
const NOW = new Date('2026-10-24T08:41:00Z');
const ON = { diary: WITH_PAST, now: NOW, creates: true };
const said = (row: Row) => {
  const way = wayOf(row, ON);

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

const opened = (event: CalEvent, on: Partial<typeof ON> = {}) => {
  const way = eventWay(event, { ...ON, ...on });
  if (!('seen' in way) || way.seen == null) throw new Error(`${event.name} opens no page`);

  return { href: way.href, told: way.seen.told };
};
const inDiary = (id: string) => WITH_PAST.events.find((event) => event.id === id)!;
const OPENS = WITH_PAST.events.filter(({ kept }) => kept !== 'calledOff');

it('opens the same page of a booking as Events does, at the day, the hours and the venue of its row (sc-204075)', () => {
  const { events, at, reads, can } = eventsAt('upcomingTab');
  const { upcoming, drafts, past } = homeOf(events, new Date(at), 'en-GB');
  const listed = [...upcoming, ...drafts, ...past];

  expect(Date.parse(at)).toBe(NOW.getTime());
  expect(OPENS).toHaveLength(8);
  for (const event of OPENS) {
    const { href, told } = opened(event);
    const { name, startsAt, endsAt, timeZone, venue } = told.event;
    expect({ name, startsAt, endsAt, zone: timeZone, place: venue?.place ?? null }).toEqual({
      ...{ name: event.name, startsAt: event.startsAt, endsAt: event.endsAt },
      ...{ zone: event.zone, place: event.place },
    });
    const row = listed.find(({ id }) => id === event.id)!;
    expect(told).toEqual(seenOf(row, { now: NOW, reads, can }).told);
    expect(href).toBe(`/demo/overview-stages?event=${event.id}&list=${AS_ON_EVENTS.state}`);
  }
});

it('says why where the page of a paused event, or of one called off, is not drawn', () => {
  const ireti = inDiary('evt-ireti-2');
  expect(eventWay({ ...ireti, kept: 'paused' }, ON)).toEqual({
    says: 'The demo has no page for Ireti at 40 while it is paused.',
  });
  expect(eventWay(inDiary('evt-past-reunion'), ON)).toEqual({
    says: 'The demo has no page for Okonkwo family reunion, which was called off.',
  });
});

it('opens an event with the tasks this calendar still has for it', () => {
  const tasks = (diary: Diary) =>
    opened(inDiary('evt-ireti-2'), { diary }).told.tasks.map(({ key, due }) => [key, due]);
  expect(tasks(USUAL)).toEqual([
    ['finalNumbers', '2026-10-22'],
    ['tables', '2026-10-24'],
  ]);
  expect(tasks(TABLES_SHARED)).toEqual([['finalNumbers', '2026-10-22']]);
  expect(tasks(NOTHING_LATE)).toEqual([]);
});

it('has guests in at a booking that is under way or over', () => {
  const at = (hour: string) => opened(inDiary('evt-ireti-2'), { now: new Date(hour) }).told.arrived;
  expect([
    ...['2026-10-24T08:41:00Z', '2026-10-30T19:10:00Z', '2026-10-30T19:40:00Z'].map(at),
    at('2026-10-31T01:00:00Z'),
  ]).toEqual([0, 0, 14, 29]);
});

it('gives nothing to change to a reader who may not create', () => {
  expect(opened(inDiary('evt-wed-4'), { creates: false }).told.reader).toBe(VIEWER);
  expect(opened(inDiary('evt-wed-4')).told.reader).not.toBe(VIEWER);
});

it('says of every run of show that the demo has no schedule for it', () => {
  const runs = rows.filter((row) => row.kind === 'milestone');
  expect(runs.map((row) => row.milestone.event.id)).toContain('evt-wed-4');
  for (const run of runs) expect(said(run)).toMatch(/^The demo has no schedule for /);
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
