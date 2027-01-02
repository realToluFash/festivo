import { describe, expect, it } from 'vitest';

import type { TodayEvent } from './today.ts';
import { todayView } from './todayView.ts';

const NOW = new Date('2026-11-03T09:41:00Z');
const AT = new Date('2026-11-03T09:40:00Z');
const LONDON = { timeZone: 'Europe/London', locale: 'en-GB' };

function event(id: string, rest: Partial<TodayEvent> = {}): TodayEvent {
  return {
    id,
    name: id,
    status: 'live',
    phase: 'live',
    startsAt: '2026-11-06T19:00:00Z',
    endsAt: '2026-11-08T14:00:00Z',
    concludedAt: null,
    timeZone: 'Europe/London',
    dayCount: 3,
    milestones: [],
    ...rest,
  };
}

const view = (events: TodayEvent[], now = NOW) => todayView({ events, at: AT }, now, LONDON);

describe('todayView', () => {
  it('a planning week bars a multi-day event, names it under the greeting, and counts down to it', () => {
    const plan = view([event('wedding'), event('draft', { status: 'draft', phase: 'draft' })]);

    expect(plan).toMatchObject({ kind: 'plan', greeting: 'morning', on: '2026-11-03', now: null });
    expect(plan.bars.map(({ event: { id }, ...bar }) => [id, bar])).toEqual([
      ['wedding', { start: 3, span: 3, openLeft: false, dayToday: -2, lane: 0 }],
    ]);
    expect(plan.days.map(({ dots }) => dots.length)).toEqual([0, 0, 0, 0, 0, 0, 0]);
    expect(
      plan.agenda.map(({ day, daysAway, items }) => [
        day,
        daysAway,
        items.map((item) => item.kind),
      ]),
    ).toEqual([
      ['2026-11-03', 0, []],
      ['2026-11-06', 3, ['starts']],
      ['2026-11-07', 4, ['continues']],
      ['2026-11-08', 5, ['ends']],
    ]);
    expect(plan.sub).toMatchObject({ kind: 'startsOn', day: '2026-11-06', withinWeek: true });
    expect(plan.cards.map(({ count, live, finalWeek }) => [count, live, finalWeek])).toEqual([
      [{ kind: 'inDays', days: 3 }, false, true],
      [{ kind: 'draft' }, false, false],
    ]);
  });

  it('an event later today that has not started counts Today, is not live, and is the one the line under the greeting names', () => {
    const tonight = event('tonight', {
      startsAt: '2026-11-03T19:00:00Z',
      endsAt: '2026-11-03T23:00:00Z',
      dayCount: 1,
    });

    const alone = view([tonight]);
    expect(alone).toMatchObject({ kind: 'plan', now: null });
    expect(alone.cards[0]).toMatchObject({
      count: { kind: 'today' },
      live: false,
      finalWeek: false,
    });
    expect(alone.sub).toMatchObject({ kind: 'startsToday', event: { id: 'tonight' } });

    expect(view([event('wedding'), tonight]).sub).toMatchObject({
      kind: 'startsToday',
      event: { id: 'tonight' },
    });
  });

  it('a paused event past its first day counts its day, not Today, and is not live', () => {
    const card = view([
      event('paused', {
        status: 'paused',
        phase: 'paused',
        startsAt: '2026-11-01T10:00:00Z',
        endsAt: '2026-11-05T22:00:00Z',
        dayCount: 5,
      }),
    ]).cards[0];

    expect(card).toMatchObject({
      count: { kind: 'dayOf', day: 3, total: 5 },
      live: false,
      finalWeek: false,
    });
  });

  it('a draft dated today is a draft, never live', () => {
    const card = view([
      event('draft', {
        status: 'draft',
        phase: 'draft',
        startsAt: '2026-11-03T08:00:00Z',
        endsAt: '2026-11-03T23:00:00Z',
        dayCount: 1,
      }),
    ]).cards[0];

    expect(card).toMatchObject({ count: { kind: 'draft' }, draft: true, live: false });
  });

  it('tomorrow is one day away and in its final week', () => {
    const card = view([
      event('party', {
        startsAt: '2026-11-04T18:00:00Z',
        endsAt: '2026-11-04T23:00:00Z',
        dayCount: 1,
      }),
    ]).cards[0];

    expect(card).toMatchObject({
      count: { kind: 'inDays', days: 1 },
      live: false,
      finalWeek: true,
    });
  });

  it('on the day, Now is the event under way, its bar runs in from the left, and it ends tomorrow', () => {
    const day = view(
      [event('wedding', { phase: 'happening_now' })],
      new Date('2026-11-07T16:10:00Z'),
    );

    expect(day).toMatchObject({ kind: 'day', greeting: 'afternoon' });
    expect(day.now).toMatchObject({ dayToday: 2, lastDay: '2026-11-08', endsIn: 1 });
    expect(day.bars[0]).toMatchObject({ start: 0, span: 2, openLeft: true, dayToday: 2 });
    expect(day.cards[0]).toMatchObject({ count: { kind: 'dayOf', day: 2, total: 3 }, live: true });
  });

  describe("counts a live event's day by the calendar where it happens", () => {
    const loadedAt = new Date('2027-01-01T23:20:00Z');
    const zones = ['Europe/London', 'Africa/Lagos', 'America/New_York'];
    const gala = event('gala', {
      phase: 'happening_now',
      startsAt: '2027-01-01T00:05:00Z',
      endsAt: '2027-01-01T23:55:00Z',
      dayCount: 1,
    });
    const lagos = event('lagos', {
      phase: 'happening_now',
      startsAt: '2027-01-01T11:00:00Z',
      endsAt: '2027-01-03T11:00:00Z',
      timeZone: 'Africa/Lagos',
      dayCount: 3,
    });
    const midnight = event('midnight', {
      phase: 'happening_now',
      startsAt: '2027-01-01T23:50:00Z',
      endsAt: '2027-01-02T00:10:00Z',
      dayCount: 2,
    });
    const seen = (events: TodayEvent[], now: string, timeZone: string, at = loadedAt) =>
      todayView({ events, at }, new Date(now), { timeZone, locale: 'en-GB' });

    it.each(zones)('each on its own day, two at once, read in %s', (timeZone) => {
      const day = seen([lagos, gala], '2027-01-01T23:21:00Z', timeZone);

      expect(day.now).toMatchObject({ event: { id: 'gala' }, dayToday: 1 });
      expect(day.cards.map(({ event: { id }, count, live }) => [id, count, live])).toEqual([
        ['gala', { kind: 'dayOf', day: 1, total: 1 }, true],
        ['lagos', { kind: 'dayOf', day: 2, total: 3 }, true],
      ]);
      expect(day.bars.find((bar) => bar.event.id === 'lagos')?.dayToday).toBe(2);
      expect(seen([gala], '2027-01-01T23:55:00Z', timeZone).now).toBeNull();
    });

    it.each(zones)("turning at the event's midnight, read in %s", (timeZone) => {
      const dayAt = (now: string) => {
        const day = seen([midnight], now, timeZone, new Date('2027-01-01T23:55:00Z'));

        return [day.now?.dayToday, day.cards[0]?.count, day.bars[0]?.dayToday];
      };

      expect(dayAt('2027-01-01T23:59:59Z')).toEqual([1, { kind: 'dayOf', day: 1, total: 2 }, 1]);
      expect(dayAt('2027-01-02T00:00:00Z')).toEqual([2, { kind: 'dayOf', day: 2, total: 2 }, 2]);
    });

    it("not started yet, though the reader's date is already past its first day", () => {
      const soon = { ...midnight, phase: 'live' as const };

      expect(seen([soon], '2027-01-01T23:21:00Z', 'Africa/Lagos').cards[0]).toMatchObject({
        count: { kind: 'today' },
        live: false,
      });
    });

    it.each(zones)('paused on its second day, read in %s', (timeZone) => {
      const paused = { ...lagos, status: 'paused' as const, phase: 'paused' as const };

      expect(seen([paused], '2027-01-01T23:21:00Z', timeZone).cards[0]).toMatchObject({
        count: { kind: 'dayOf', day: 2, total: 3 },
        live: false,
      });
    });
  });

  it('two events under way at once are barred in rows of their own, and one after them reuses the first', () => {
    const plan = view([
      event('wedding', { startsAt: '2026-11-02T10:00:00Z', endsAt: '2026-11-04T14:00:00Z' }),
      event('retreat', { startsAt: '2026-11-03T08:00:00Z', endsAt: '2026-11-05T14:00:00Z' }),
      event('summit', {
        startsAt: '2026-11-07T08:00:00Z',
        endsAt: '2026-11-08T14:00:00Z',
        dayCount: 2,
      }),
    ]);

    expect(
      plan.bars.map(({ event: { id }, start, span, lane }) => [id, start, span, lane]),
    ).toEqual([
      ['wedding', 0, 2, 0],
      ['retreat', 0, 3, 1],
      ['summit', 4, 2, 0],
    ]);
  });

  it("does not list an event's start or end twice: the timeline's own copy of them is left out", () => {
    const starts = {
      at: '2026-11-06T19:00:00Z',
      title: 'wedding starts',
      note: null,
      owner: 'event' as const,
      area: 'events',
      action: null,
      done: false,
    };
    const speeches = {
      ...starts,
      at: '2026-11-07T20:00:00Z',
      title: 'Speeches',
      owner: 'you' as const,
    };
    const plan = view([
      event('wedding', {
        milestones: [
          starts,
          { ...starts, at: '2026-11-08T14:00:00Z', title: 'wedding ends' },
          speeches,
        ],
      }),
    ]);

    expect(plan.agenda.flatMap(({ items }) => items.map((item) => item.kind))).toEqual([
      'starts',
      'continues',
      'milestone',
      'ends',
    ]);
  });

  it('a milestone on a day with no bar is a dot', () => {
    const party = event('party', {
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
    const plan = view([party]);

    expect(plan.days.map(({ dots }) => dots.map(({ id }) => id))).toEqual([
      [],
      ['party'],
      [],
      [],
      [],
      [],
      [],
    ]);
    expect(plan.sub).toMatchObject({ kind: 'startsOn', day: '2026-11-28', withinWeek: false });
  });

  it('a quiet week names what is next, and a first run welcomes', () => {
    const party = event('party', {
      startsAt: '2026-11-28T18:00:00Z',
      endsAt: '2026-11-28T23:00:00Z',
      dayCount: 1,
    });

    expect(view([party])).toMatchObject({
      kind: 'quiet',
      nextUp: { event: { id: 'party' }, day: '2026-11-28', daysAway: 25 },
    });
    expect(view([])).toMatchObject({
      kind: 'first',
      greeting: 'welcome',
      sub: { kind: 'first' },
      cards: [],
    });
  });
});
