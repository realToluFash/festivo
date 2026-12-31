import type { Visit } from './guest.ts';
import { type SampleEvent, localDay, localTime } from './events.ts';
import type { DemoLink } from './settings.ts';

/** When the event is, as the page reads it: the end can be missing. */
export interface EventDates {
  startsAt: string;
  endsAt: string | null;
  timeZone: string;
}

export interface EventDays {
  first: string;
  last: string | null;
  firstDay: string;
  lastDay: string;
}

/** The last moment that counts as the event's (sc-4330): an end at exactly 00:00 in its zone belongs to the day before. */
export function lastMoment({ startsAt, endsAt, timeZone }: EventDates): Date {
  const start = new Date(startsAt);
  const end = endsAt == null ? start : new Date(endsAt);
  if (end <= start) return start;
  const midnight =
    localTime(end.toISOString(), timeZone) === '00:00' && end.getTime() % 60000 === 0;

  return midnight ? new Date(end.getTime() - 1) : end;
}

/** The first and last day as the browser's own range writes them, each whole; `last` is null for one day. */
export function daysOf(dates: EventDates, locale: string, withYear: boolean): EventDays {
  const start = new Date(dates.startsAt);
  const end = lastMoment(dates);
  const firstDay = localDay(start, dates.timeZone);
  const lastDay = localDay(end, dates.timeZone);
  const years = withYear || firstDay.slice(0, 4) !== lastDay.slice(0, 4);
  const format = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(years ? { year: 'numeric' } : {}),
    timeZone: dates.timeZone,
  });
  if (firstDay === lastDay) return { first: format.format(start), last: null, firstDay, lastDay };
  const parts = format.formatRangeToParts(start, end);
  const cut = parts.findLastIndex((part) => part.source === 'startRange') + 1;
  const to = parts.findIndex((part) => part.source === 'endRange');
  const text = (some: typeof parts) => some.map((part) => part.value).join('');

  return { first: text(parts.slice(0, cut)), last: text(parts.slice(to)), firstDay, lastDay };
}

const LONDON = 'Europe/London';

function dated(startsAt: string, endsAt: string | null): Partial<Visit> {
  return { dates: { startsAt, endsAt, timeZone: LONDON } };
}

const MIDNIGHT = dated('2027-06-12T15:00:00Z', '2027-06-13T23:00:00Z');

export const GUEST_DATES_STATES = {
  openOneDay: {
    name: 'One day: its single date and the start time',
    starts: dated('2026-11-05T18:00:00Z', '2026-11-05T23:00:00Z'),
  },
  openNoEnd: {
    name: 'A start and no end: the start’s date and time alone',
    starts: dated('2026-11-05T18:00:00Z', null),
  },
  openNoStart: {
    name: 'No start: no event date or time, the venue alone',
    starts: { dates: null },
  },
  openMidnight: {
    name: '12 June 16:00 to 00:00 on 14 June: the last day is 13 June',
    starts: MIDNIGHT,
  },
  openMidnightAway: {
    name: 'The same event, read from Auckland, where it starts on 13 June: still 12 to 13 June',
    starts: { ...MIDNIGHT, readerZone: 'Pacific/Auckland' },
  },
  openMidnightOneDay: {
    name: '12 June 16:00 to 00:00 on 13 June: one day, 12 June',
    starts: dated('2027-06-12T15:00:00Z', '2027-06-12T23:00:00Z'),
  },
  openAcrossMonths: {
    name: 'Across a month: both months named (open it at 320)',
    starts: dated('2026-11-28T18:00:00Z', '2026-12-01T15:00:00Z'),
  },
  openAcrossYears: {
    name: 'Across a year: both years named (open it at 320)',
    starts: dated('2026-12-30T18:00:00Z', '2027-01-02T15:00:00Z'),
  },
} satisfies Record<string, { name: string; starts: Partial<Visit> }>;

export type GuestDatesState = keyof typeof GUEST_DATES_STATES;

export function isGuestDatesState(value: string | null): value is GuestDatesState {
  return value != null && Object.hasOwn(GUEST_DATES_STATES, value);
}

export function guestDatesStarts(state: GuestDatesState): Partial<Visit> {
  return GUEST_DATES_STATES[state].starts;
}

export function datesOf({ startsAt, endsAt, timeZone }: SampleEvent): EventDates {
  return { startsAt, endsAt, timeZone };
}

export const GUEST_DATES_PAGES: readonly { name: string; states: readonly DemoLink[] }[] = [
  {
    name: 'The event’s first and last day (sc-219529)',
    states: (Object.keys(GUEST_DATES_STATES) as GuestDatesState[]).map((state) => ({
      to: `/demo/guest?state=${state}`,
      name: GUEST_DATES_STATES[state].name,
    })),
  },
];
