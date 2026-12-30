import { describe, expect, it } from 'vitest';

import {
  BUSY,
  type CalEvent,
  IRETI,
  ONE_PAUSED,
  PARTY,
  SECOND_BOOKING,
  USUAL,
  WEDDING,
  WITH_MEETINGS,
} from './calendarSample.ts';
import { rowTitle, speechIn } from './calendarSpeech.ts';
import {
  type EventRow,
  type Show,
  countsOf,
  daysOf,
  hiddenOn,
  lateBy,
  nextAfter,
  phaseOf,
  rowPhase,
  sharedNames,
} from './dayRules.ts';

const { t } = speechIn('en');
const days = (diary = USUAL, show: Show = 'all') =>
  daysOf(diary, show, (row) => rowTitle(row, t), 'en-GB');
const titles = (day: string, diary = USUAL, show: Show = 'all') =>
  (days(diary, show).get(day) ?? []).map((row) => [row.clock, rowTitle(row, t)]);
const MORNING = new Date('2026-10-24T08:41:00Z');

const eventRow = (event: CalEvent, day: string): EventRow => {
  const row = (days({ ...USUAL, events: [event] }).get(day) ?? []).find(
    ({ kind }) => kind === 'event',
  );
  if (row?.kind !== 'event') throw new Error(`${event.name} is not on ${day}.`);

  return row;
};

describe('the rows of a day', () => {
  it('gives a booking one row on each of its dates: its start, All day, its finish', () => {
    const rows = ['2026-11-05', '2026-11-06', '2026-11-07'].map((day) => eventRow(WEDDING, day));

    expect(rows.map(({ part, clock, nth, of }) => [part, clock, nth, of])).toEqual([
      ['starts', '17:00', 1, 3],
      ['continues', null, 2, 3],
      ['ends', '15:00', 3, 3],
    ]);
  });

  it('gives a one-day booking one row with both its hours', () => {
    expect(eventRow(PARTY, '2026-11-28')).toMatchObject({
      part: 'only',
      clock: '18:30',
      until: '23:30',
    });
  });

  it('keeps an overnight booking on its own two dates', () => {
    expect(eventRow(IRETI, '2026-10-31')).toMatchObject({ part: 'ends', clock: '01:00', nth: 2 });
    expect(days({ ...USUAL, events: [IRETI] }).has('2026-11-01')).toBe(false);
  });

  it('puts what runs all day first, then goes by the clock shown, then what is due by its day', () => {
    expect(titles('2026-11-06')).toEqual([
      [null, 'Adaeze & Tunde’s wedding continues'],
      ['13:00', 'Run of show begins'],
    ]);
    expect(titles('2026-11-02', SECOND_BOOKING)).toEqual([
      ['09:30', 'Run of show begins'],
      ['10:00', 'Consultation · Morenike Oyelaran'],
      ['12:00', 'Ifeoma at 50 ends'],
      [null, 'Give final numbers to the kitchen'],
    ]);
  });

  it('puts rows of one hour, or of none, by their title', () => {
    const turned = {
      ...USUAL,
      milestones: USUAL.milestones
        .map((one) => ({ ...one, event: one.event === IRETI ? WEDDING : IRETI }))
        .reverse(),
    };
    expect(titles('2026-10-24', turned).map(([, title]) => title)).toEqual([
      'Picks close',
      'Share tables',
    ]);
  });

  it('leaves out what Show does not name', () => {
    expect(titles('2026-11-05', USUAL, 'events')).toEqual([
      ['17:00', 'Adaeze & Tunde’s wedding starts'],
    ]);
    expect(titles('2026-10-24', USUAL, 'needs').map(([, title]) => title)).toEqual([
      'Share tables',
    ]);
    expect(titles('2026-11-02', WITH_MEETINGS, 'events')).toEqual([]);
  });

  it('finds the names two bookings share', () => {
    expect([...sharedNames(BUSY)]).toEqual(['Farida & Ekene’s wedding']);
  });
});

describe('what a booking says of itself', () => {
  const said = (at: string) =>
    ['2026-10-30', '2026-10-31'].map((day) => rowPhase(eventRow(IRETI, day), new Date(at)));

  it('is published until its start, and under way from that minute', () => {
    expect(said('2026-10-30T18:59:59Z')).toEqual(['published', 'published']);
    expect(said('2026-10-30T19:00:00Z')).toEqual(['happening', null]);
  });

  it('carries the label to its next date at its own midnight', () => {
    expect(said('2026-10-30T23:59:59Z')).toEqual(['happening', null]);
    expect(said('2026-10-31T00:00:00Z')).toEqual([null, 'happening']);
  });

  it('is finished on every date at its finish', () => {
    expect(said('2026-10-31T00:59:59Z')).toEqual([null, 'happening']);
    expect(said('2026-10-31T01:00:00Z')).toEqual(['finished', 'finished']);
  });

  it('stays paused through its own hours, and never says it is under way', () => {
    const paused = ONE_PAUSED.events.find(({ kept }) => kept === 'paused');

    expect(paused).toBeDefined();
    expect(phaseOf(paused as CalEvent, new Date('2026-11-01T12:00:00Z'))).toBe('paused');
  });
});

describe('what is late', () => {
  const on = (title: string, day: string) => {
    const found = USUAL.milestones.find((one) => one.title === title && one.day === day);
    if (found == null) throw new Error(`${title} is not on ${day}.`);

    return found;
  };
  const kitchen = on('Give final numbers to the kitchen', '2026-10-22');

  it('counts whole days in the calendar, not hours', () => {
    expect(lateBy(kitchen, MORNING)).toBe(2);
    expect(lateBy(kitchen, new Date('2026-10-23T00:00:00Z'))).toBe(1);
  });

  it('is not late on its own day where it is due by the day', () => {
    expect(lateBy(kitchen, new Date('2026-10-22T22:00:00Z'))).toBeNull();
  });

  it('is late the moment its hour has passed, and a day late from the next date', () => {
    const timed = { ...kitchen, at: '2026-10-22T15:00:00Z' };

    expect(lateBy(timed, new Date('2026-10-22T14:59:00Z'))).toBeNull();
    expect(lateBy(timed, new Date('2026-10-22T15:00:00Z'))).toBe(0);
    expect(lateBy(timed, new Date('2026-10-23T08:00:00Z'))).toBe(1);
  });

  it('is only ever the reader’s own', () => {
    expect(lateBy({ ...kitchen, owner: 'automatic' }, MORNING)).toBeNull();
  });
});

describe('what is counted and what is hidden', () => {
  it('counts each kind once', () => {
    expect(countsOf(days().get('2026-10-24') ?? [], MORNING)).toEqual({
      events: 0,
      meetings: 0,
      milestones: 2,
      needs: 1,
      late: 0,
    });
  });

  it('tells what a choice has emptied from a day, by kind', () => {
    expect(hiddenOn('2026-10-31', days(SECOND_BOOKING), days(SECOND_BOOKING, 'needs'))).toEqual({
      events: 2,
      milestones: 1,
      meetings: 0,
    });
  });

  it('says nothing of a day that still has a row, or never had one', () => {
    expect(hiddenOn('2026-11-05', days(), days(USUAL, 'events'))).toBeNull();
    expect(hiddenOn('2026-12-01', days(), days(USUAL, 'events'))).toBeNull();
  });

  it('goes from an empty month to the next date that holds something under the choice', () => {
    expect(nextAfter({ year: 2026, month: 12 }, days())).toBe('2027-01-09');
    expect(nextAfter({ year: 2026, month: 12 }, days(USUAL, 'needs'))).toBeNull();
  });
});
