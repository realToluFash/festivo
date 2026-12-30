import { describe, expect, it } from 'vitest';

import { BUSY, type Diary, SECOND_BOOKING, USUAL, WITH_PAST } from './calendarSample.ts';
import { rowTitle, speechIn } from './calendarSpeech.ts';
import { type Show, daysOf } from './dayRules.ts';
import {
  type MonthLook,
  WEEK_LOOKS,
  keyOf,
  linesKept,
  marksIn,
  marksOf,
  monthAtTop,
  weekOf,
  weekPlan,
  weekStarting,
  weeksAround,
} from './weekRules.ts';

const EN = speechIn('en');
const NOW = new Date('2026-10-24T08:41:00Z');
const PHONE: MonthLook = { ...WEEK_LOOKS.phone, titles: false, abreast: 2 };
const WIDE: MonthLook = { ...WEEK_LOOKS.wide, titles: true, abreast: 2 };
const BIG: MonthLook = { ...WEEK_LOOKS.big, titles: false, abreast: 1 };

const daysIn = (diary: Diary, show: Show = 'all') =>
  daysOf(diary, show, (row) => rowTitle(row, EN), 'en-GB');
const week = (start: string, look: MonthLook, diary: Diary = USUAL, show: Show = 'all') =>
  weekPlan(start, daysIn(diary, show), look, NOW);

describe('the weeks', () => {
  it('start on the day the reader’s week starts', () => {
    expect(weekStarting('2026-10-24', 1)).toBe('2026-10-19');
    expect(weekStarting('2026-10-24', 0)).toBe('2026-10-18');
  });

  it('run on without a gap across months and years', () => {
    const weeks = weeksAround({ year: 2026, month: 10 }, 1, 3);

    expect(weeks[0]).toBe('2026-06-29');
    expect(weeks[weekOf(weeks, '2027-01-02')]).toBe('2026-12-28');
    expect(weeks.at(-1)).toBe('2027-01-25');
  });

  it('turn the month with the week that holds its 1st', () => {
    expect(monthAtTop('2026-10-19')).toEqual({ year: 2026, month: 10 });
    expect(monthAtTop('2026-10-26')).toEqual({ year: 2026, month: 11 });
  });
});

describe('the bars', () => {
  it('cut a booking at the week’s edge, and say which end is which', () => {
    const before = week('2026-10-26', PHONE, SECOND_BOOKING).bars;
    const after = week('2026-11-02', PHONE, SECOND_BOOKING).bars;
    const ifeoma = (bars: typeof before) => bars.find(({ event }) => event.name === 'Ifeoma at 50');

    expect(ifeoma(before)).toMatchObject({ from: 5, to: 6, first: true, last: false });
    expect(ifeoma(after)).toMatchObject({ from: 0, to: 0, first: false, last: true });
  });

  it('give two bookings on one day a lane each', () => {
    const { bars } = week('2026-10-26', PHONE, SECOND_BOOKING);

    expect(bars.map(({ event, lane }) => [event.name, lane])).toEqual([
      ['Ireti at 40', 0],
      ['Ifeoma at 50', 1],
    ]);
  });

  it('stop at the lines a day has room for, and count the rest', () => {
    const { bars, cells } = week('2026-11-23', PHONE, BUSY);

    expect(bars).toHaveLength(3);
    expect(cells[5]?.more).toBe(1);
    expect(week('2026-11-23', BIG, BUSY).cells[5]?.more).toBe(2);
  });
});

describe('the marks', () => {
  const rows = (day: string, diary = USUAL) => daysIn(diary).get(day) ?? [];

  it('count what is late, what else is the reader’s, and the rest, each once', () => {
    expect(marksOf(rows('2026-10-24'), NOW)).toEqual([
      { kind: 'needs', count: 1 },
      { kind: 'milestone', count: 1 },
    ]);
    expect(marksOf(rows('2026-10-22'), NOW)).toEqual([{ kind: 'late', count: 1 }]);
  });

  it('keep consultations apart from milestones', () => {
    expect(marksOf(rows('2026-11-02', SECOND_BOOKING), NOW)).toEqual([
      { kind: 'needs', count: 1 },
      { kind: 'milestone', count: 1 },
      { kind: 'meeting', count: 1 },
    ]);
  });

  it('stand two to a line on a phone and one to a line at the largest text', () => {
    const linesOf = (look: MonthLook) =>
      week('2026-11-02', look, SECOND_BOOKING).cells[0]?.lines.map((line) =>
        line.kind === 'counts' ? line.marks.map(({ kind }) => kind) : [],
      );

    expect(linesOf(PHONE)).toEqual([['needs', 'milestone'], ['meeting']]);
    expect(linesOf(BIG)).toEqual([['needs'], ['milestone'], ['meeting']]);
  });

  it('leave nothing of what Show hides', () => {
    expect(week('2026-10-19', PHONE, USUAL, 'events').cells[5]?.lines).toEqual([]);
    expect(marksIn([week('2026-10-19', WIDE, USUAL, 'events')])).toBe(false);
    expect(marksIn([week('2026-10-19', WIDE)])).toBe(true);
    expect(marksIn([week('2026-11-23', WIDE)])).toBe(false);
  });
});

describe('a full cell on an iPad', () => {
  const named = (start: string, day: number, diary: Diary) => {
    const cell = week(start, WIDE, diary).cells[day];

    return {
      more: cell?.more,
      lines: cell?.lines.map((line) => (line.kind === 'entry' ? rowTitle(line.row, EN) : '')),
    };
  };

  it('keeps the reader’s own deadline over an earlier point of the day', () => {
    expect(named('2026-11-02', 0, SECOND_BOOKING)).toEqual({
      lines: ['Consultation · Morenike Oyelaran', 'Give final numbers to the kitchen'],
      more: 1,
    });
  });

  it('keeps what is overdue first, then what else is the reader’s, whatever their order in the day', () => {
    const [other, due] = daysIn(USUAL).get('2026-10-24') ?? [];
    const [late] = daysIn(USUAL).get('2026-10-22') ?? [];
    if (other?.kind !== 'milestone' || due?.kind !== 'milestone' || late?.kind !== 'milestone')
      throw new Error('The sample has all three.');
    const entries = [other, due, late];

    expect(linesKept(entries, 1, NOW)).toEqual([late]);
    expect(linesKept(entries, 2, NOW)).toEqual([due, late]);
  });

  it('names all it holds where they fit', () => {
    expect(named('2026-11-16', 5, BUSY).lines).toHaveLength(3);
    expect(named('2026-11-16', 5, BUSY).more).toBe(0);
  });

  it('has one line more for what it does not name', () => {
    const { cells, tops } = week('2026-11-02', WIDE, SECOND_BOOKING);

    expect(cells[0]?.from).toBe(1);
    expect(tops).toHaveLength(4);
  });
});

describe('how tall a week is', () => {
  it('is its least with nothing in it, and more by a line where a month begins', () => {
    expect(week('2026-12-07', PHONE).height).toBe(PHONE.least);
    expect(week('2026-11-30', PHONE).height).toBe(PHONE.least + PHONE.named + PHONE.gap);
  });

  it('grows with what the fullest day draws', () => {
    const { height, tops } = week('2026-11-02', PHONE, SECOND_BOOKING);

    expect(tops).toEqual([31, 52, 73]);
    expect(height).toBe(73 + PHONE.line + PHONE.foot);
  });

  it('gives a bar without words the bar’s own height', () => {
    expect(week('2026-09-21', BIG, WITH_PAST).tops).toEqual([44, 62]);
  });
});

describe('the key', () => {
  const has = { events: true, milestones: true, meetings: false };

  it('names the kinds the choice in Show lets the month draw', () => {
    expect(keyOf(has, 'all')).toEqual(['event', 'late', 'needs', 'milestone']);
    expect(keyOf(has, 'events')).toEqual(['event']);
    expect(keyOf(has, 'needs')).toEqual(['late', 'needs']);
  });

  it('names consultations only where the organisation has one', () => {
    expect(keyOf({ ...has, meetings: true }, 'all').at(-1)).toBe('meeting');
    expect(keyOf({ events: false, milestones: false, meetings: true }, 'all')).toEqual(['meeting']);
  });
});
