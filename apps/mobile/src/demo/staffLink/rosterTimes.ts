import { formatEventClock, spansADay } from '@soirely/domain';

/** sc-197123: the phone roster writes a shift as the web Roster does (sc-3908, apps/web staffTimes.ts). */
export interface Span {
  startsAt: string;
  endsAt: string;
}

export interface RosterTimes {
  long: boolean;
  timeZone: string;
  locale: string;
}

/** 24 hours or more on the event's clock, from the earlier of its start and the first shift's to the later of their ends; every shift counts, unassigned too. */
export function rosterTimes(
  event: Span,
  shifts: readonly Span[],
  timeZone: string,
  locale = 'en-GB',
): RosterTimes {
  const first = Math.min(
    Date.parse(event.startsAt),
    ...shifts.map((one) => Date.parse(one.startsAt)),
  );
  const last = Math.max(Date.parse(event.endsAt), ...shifts.map((one) => Date.parse(one.endsAt)));

  return { long: spansADay(first, last, timeZone), timeZone, locale };
}

function dayWords(moment: string, times: RosterTimes): string {
  return new Intl.DateTimeFormat(times.locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: times.timeZone,
  }).format(new Date(moment));
}

function dateOf(moment: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(moment));
}

/** "22:00 to 02:00"; on a long span "Fri 6 Nov, 22:00 to Sat 7 Nov, 02:00", the end's date left out on the start's. */
export function shiftWords(shift: Span, times: RosterTimes): string {
  const clock = (at: string) => formatEventClock(at, times.timeZone, times.locale);
  if (!times.long) return `${clock(shift.startsAt)} to ${clock(shift.endsAt)}`;
  const moment = (at: string) => `${dayWords(at, times)}, ${clock(at)}`;
  const sameDay = dateOf(shift.startsAt, times.timeZone) === dateOf(shift.endsAt, times.timeZone);

  return `${moment(shift.startsAt)} to ${sameDay ? clock(shift.endsAt) : moment(shift.endsAt)}`;
}

/** A row's words, and the moments they were written from, first shift first, so nothing reads the words back. */
export interface Shifts {
  shift: string | null;
  more: string[];
  spans: Span[];
}

/** A person's earliest shift, and their others for "+{n} more"; no shift is null. */
export function personShifts(own: readonly Span[], times: RosterTimes): Shifts {
  const spans = [...own].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const [first, ...rest] = spans;

  return first == null
    ? { shift: null, more: [], spans }
    : { shift: shiftWords(first, times), more: rest.map((one) => shiftWords(one, times)), spans };
}

/** Each person's shifts as their row writes them, over the span every shift on the event makes. */
export function datedShifts(
  event: Span,
  assigned: Readonly<Record<string, readonly Span[]>>,
  unassigned: readonly Span[],
  timeZone: string,
): Record<string, Shifts> {
  const times = rosterTimes(event, [...Object.values(assigned).flat(), ...unassigned], timeZone);

  return Object.fromEntries(
    Object.entries(assigned).map(([id, own]) => [id, personShifts(own, times)]),
  );
}
