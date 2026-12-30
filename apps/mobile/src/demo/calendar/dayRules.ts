import {
  type CalendarMonth,
  addDays,
  dayDate,
  firstAndLastDay,
  formatEventClock,
  inMonth,
  wallDay,
} from '@soirely/domain';

import type { CalEvent, Diary, Meeting, Milestone } from './calendarSample.ts';

export const SHOWS = ['all', 'events', 'needs'] as const;
export type Show = (typeof SHOWS)[number];

export type Phase = 'published' | 'happening' | 'finished' | 'paused' | 'draft' | 'calledOff';

export type Part = 'only' | 'starts' | 'continues' | 'ends';

/** What stands at the head of a row: a clock, the whole day, or the day a date-only deadline falls on. */
interface Placed {
  key: string;
  day: string;
  clock: string | null;
}

export interface EventRow extends Placed {
  kind: 'event';
  event: CalEvent;
  part: Part;
  nth: number;
  of: number;
  /** The finish of a booking of one day, under its start. */
  until: string | null;
}

export interface MilestoneRow extends Placed {
  kind: 'milestone';
  milestone: Milestone;
}

export interface MeetingRow extends Placed {
  kind: 'meeting';
  meeting: Meeting;
}

export type Row = EventRow | MilestoneRow | MeetingRow;
export type Days = ReadonlyMap<string, readonly Row[]>;

const clockIn = (moment: string, zone: string) => formatEventClock(moment, zone, 'en-GB');

const DAY_MS = 24 * 60 * 60 * 1000;

export function daysBetween(from: string, to: string): number {
  return Math.round((dayDate(to).getTime() - dayDate(from).getTime()) / DAY_MS);
}

function eventRows(event: CalEvent): EventRow[] {
  const { firstDay, lastDay } = firstAndLastDay({ ...event, timeZone: event.zone });
  const of = daysBetween(firstDay, lastDay) + 1;
  const starts = clockIn(event.startsAt, event.zone);
  const ends = clockIn(event.endsAt, event.zone);

  return Array.from({ length: of }, (_, index) => {
    const part: Part =
      of === 1 ? 'only' : index === 0 ? 'starts' : index === of - 1 ? 'ends' : 'continues';
    const day = addDays(firstDay, index);

    return {
      kind: 'event',
      key: `${event.id}.${day}`,
      day,
      event,
      part,
      nth: index + 1,
      of,
      clock: part === 'continues' ? null : part === 'ends' ? ends : starts,
      until: part === 'only' ? ends : null,
    };
  });
}

function rowsOf({ events, milestones, meetings }: Diary, show: Show): Row[] {
  return [
    ...(show === 'needs' ? [] : events.flatMap(eventRows)),
    ...(show === 'events'
      ? []
      : milestones
          .filter(({ owner }) => show === 'all' || owner === 'you')
          .map((milestone) => ({
            kind: 'milestone' as const,
            key: milestone.id,
            day: milestone.day,
            milestone,
            clock: milestone.at == null ? null : clockIn(milestone.at, milestone.event.zone),
          }))),
    ...(show === 'all'
      ? meetings.map((meeting) => ({
          kind: 'meeting' as const,
          key: meeting.id,
          day: wallDay(meeting.startsAt, meeting.zone),
          meeting,
          clock: clockIn(meeting.startsAt, meeting.zone),
        }))
      : []),
  ];
}

const ALL_DAY = 0;
const TIMED = 1;
const BY_ITS_DAY = 2;

const standing = ({ kind, clock }: Row) =>
  clock != null ? TIMED : kind === 'event' ? ALL_DAY : BY_ITS_DAY;

const whose = (row: Row) =>
  row.kind === 'milestone'
    ? `${row.milestone.event.name}${row.milestone.event.startsAt}`
    : row.kind === 'event'
      ? row.event.startsAt
      : '';

/** Each day's rows: what runs all day, then by the clock each row shows, then what is due by its day; rows at one time go by title. */
export function daysOf(
  diary: Diary,
  show: Show,
  titled: (row: Row) => string,
  locale: string,
): Days {
  const days = new Map<string, Row[]>();
  for (const row of rowsOf(diary, show)) days.set(row.day, [...(days.get(row.day) ?? []), row]);
  for (const rows of days.values())
    rows.sort(
      (a, b) =>
        standing(a) - standing(b) ||
        (a.clock ?? '').localeCompare(b.clock ?? '') ||
        titled(a).localeCompare(titled(b), locale) ||
        whose(a).localeCompare(whose(b)),
    );

  return days;
}

export function phaseOf(event: CalEvent, now: Date): Phase {
  if (event.kept === 'draft' || event.kept === 'calledOff') return event.kept;
  if (now.getTime() >= Date.parse(event.endsAt)) return 'finished';
  if (event.kept === 'paused') return 'paused';

  return now.getTime() >= Date.parse(event.startsAt) ? 'happening' : 'published';
}

/** Under way, a booking says so on the row of the date it is where it happens, and on no other. */
export function rowPhase({ event, day }: EventRow, now: Date): Phase | null {
  const phase = phaseOf(event, now);

  return phase === 'happening' && day !== wallDay(now, event.zone) ? null : phase;
}

/** How many days late what waits for the reader is, 0 while it is the hour alone that has passed, and null while it is not late. */
export function lateBy({ owner, day, at, event }: Milestone, now: Date): number | null {
  if (owner !== 'you') return null;
  const today = wallDay(now, event.zone);
  if (day < today) return daysBetween(day, today);

  return at != null && Date.parse(at) <= now.getTime() ? 0 : null;
}

export const isDueToday = ({ day, event }: Milestone, now: Date) =>
  day === wallDay(now, event.zone);

export interface Counts {
  events: number;
  meetings: number;
  milestones: number;
  /** Of the milestones, what waits for the reader, and of those, what is late. */
  needs: number;
  late: number;
}

export function countsOf(rows: readonly Row[], now: Date): Counts {
  const milestones = rows.flatMap((row) => (row.kind === 'milestone' ? [row.milestone] : []));

  return {
    events: rows.filter(({ kind }) => kind === 'event').length,
    meetings: rows.filter(({ kind }) => kind === 'meeting').length,
    milestones: milestones.length,
    needs: milestones.filter(({ owner }) => owner === 'you').length,
    late: milestones.filter((one) => lateBy(one, now) != null).length,
  };
}

export interface Hidden {
  events: number;
  milestones: number;
  meetings: number;
}

/** What a choice in Show leaves out of a day it has emptied, or null where the day has a row left or had none to begin with. */
export function hiddenOn(day: string, every: Days, shown: Days): Hidden | null {
  const all = every.get(day) ?? [];
  if (all.length === 0 || (shown.get(day) ?? []).length > 0) return null;
  const count = (kind: Row['kind']) => all.filter((row) => row.kind === kind).length;

  return { events: count('event'), milestones: count('milestone'), meetings: count('meeting') };
}

export function daysIn(month: CalendarMonth, days: Days): string[] {
  return [...days.keys()].filter((day) => inMonth(day, month)).sort();
}

export function nextAfter(month: CalendarMonth, days: Days): string | null {
  const held = `${month.year}-${String(month.month).padStart(2, '0')}-31`;

  return [...days.keys()].filter((day) => day > held).sort()[0] ?? null;
}

/** The names two events the reader can read share, so that each of them says where it is. */
export function sharedNames({ events }: Diary): ReadonlySet<string> {
  const names = events.map(({ name }) => name);

  return new Set(names.filter((name, index) => names.indexOf(name) !== index));
}
