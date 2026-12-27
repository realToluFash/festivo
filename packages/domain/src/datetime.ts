import { numberFormat } from './locales.ts';

/** The day and the time are separate because the word between them belongs to the catalogue. */
export function formatDay(moment: string | Date, locale: string, timeZone?: string): string {
  const date = asDate(moment);

  if (date == null) return '';

  return formatsFor(locale, timeZone).day.format(date);
}

export function formatLongDate(moment: string | Date, locale: string, timeZone?: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone }).format(new Date(moment));
}

export function shortTimeZoneName(moment: string | Date, timeZone: string | null): string {
  if (timeZone == null) return 'UTC';

  const name =
    new Intl.DateTimeFormat('en-GB', { timeZone, timeZoneName: 'short' })
      .formatToParts(new Date(moment))
      .find((part) => part.type === 'timeZoneName')?.value ?? 'UTC';

  // Some ICU versions write London’s winter zone as GMT+0 (sc-169213).
  return timeZone === 'Europe/London' && name === 'GMT+0' ? 'GMT' : name;
}

export function formatTimeOfDay(moment: string | Date, locale: string, timeZone?: string): string {
  const date = asDate(moment);

  if (date == null) return '';

  return clockText(formatsFor(locale, timeZone).time, date);
}

const formats = new Map<string, { day: Intl.DateTimeFormat; time: Intl.DateTimeFormat }>();

/** Made once a locale and zone, since a list asks for every row on every render. */
function formatsFor(
  locale: string,
  timeZone?: string,
): { day: Intl.DateTimeFormat; time: Intl.DateTimeFormat } {
  const key = `${locale} ${timeZone ?? ''}`;
  const made = formats.get(key) ?? {
    day: new Intl.DateTimeFormat(locale, {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
      timeZone,
    }),
    time: new Intl.DateTimeFormat(locale, {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone,
    }),
  };
  formats.set(key, made);

  return made;
}

/** The zone as the device's time-zone data names it, or null when that data lacks it. */
export function zoneDeviceCanFormat(zone: string): string | null {
  try {
    return new Intl.DateTimeFormat('en', { timeZone: zone }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
}

/** The zone a member reads the bell and Changed since you looked in: their account's (sc-868), else the device's, which also stands in for an account zone the device's time-zone data lacks (sc-82298). */
export function readerZoneOf(accountZone: string | null | undefined): string {
  const device = Intl.DateTimeFormat().resolvedOptions().timeZone;

  if (accountZone == null || zoneDeviceCanFormat(accountZone) == null) return device;

  return accountZone;
}

/** In the reader's own zone, where their calendar turns over. */
export function fallsOnLaterDay(moment: string | Date, now: Date = new Date()): boolean {
  const date = asDate(moment);

  if (date == null) return false;

  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);

  return date.getTime() >= tomorrow.getTime();
}

/** The mirror of `fallsOnLaterDay`: before today began in the reader's own zone. */
export function fallsOnEarlierDay(moment: string | Date, now: Date = new Date()): boolean {
  const date = asDate(moment);

  if (date == null) return false;

  return date.getTime() < new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
}

/** The next local midnight after `now`, when an earlier-day wording turns over by itself. */
export function nextMidnight(now: Date = new Date()): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
}

export function secondsUntil(moment: string | Date, now: Date = new Date()): number {
  const date = asDate(moment);

  if (date == null) return 0;

  return Math.max(0, Math.round((date.getTime() - now.getTime()) / 1000));
}

/** Rounded up to the minute: a lock read as 14:35 that lifts at 14:35:40 refuses whoever believes it. */
export function lockLiftsAt(retryAfterSeconds: number, now: Date = new Date()): Date | null {
  if (!Number.isFinite(retryAfterSeconds) || retryAfterSeconds <= 0) return null;

  const minute = 60_000;

  return new Date(Math.ceil((now.getTime() + retryAfterSeconds * 1000) / minute) * minute);
}

/** Hermes drops the hour's zero for some locales whatever '2-digit' asks («1:33» in es), so it is put back here. */
export function clockText(format: Intl.DateTimeFormat, moment: Date): string {
  return format
    .formatToParts(moment)
    .map(({ type, value }) => (type === 'hour' ? value.padStart(2, '0') : value))
    .join('');
}

function asDate(moment: string | Date): Date | null {
  const date = typeof moment === 'string' ? new Date(moment) : moment;

  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatCountdown(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(whole / 60);

  return `${minutes}:${String(whole % 60).padStart(2, '0')}`;
}

const EVENT_DAY_WITHOUT_YEAR: Intl.DateTimeFormatOptions = {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
};

const EVENT_DAY: Intl.DateTimeFormatOptions = { ...EVENT_DAY_WITHOUT_YEAR, year: 'numeric' };

const EVENT_CLOCK: Intl.DateTimeFormatOptions = {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
};

/** A wall-clock day, `2027-03-28`, as the event's page writes it; with its year `withYear`. */
export function formatWallDay(date: string, locale: string, withYear = false): string {
  const day = asDate(`${date}T00:00Z`);

  if (day == null) return '';

  return eventFormat(locale, {
    ...(withYear ? EVENT_DAY : EVENT_DAY_WITHOUT_YEAR),
    timeZone: 'UTC',
  }).format(day);
}

const eventFormats = new Map<string, Intl.DateTimeFormat>();

/** Made once a locale, zone and set of options, since a calendar asks for every bar and row on every render. */
export function eventFormat(
  locale: string,
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  const key = `${locale} ${JSON.stringify(options)}`;
  const made = eventFormats.get(key) ?? new Intl.DateTimeFormat(locale, options);
  eventFormats.set(key, made);

  return made;
}

/** A wall-clock time, `02:30` or `2027-03-28T03:30`, as the event's page writes it. */
export function formatWallClock(time: string, locale: string): string {
  const moment = asDate(`${time.includes('T') ? time : `1970-01-01T${time}`}Z`);

  if (moment == null) return '';

  return clockText(new Intl.DateTimeFormat(locale, { ...EVENT_CLOCK, timeZone: 'UTC' }), moment);
}

/** In the event's own zone, never the reader's: 16:00 in Lagos is 16:00 to everyone who reads it. */
export function formatEventDate(
  moment: string,
  timeZone: string,
  locale: string,
  withYear = true,
): string {
  const date = asDate(moment);

  if (date == null) return '';

  return new Intl.DateTimeFormat(locale, {
    ...(withYear ? EVENT_DAY : EVENT_DAY_WITHOUT_YEAR),
    timeZone,
  }).format(date);
}

/** "Sat 29 Apr, 17:00", or with its year `withYear`. */
export function formatEventMoment(
  moment: string,
  timeZone: string,
  locale: string,
  withYear = false,
): string {
  const date = asDate(moment);

  if (date == null) return '';

  return clockText(
    new Intl.DateTimeFormat(locale, {
      ...EVENT_DAY_WITHOUT_YEAR,
      ...(withYear ? { year: 'numeric' } : {}),
      ...EVENT_CLOCK,
      timeZone,
    }),
    date,
  );
}

/** A moment with its weekday, date, year and clock, as the board draws an event's start and end. */
export function formatEventDayAndClock(
  moment: string | Date,
  timeZone: string,
  locale: string,
): string {
  const date = asDate(moment);

  if (date == null) return '';

  return clockText(
    new Intl.DateTimeFormat(locale, { ...EVENT_DAY, ...EVENT_CLOCK, timeZone }),
    date,
  );
}

/** Whole hours and the minutes left, each in the reader's words; a client joins the two through its catalogue. */
export function durationWords(
  minutes: number,
  locale: string,
): { hours: string | null; minutes: string | null } {
  const unit = (amount: number, name: 'hour' | 'minute'): string =>
    numberFormat(locale, { style: 'unit', unit: name, unitDisplay: 'long' }).format(amount);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;

  return {
    hours: hours > 0 || rest === 0 ? unit(hours, 'hour') : null,
    minutes: rest > 0 ? unit(rest, 'minute') : null,
  };
}

/** Not `formatRange`, which Hermes does not have: the app's event page crashed on it. */
export function formatEventRange(
  startsAt: string,
  endsAt: string,
  timeZone: string,
  locale: string,
): string {
  const start = asDate(startsAt);
  const end = asDate(endsAt);

  if (start == null || end == null) return '';

  const day = new Intl.DateTimeFormat(locale, { ...EVENT_DAY, timeZone });
  const clock = new Intl.DateTimeFormat(locale, { ...EVENT_CLOCK, timeZone });
  const sameDay = day.format(start) === day.format(end);

  return `${formatEventDayAndClock(start, timeZone, locale)} – ${
    sameDay ? clockText(clock, end) : formatEventDayAndClock(end, timeZone, locale)
  }`;
}

/** An Events Home card's date, "Saturday, Nov 14", in the event's zone (sc-3594); "Saturday, Nov 14, 2027" `withYear`. */
export function formatEventWeekday(
  moment: string,
  timeZone: string,
  locale: string,
  withYear = false,
): string {
  const date = asDate(moment);

  if (date == null) return '';

  return new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    ...(withYear ? { year: 'numeric' } : {}),
    timeZone,
  }).format(date);
}

/** "Sep 30", or "Sep 30, 2025" `withYear`. */
export function formatEventShortDay(
  moment: string,
  timeZone: string,
  locale: string,
  withYear = false,
): string {
  const date = asDate(moment);

  if (date == null) return '';

  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    ...(withYear ? { year: 'numeric' } : {}),
    timeZone,
  }).format(date);
}

export function formatEventClock(moment: string, timeZone: string, locale: string): string {
  const date = asDate(moment);

  if (date == null) return '';

  return clockText(eventFormat(locale, { ...EVENT_CLOCK, timeZone }), date);
}
