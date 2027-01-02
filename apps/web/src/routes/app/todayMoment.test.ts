import type { ListedEvent } from '@soirely/api-client';
import { createInstance } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../../i18n/locales/en.json';
import { todayMoment } from './todayMoment.ts';

const i18n = createInstance();
beforeAll(() =>
  i18n.init({
    resources: { en: { translation: en } },
    lng: 'en',
    interpolation: { escapeValue: false },
  }),
);

const NOW = new Date('2026-11-03T09:41:00Z');
const AT = new Date('2026-11-03T09:40:00Z');
const LONDON = { timeZone: 'Europe/London', locale: 'en-GB' };

function event(name: string, rest: Partial<ListedEvent> = {}): ListedEvent {
  return {
    id: name,
    organisationId: 'org',
    name,
    type: 'wedding',
    status: 'live',
    phase: 'live',
    startsAt: '2026-11-06T19:00:00Z',
    endsAt: '2026-11-08T14:00:00Z',
    timeZone: 'Europe/London',
    dayCount: 3,
    currency: 'GBP',
    cover: null,
    venue: { name: 'The Landmark', address: null },
    arrivalNote: null,
    hosts: [],
    thankYou: null,
    madeLiveAt: '2026-10-01T00:00:00Z',
    pausedAt: null,
    concludedAt: null,
    createdAt: '2026-10-01T00:00:00Z',
    permissions: [],
    milestones: [],
    ...rest,
  };
}

const moment = (events: ListedEvent[], now = NOW) =>
  todayMoment({ events, at: AT }, now, LONDON, 'Folake', i18n.t);

describe('todayMoment', () => {
  it("says a live event's own day when the reader's date has moved on (sc-226967)", () => {
    const gala = event('Gala', {
      phase: 'happening_now',
      startsAt: '2027-01-01T00:05:00Z',
      endsAt: '2027-01-01T23:55:00Z',
      dayCount: 1,
    });
    const now = new Date('2027-01-01T23:21:00Z');
    const day = todayMoment(
      { events: [gala], at: now },
      now,
      { timeZone: 'Africa/Lagos', locale: 'en-GB' },
      'Folake',
      i18n.t,
    );

    expect(day.now?.live).toBe('Day 1 of 1 · The Landmark');
    expect(day.events[0]).toMatchObject({ count: 'Day 1 of 1', live: true });
  });

  it('a planning day greets, names the next event, and has nothing waiting on a source it lacks', () => {
    const plan = moment([event('Wedding'), event('Draft', { status: 'draft', phase: 'draft' })]);

    expect(plan).toMatchObject({
      kind: 'plan',
      full: false,
      eyebrow: 'Tuesday 3 November',
      hello: 'Good morning, Folake',
      sub: 'Wedding starts on Friday.',
      now: null,
    });
    expect(plan.bars.map(({ event: { id }, ...bar }) => [id, bar])).toEqual([
      ['Wedding', { start: 3, span: 3, label: '3 days', openLeft: false, lane: 0 }],
    ]);
    expect(
      plan.agenda.map(({ day, when, items }) => [day, when, items.map((item) => item.title)]),
    ).toEqual([
      ['Today', 'Tue 3 Nov', []],
      ['Fri 6 Nov', 'in 3 days', ['Wedding starts']],
      ['Sat 7 Nov', 'in 4 days', ['Wedding continues']],
      ['Sun 8 Nov', 'in 5 days', ['Wedding ends']],
    ]);
    expect(plan.agenda.flatMap(({ items }) => items.map(({ time }) => time))).toEqual([
      '19:00',
      'All day',
      '14:00',
    ]);
    expect(plan.events[0]?.dates).toEqual({ first: 'Friday 6 Nov', last: 'Sunday 8 Nov' });
    expect(plan.events.map(({ count, stage, draft }) => [count, stage, draft])).toEqual([
      ['In 3 days', 'Final week', false],
      ['Draft', null, true],
    ]);
  });

  it('a milestone on another event’s day is a dot', () => {
    const later = event('Party', {
      startsAt: '2026-11-28T18:00:00Z',
      endsAt: '2026-11-28T23:00:00Z',
      dayCount: 1,
      milestones: [
        {
          at: '2026-11-04T10:00:00Z',
          title: 'Replies close',
          note: null,
          owner: 'automatic',
          area: 'guests',
          action: null,
          done: false,
        },
      ],
    });
    const plan = moment([later]);

    expect(plan.days.map(({ dots }) => dots.map(({ id }) => id))).toEqual([
      [],
      ['Party'],
      [],
      [],
      [],
      [],
      [],
    ]);
    expect(plan.sub).toBe('Party starts on Sat 28 Nov.');
  });

  it('a bar takes the first row free on every day it covers (sc-37302)', () => {
    const spanning = (name: string, first: string, last: string, dayCount: number) =>
      event(name, {
        startsAt: `2026-11-${first}T10:00:00Z`,
        endsAt: `2026-11-${last}T20:00:00Z`,
        dayCount,
      });
    const plan = moment([
      spanning('A', '03', '06', 4),
      spanning('B', '05', '08', 4),
      spanning('C', '07', '09', 3),
      spanning('D', '20', '21', 2),
    ]);

    expect(
      plan.bars.map(({ event: { id }, start, span, lane }) => [id, start, span, lane]),
    ).toEqual([
      ['A', 0, 4, 0],
      ['B', 2, 4, 1],
      ['C', 4, 3, 0],
    ]);
  });

  it('on the day, the cover is Now', () => {
    const day = moment(
      [event('Wedding', { phase: 'happening_now' })],
      new Date('2026-11-07T16:10:00Z'),
    );

    expect(day.kind).toBe('day');
    expect(day.hello).toBe('Good afternoon, Folake');
    expect(day.now).toMatchObject({
      name: 'Wedding',
      live: 'Day 2 of 3 · The Landmark',
      ends: 'Ends tomorrow, Sun 8 Nov at 14:00',
    });
    expect(day.bars[0]).toMatchObject({ start: 0, span: 2, label: 'day 2 of 3', openLeft: true });
    expect(day.events[0]).toMatchObject({ count: 'Day 2 of 3', live: true, stage: null });
  });

  it('Now ends today on the last day, and on a date two days out', () => {
    const ends = (now: string) =>
      moment([event('Wedding', { phase: 'happening_now' })], new Date(now)).now?.ends;

    expect(ends('2026-11-08T09:00:00Z')).toBe('Ends today at 14:00');
    expect(ends('2026-11-06T20:00:00Z')).toBe('Ends Sun 8 Nov at 14:00');
  });

  it('an event day outside this year carries its year: when Now ends, when it starts, and what is next', () => {
    const long = event('Long run', {
      phase: 'happening_now',
      startsAt: '2026-10-31T10:00:00Z',
      endsAt: '2028-04-29T16:00:00Z',
      dayCount: 547,
    });
    const nextYear = event('New year', {
      startsAt: '2027-02-13T18:00:00Z',
      endsAt: '2027-02-13T23:00:00Z',
      dayCount: 1,
    });

    expect(moment([long]).now?.ends).toBe('Ends Sat, 29 Apr 2028 at 17:00');
    expect(moment([nextYear])).toMatchObject({
      sub: 'New year starts on Sat, 13 Feb 2027.',
      nextUp: { name: 'New year', when: 'Sat, 13 Feb 2027 · in 102 days' },
    });
  });

  it('writes each day’s narrow weekday and the full one a screen reader hears (sc-61548)', () => {
    const plan = moment([event('Wedding')]);

    expect(plan.days.map(({ narrow }) => narrow).join(' ')).toBe('T W T F S S M');
    expect(plan.days.map(({ spoken, number }) => `${spoken} ${number}`)[3]).toBe('Friday 6');
  });

  it("takes this year from today in the event's zone, not the reader's", () => {
    const newYearsEve = new Date('2026-12-31T12:00:00Z');
    const auckland = { timeZone: 'Pacific/Auckland', venue: null };
    const summer = event('Summer', {
      ...auckland,
      phase: 'happening_now',
      startsAt: '2026-12-30T20:00:00Z',
      endsAt: '2027-01-04T05:00:00Z',
      dayCount: 6,
    });
    const picnic = event('Picnic', {
      ...auckland,
      startsAt: '2027-01-08T23:00:00Z',
      endsAt: '2027-01-09T04:00:00Z',
      dayCount: 1,
    });

    expect(moment([summer], newYearsEve).now?.ends).toBe('Ends Mon 4 Jan at 18:00');
    expect(moment([picnic], newYearsEve)).toMatchObject({
      sub: 'Picnic starts on Sat 9 Jan.',
      nextUp: { when: 'Sat 9 Jan · in 9 days' },
    });
  });

  it('a quiet week says so and shows what is next', () => {
    const quiet = moment([
      event('Party', {
        startsAt: '2026-11-28T18:00:00Z',
        endsAt: '2026-11-28T23:00:00Z',
        dayCount: 1,
      }),
    ]);

    expect(quiet.kind).toBe('quiet');
    expect(quiet.nextUp).toMatchObject({ name: 'Party', when: 'Sat 28 Nov · in 25 days' });
  });

  it('a first run welcomes', () => {
    expect(moment([])).toMatchObject({
      kind: 'first',
      hello: 'Welcome, Folake',
      sub: 'Your first event starts here.',
      events: [],
    });
  });
  it('an event later today that has not started counts Today, is not live, and the line under the greeting says when it starts', () => {
    const tonight = event('Tonight', {
      startsAt: '2026-11-03T19:00:00Z',
      endsAt: '2026-11-03T23:00:00Z',
      dayCount: 1,
    });
    const plan = moment([tonight]);

    expect(plan).toMatchObject({ kind: 'plan', now: null, sub: 'Tonight starts today at 19:00.' });
    expect(plan.events[0]).toMatchObject({ count: 'Today', live: false, stage: null });
    expect(moment([event('Wedding'), tonight]).sub).toBe('Tonight starts today at 19:00.');
  });

  it('a draft dated today is a draft, never live', () => {
    const draft = event('Draft', {
      status: 'draft',
      phase: 'draft',
      startsAt: '2026-11-03T08:00:00Z',
      endsAt: '2026-11-03T23:00:00Z',
      dayCount: 1,
    });

    expect(moment([draft]).events[0]).toMatchObject({ count: 'Draft', draft: true, live: false });
  });
});
