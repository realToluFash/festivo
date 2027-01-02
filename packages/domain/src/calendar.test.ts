import { describe, expect, it } from 'vitest';

import {
  firstAndLastDay,
  agendaDays,
  calendarDays,
  type CalendarEvent,
  cellShown,
  firstDayOfWeek,
  isOverdue,
  keptCalendarPlace,
  monthGrid,
  namesBar,
  needsLanding,
  readCalendarPlace,
  shiftMonth,
  wallDay,
  weekdayNames,
} from './calendar.ts';
import type { Milestone } from './timeline.ts';

function milestone(at: string, title: string): Milestone {
  return { at, title, note: null, owner: 'event', area: 'events', action: null, done: false };
}

function event(
  id: string,
  startsAt: string,
  timeZone: string,
  dayCount = 1,
  milestones: Milestone[] = [],
): CalendarEvent {
  return { id, startsAt, timeZone, dayCount, milestones };
}

const NOVEMBER = { year: 2026, month: 11 };

describe('Placing dates', () => {
  it("puts a date on the event's own calendar day, not the reader's", () => {
    const lagos = event('lagos', '2026-11-14T23:30:00Z', 'Africa/Lagos');

    expect(wallDay(lagos.startsAt, 'UTC')).toBe('2026-11-14');
    expect(wallDay(lagos.startsAt, 'America/New_York')).toBe('2026-11-14');
    expect([...calendarDays([lagos], 'all').keys()]).toEqual(['2026-11-15']);
  });

  it('lists a multi-day event on each of its days, across the end of a month', () => {
    const wedding = event('wedding', '2026-11-28T15:00:00+01:00', 'Europe/Paris', 4);
    const days = calendarDays([wedding], 'all');

    expect([...days.keys()]).toEqual(['2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01']);
    expect(days.get('2026-11-28')?.[0]).toMatchObject({ first: true, last: false });
    expect(days.get('2026-12-01')?.[0]).toMatchObject({ first: false, last: true });
    expect(agendaDays(NOVEMBER, days).map(({ day }) => day)).toEqual([
      '2026-11-28',
      '2026-11-29',
      '2026-11-30',
    ]);
    expect(agendaDays({ year: 2026, month: 12 }, days).map(({ day }) => day)).toEqual([
      '2026-12-01',
    ]);
  });

  it("puts a milestone on its event's day, and leaves it out under Events only", () => {
    const dinner = event('dinner', '2026-11-20T19:00:00+01:00', 'Africa/Lagos', 1, [
      milestone('2026-11-10T23:30:00Z', 'Send numbers to the kitchen'),
    ]);

    expect([...calendarDays([dinner], 'all').keys()]).toEqual(['2026-11-20', '2026-11-11']);
    expect([...calendarDays([dinner], 'events').keys()]).toEqual(['2026-11-20']);
  });

  it('orders a day: multi-day events, then single-day events by start, then milestones by time', () => {
    const late = event('late', '2026-11-14T20:00:00Z', 'UTC');
    const early = event('early', '2026-11-14T09:00:00Z', 'UTC', 1, [
      milestone('2026-11-14T08:00:00Z', 'Doors'),
    ]);
    const long = event('long', '2026-11-13T09:00:00Z', 'UTC', 3);
    const items = calendarDays([late, early, long], 'all').get('2026-11-14') ?? [];

    expect(
      items.map((item) => (item.kind === 'event' ? item.event.id : item.milestone.title)),
    ).toEqual(['long', 'early', 'late', 'Doors']);
  });
});

describe('The month grid', () => {
  it('starts each week on the given first day and covers the whole month', () => {
    const monday = monthGrid(NOVEMBER, 1, new Map());
    const sunday = monthGrid(NOVEMBER, 0, new Map());

    expect(monday[0]?.[0]?.day).toBe('2026-10-26');
    expect(monday.at(-1)?.at(-1)?.day).toBe('2026-12-06');
    expect(sunday[0]?.[0]?.day).toBe('2026-11-01');
    expect(sunday.at(-1)?.at(-1)?.day).toBe('2026-12-05');
    expect(monday[0]?.[0]?.inMonth).toBe(false);
  });

  it('keeps a multi-day event in one lane across its week', () => {
    const one = event('one', '2026-11-02T09:00:00Z', 'UTC', 2);
    const two = event('two', '2026-11-03T09:00:00Z', 'UTC', 2);
    const week = monthGrid(NOVEMBER, 1, calendarDays([one, two], 'all'))[1] ?? [];
    const lane = (day: number, id: string) =>
      week[day]?.slots.findIndex((slot) => slot?.kind === 'event' && slot.event.id === id);

    expect(lane(1, 'two')).toBe(1);
    expect(lane(2, 'two')).toBe(1);
    expect(week[2]?.slots[0]).toBeNull();
  });

  it('shows what fits and counts the rest as more', () => {
    const events = ['a', 'b', 'c', 'd'].map((id) => event(id, '2026-11-14T09:00:00Z', 'UTC'));
    const cell = monthGrid(NOVEMBER, 1, calendarDays(events, 'all'))
      .flat()
      .find(({ day }) => day === '2026-11-14');

    expect(cell == null ? null : cellShown(cell, 2).more).toBe(2);
    expect(cell == null ? null : cellShown(cell, 4).more).toBe(0);
  });

  it('names a bar on its first day and where it enters a new week', () => {
    expect(namesBar('2026-11-30', false, 1)).toBe(true);
    expect(namesBar('2026-12-01', false, 1)).toBe(false);
    expect(namesBar('2026-11-28', true, 1)).toBe(true);
  });
});

describe('The week', () => {
  it("starts on the locale's first day, as CLDR has it", () => {
    expect(firstDayOfWeek('en-US')).toBe(0);
    expect(firstDayOfWeek('en-GB')).toBe(1);
    expect(firstDayOfWeek('fr')).toBe(1);
    expect(firstDayOfWeek('pt-BR')).toBe(0);
  });

  it('names its days from that first day', () => {
    expect(weekdayNames('en', 1, 'short')[0]).toBe('Mon');
    expect(weekdayNames('en', 0, 'short')[0]).toBe('Sun');
  });
});

describe('The kept place', () => {
  it('reads back what it kept, and nothing from anything else', () => {
    const place = { view: 'agenda' as const, month: { year: 2027, month: 1 } };

    expect(readCalendarPlace(keptCalendarPlace(place))).toEqual(place);
    expect(readCalendarPlace('{"view":"week","month":"2027-01"}')).toBeNull();
    expect(readCalendarPlace('not json')).toBeNull();
    expect(readCalendarPlace(null)).toBeNull();
  });

  it('moves a month across the turn of a year', () => {
    expect(shiftMonth({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftMonth({ year: 2027, month: 1 }, -1)).toEqual({ year: 2026, month: 12 });
  });
});

describe('Only what needs you (sc-32803)', () => {
  const NOW = new Date('2026-11-10T12:00:00Z');
  const mine = (at: string, title: string, extra: Partial<Milestone> = {}): Milestone => ({
    ...milestone(at, title),
    owner: 'you',
    area: 'guests',
    ...extra,
  });
  const supper = (
    id: string,
    milestones: Milestone[],
    extra: Partial<CalendarEvent> = {},
  ): CalendarEvent => ({
    ...event(id, '2026-11-21T19:00:00Z', 'Europe/Dublin', 1, milestones),
    name: id,
    endsAt: '2026-11-21T22:00:00Z',
    status: 'live',
    permissions: ['guests.manage'],
    ...extra,
  });

  it('lists the rows Today lists, on their own days, and no event rows', () => {
    const days = calendarDays(
      [
        supper('a', [
          mine('2026-11-12T10:00:00Z', 'Send numbers'),
          mine('2026-11-12T09:00:00Z', 'Call caterer'),
          mine('2026-11-13T09:00:00Z', 'Done one', { done: true }),
          mine('2026-11-14T09:00:00Z', 'Not mine', { owner: 'event' }),
        ]),
        supper('b', [mine('2026-11-15T09:00:00Z', 'Read only')], { permissions: ['guests.read'] }),
        supper('c', [mine('2026-11-16T09:00:00Z', 'After it ended')], {
          status: 'ended',
          endsAt: '2026-11-09T22:00:00Z',
        }),
      ],
      'needs',
      NOW,
    );

    expect([...days.keys()]).toEqual(['2026-11-12']);
    expect(
      (days.get('2026-11-12') ?? []).map(
        (item) => item.kind === 'milestone' && item.milestone.title,
      ),
    ).toEqual(['Call caterer', 'Send numbers']);
  });

  it('lists nothing for a calendar that carries no permissions', () => {
    const bare = event('x', '2026-11-21T19:00:00Z', 'UTC', 1, [mine('2026-11-12T10:00:00Z', 'x')]);

    expect(calendarDays([bare], 'needs', NOW).size).toBe(0);
  });

  it('breaks a tie by the event start, then its name, then the title', () => {
    const at = '2026-11-12T10:00:00Z';
    const days = calendarDays(
      [
        supper('b', [mine(at, 'T')]),
        supper('a', [mine(at, 'Z'), mine(at, 'A')]),
        supper('early', [mine(at, 'T')], { startsAt: '2026-11-20T19:00:00Z' }),
      ],
      'needs',
      NOW,
    );

    expect(
      (days.get('2026-11-12') ?? []).map(
        (item) => `${item.event.name}:${item.kind === 'milestone' ? item.milestone.title : ''}`,
      ),
    ).toEqual(['early:T', 'a:A', 'a:Z', 'b:T']);
  });

  it('puts a row on its event day when the reader is across midnight', () => {
    const lagos = supper('lagos', [mine('2026-11-12T23:30:00Z', 'Late')], {
      timeZone: 'Africa/Lagos',
    });

    expect([...calendarDays([lagos], 'needs', NOW).keys()]).toEqual(['2026-11-13']);
  });

  describe('where Today lands', () => {
    const days = calendarDays(
      [supper('a', [mine('2026-11-12T10:00:00Z', 'One'), mine('2026-11-20T10:00:00Z', 'Two')])],
      'needs',
      NOW,
    );

    it('takes the day asked for when it holds a row', () => {
      expect(needsLanding(days, '2026-11-12', 'empty')).toBe('2026-11-12');
    });

    it("takes the month's next day with a row", () => {
      expect(needsLanding(days, '2026-11-13', 'empty')).toBe('2026-11-20');
    });

    it("takes the month's last day with a row once none is ahead", () => {
      expect(needsLanding(days, '2026-11-25', 'empty')).toBe('2026-11-20');
    });

    it('takes the empty line when the month holds none', () => {
      expect(needsLanding(days, '2026-12-03', 'empty')).toBe('empty');
    });
  });
});

describe('isOverdue', () => {
  const now = new Date('2026-11-12T12:00:00Z');

  it('is overdue from the moment its time arrives', () => {
    expect(isOverdue('2026-11-12T12:00:00Z', now)).toBe(true);
    expect(isOverdue('2026-11-11T09:00:00Z', now)).toBe(true);
  });

  it('is not overdue before its time', () => {
    expect(isOverdue('2026-11-12T12:00:01Z', now)).toBe(false);
  });
});

describe('Consultations on the Calendar (sc-31228)', () => {
  const consultation = {
    id: 'con_1',
    enquiryId: 'enq_1',
    clientName: 'Lucía Fernández',
    startsAt: '2026-11-19T23:30:00Z',
    endsAt: '2026-11-20T00:30:00Z',
    timeZone: 'Africa/Lagos',
  };
  const dinner = event('dinner', '2026-11-20T19:00:00Z', 'Africa/Lagos', 1, [
    milestone('2026-11-20T09:00:00Z', 'Numbers'),
  ]);

  it("puts a consultation on its own zone's day, in time order with the day's milestones", () => {
    const days = calendarDays([dinner], 'all', new Date('2026-11-01T00:00:00Z'), [consultation]);

    expect(days.get('2026-11-20')?.map((item) => item.kind)).toEqual([
      'event',
      'consultation',
      'milestone',
    ]);
    expect(days.get('2026-11-19')).toBeUndefined();
  });

  it('leaves consultations out of Events only and Only what needs you', () => {
    const now = new Date('2026-11-01T00:00:00Z');

    for (const show of ['events', 'needs'] as const) {
      const kinds = [...calendarDays([dinner], show, now, [consultation]).values()]
        .flat()
        .map((item) => item.kind);

      expect(kinds).not.toContain('consultation');
    }
  });

  it("sorts erased enquiries' consultations beside an event without throwing", () => {
    const erased = [
      { ...consultation, id: 'con_2', clientName: null },
      { ...consultation, id: 'con_3', clientName: null },
    ];
    const days = calendarDays([dinner], 'all', new Date('2026-11-01T00:00:00Z'), [
      ...erased,
      consultation,
    ]);

    expect(days.get('2026-11-20')?.map((item) => item.kind)).toEqual([
      'event',
      'consultation',
      'consultation',
      'consultation',
      'milestone',
    ]);
  });
});

describe('firstAndLastDay', () => {
  it.each([
    ['2027-06-14T00:00:00+01:00', '2027-06-13'],
    ['2027-06-13T23:00:00Z', '2027-06-13'],
    ['2027-06-13T00:00:00+01:00', '2027-06-12'],
    ['2027-06-14T00:01:00+01:00', '2027-06-14'],
    ['2027-06-13T23:01:00Z', '2027-06-14'],
    ['2027-06-14T15:00:00+01:00', '2027-06-14'],
    [null, '2027-06-12'],
  ])('an event that ends %s has its last day on %s where it happens', (endsAt, lastDay) => {
    expect(
      firstAndLastDay({ startsAt: '2027-06-12T15:00:00Z', endsAt, timeZone: 'Europe/London' }),
    ).toEqual({ firstDay: '2027-06-12', lastDay });
  });
});
