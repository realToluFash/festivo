import { formatEventClock } from './datetime.ts';
import { spansADay } from './staffCoverage.ts';

export interface StaffTimes {
  long: boolean;
  timeZone: string;
  locale: string;
}

export function staffTimes(
  event: { startsAt: string; endsAt: string; timeZone: string },
  shifts: readonly { startsAt: string; endsAt: string }[],
  locale: string,
): StaffTimes {
  const first = Math.min(
    Date.parse(event.startsAt),
    ...shifts.map((one) => Date.parse(one.startsAt)),
  );
  const last = Math.max(Date.parse(event.endsAt), ...shifts.map((one) => Date.parse(one.endsAt)));

  return { long: spansADay(first, last, event.timeZone), timeZone: event.timeZone, locale };
}

export function staffDayWords(moment: string | number, times: StaffTimes): string {
  return new Intl.DateTimeFormat(times.locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: times.timeZone,
  }).format(new Date(moment));
}

export function clockWords(moment: string | number, times: StaffTimes): string {
  return formatEventClock(new Date(moment).toISOString(), times.timeZone, times.locale);
}

export function rangeWords(
  start: string | number,
  end: string | number,
  times: StaffTimes,
  t: (key: 'jobs.range' | 'jobs.moment', options: Record<string, string>) => string,
): string {
  if (!times.long)
    return t('jobs.range', { start: clockWords(start, times), end: clockWords(end, times) });
  const moment = (at: string | number) =>
    t('jobs.moment', { day: staffDayWords(at, times), time: clockWords(at, times) });
  const sameDay = wallOf(start, times.timeZone).date === wallOf(end, times.timeZone).date;

  return t('jobs.range', {
    start: moment(start),
    end: sameDay ? clockWords(end, times) : moment(end),
  });
}

export function wallOf(moment: string | number, timeZone: string): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(new Date(moment));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((one) => one.type === type)?.value ?? '';

  return {
    date: `${part('year')}-${part('month')}-${part('day')}`,
    time: `${part('hour')}:${part('minute')}`,
  };
}
