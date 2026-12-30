import {
  type CalendarMonth,
  addDays,
  dayDate,
  daysBetween,
  monthOfDay,
  shiftMonth,
} from '@soirely/domain';

import { REACH_MONTHS, firstOf } from '../../kit/calendar.ts';
import type { CalEvent } from './calendarSample.ts';
import {
  type Days,
  type EventRow,
  type MeetingRow,
  type MilestoneRow,
  type Row,
  countsOf,
  lateBy,
} from './dayRules.ts';

export interface WeekLook {
  number: number;
  line: number;
  bar: number;
  gap: number;
  least: number;
  top: number;
  foot: number;
  named: number;
  fit: number;
}

export const WEEK_LOOKS = {
  phone: { number: 24, line: 18, bar: 18, gap: 3, least: 52, top: 4, foot: 6, named: 16, fit: 3 },
  wide: { number: 26, line: 22, bar: 22, gap: 4, least: 72, top: 6, foot: 8, named: 18, fit: 3 },
  big: { number: 36, line: 30, bar: 14, gap: 4, least: 60, top: 4, foot: 6, named: 30, fit: 2 },
} as const satisfies Record<string, WeekLook>;

export interface Bar {
  event: CalEvent;
  lane: number;
  from: number;
  to: number;
  /** Whether the booking starts and ends inside this week's bar. */
  first: boolean;
  last: boolean;
}

export type MarkKind = 'late' | 'needs' | 'milestone' | 'meeting';

export interface MarkCount {
  kind: MarkKind;
  count: number;
}

export type Entry = MilestoneRow | MeetingRow;

export type CellLine =
  { kind: 'counts'; marks: readonly MarkCount[] } | { kind: 'entry'; row: Entry };

export interface CellPlan {
  day: string;
  rows: readonly Row[];
  /** The line its marks or titles start on, under the bars. */
  from: number;
  lines: readonly CellLine[];
  more: number;
}

export interface WeekPlan {
  start: string;
  bars: readonly Bar[];
  cells: readonly CellPlan[];
  first: number | null;
  /** How far down each line under the numbers starts. */
  tops: readonly number[];
  height: number;
}

const WEEK = 7;

export function weekStarting(day: string, firstDay: number): string {
  return addDays(day, -((dayDate(day).getUTCDay() - firstDay + WEEK) % WEEK));
}

export function weeksAround(
  month: CalendarMonth,
  firstDay: number,
  reach = REACH_MONTHS,
): string[] {
  const from = weekStarting(firstOf(shiftMonth(month, -reach)), firstDay);
  const until = firstOf(shiftMonth(month, reach + 1));
  const weeks = Math.ceil(daysBetween(from, until) / WEEK);

  return Array.from({ length: weeks }, (_, index) => addDays(from, index * WEEK));
}

export function weekOf(weeks: readonly string[], day: string): number {
  const index = Math.floor(daysBetween(weeks[0] ?? day, day) / WEEK);

  return Math.min(Math.max(index, 0), weeks.length - 1);
}

/** The month a week at the top of the page stands for: its last day's, so it turns with the week that holds the 1st. */
export function monthAtTop(start: string): CalendarMonth {
  return monthOfDay(addDays(start, WEEK - 1));
}

function barsOf(cells: readonly (readonly Row[])[]): Bar[] {
  const found = new Map<string, Omit<Bar, 'lane'>>();
  cells.forEach((rows, col) =>
    rows.forEach((row) => {
      if (row.kind !== 'event') return;
      const { event, part }: EventRow = row;
      const bar = found.get(event.id);
      found.set(event.id, {
        event,
        from: bar?.from ?? col,
        to: col,
        first: bar?.first ?? (part === 'only' || part === 'starts'),
        last: part === 'only' || part === 'ends',
      });
    }),
  );
  const taken: boolean[][] = [];

  return [...found.values()]
    .sort((a, b) => a.from - b.from || b.to - b.from - (a.to - a.from))
    .map((bar) => {
      const cols = Array.from({ length: bar.to - bar.from + 1 }, (_, index) => bar.from + index);
      let lane = 0;
      while (cols.some((col) => taken[lane]?.[col])) lane += 1;
      const held = (taken[lane] ??= []);
      cols.forEach((col) => {
        held[col] = true;
      });

      return { ...bar, lane };
    });
}

export function marksOf(rows: readonly Row[], now: Date): MarkCount[] {
  const { late, needs, milestones, meetings } = countsOf(rows, now);
  const marks: MarkCount[] = [
    { kind: 'late', count: late },
    { kind: 'needs', count: needs - late },
    { kind: 'milestone', count: milestones - needs },
    { kind: 'meeting', count: meetings },
  ];

  return marks.filter(({ count }) => count > 0);
}

const LATE = 0;
const NEEDS = 1;
const REST = 2;

function urgency({ milestone }: MilestoneRow, now: Date): number {
  if (lateBy(milestone, now) != null) return LATE;

  return milestone.owner === 'you' ? NEEDS : REST;
}

/** The lines a full cell keeps where it cannot hold them all: the consultations it had, then the most pressing milestones, in the order the day has them. */
export function linesKept(entries: readonly Entry[], room: number, now: Date): Entry[] {
  if (entries.length <= room) return [...entries];
  const meetings = entries.slice(0, room).filter((row) => row.kind === 'meeting');
  const pressing = entries
    .filter((row) => row.kind === 'milestone')
    .sort((a, b) => urgency(a, now) - urgency(b, now))
    .slice(0, Math.max(0, room - meetings.length));
  const kept = new Set<Entry>([...meetings, ...pressing]);

  return entries.filter((row) => kept.has(row));
}

function cellOf(
  day: string,
  rows: readonly Row[],
  lanes: readonly number[],
  { fit, titles, abreast, now }: Drawn,
): CellPlan {
  const from = Math.min(fit, 1 + Math.max(-1, ...lanes));
  const under = lanes.filter((lane) => lane >= fit).length;
  const entries = rows.filter((row) => row.kind !== 'event');
  if (titles) {
    const kept = linesKept(entries, fit - from, now);

    return {
      day,
      rows,
      from,
      lines: kept.map((row) => ({ kind: 'entry', row })),
      more: under + entries.length - kept.length,
    };
  }
  const marks = marksOf(rows, now);
  const lines = Array.from({ length: Math.ceil(marks.length / abreast) }, (_, index) => ({
    kind: 'counts' as const,
    marks: marks.slice(index * abreast, (index + 1) * abreast),
  }));

  return { day, rows, from, lines, more: under };
}

interface Drawn {
  fit: number;
  /** An iPad's whole month names what falls on a day; anywhere narrower counts it by kind. */
  titles: boolean;
  /** How many counts stand on one line. */
  abreast: number;
  now: Date;
}

export interface MonthLook extends WeekLook {
  titles: boolean;
  abreast: number;
}

/** A week as it is drawn, every height known before it is, so the months can be gone through without drawing them. */
export function weekPlan(start: string, days: Days, look: MonthLook, now: Date): WeekPlan {
  const dates = Array.from({ length: WEEK }, (_, index) => addDays(start, index));
  const held = dates.map((day) => days.get(day) ?? []);
  const every = barsOf(held);
  const bars = every.filter(({ lane }) => lane < look.fit);
  const cells = dates.map((day, col) =>
    cellOf(
      day,
      held[col] ?? [],
      every.filter(({ from, to }) => from <= col && col <= to).map(({ lane }) => lane),
      { ...look, now },
    ),
  );
  const at = dates.findIndex((day) => day.endsWith('-01'));
  const first = at < 0 ? null : at;
  const lead = first == null ? 0 : look.named + look.gap;
  const lines = Math.max(
    0,
    ...bars.map(({ lane }) => lane + 1),
    ...cells.map(({ from, lines, more }) => from + lines.length + (more > 0 ? 1 : 0)),
  );
  const tall = (line: number) => {
    const worded = cells.some(
      ({ from, lines, more }) => line >= from && line < from + lines.length + (more > 0 ? 1 : 0),
    );

    return worded ? look.line : look.bar;
  };
  const tops: number[] = [];
  let down = look.top + lead + look.number;
  for (let line = 0; line < lines; line += 1) {
    tops.push(down + look.gap);
    down += look.gap + tall(line);
  }

  return {
    start,
    bars,
    cells,
    first,
    tops,
    height: Math.max(look.least + lead, down + look.foot),
  };
}

export function offsetsOf(weeks: readonly WeekPlan[]): number[] {
  const offsets = [0];
  for (const { height } of weeks) offsets.push((offsets.at(-1) ?? 0) + height);

  return offsets;
}

export type KeyKind = 'event' | MarkKind;

export function keyOf(
  has: { events: boolean; milestones: boolean; meetings: boolean },
  show: 'all' | 'events' | 'needs',
): KeyKind[] {
  const kinds: (KeyKind | false)[] = [
    show !== 'needs' && has.events && 'event',
    show !== 'events' && has.milestones && 'late',
    show !== 'events' && has.milestones && 'needs',
    show === 'all' && has.milestones && 'milestone',
    show === 'all' && has.meetings && 'meeting',
  ];

  return kinds.filter((kind) => kind !== false);
}

export function marksIn(weeks: readonly WeekPlan[]): boolean {
  return weeks.some(({ cells }) =>
    cells.some(({ rows }) => rows.some(({ kind }) => kind === 'milestone')),
  );
}

export function weeksOf(month: CalendarMonth, firstDay: number): string[] {
  const last = addDays(firstOf(shiftMonth(month, 1)), -1);
  const from = weekStarting(firstOf(month), firstDay);

  return Array.from({ length: Math.floor(daysBetween(from, last) / WEEK) + 1 }, (_, index) =>
    addDays(from, index * WEEK),
  );
}
