import { formatDay, formatEventClock, formatTimeOfDay, formatWallClock } from '@soirely/domain';

/** A wall-clock time with no zone of its own, as the samples hold one: "18:00", or "2026-11-10T18:05" for a deadline in Lagos. */
const WALL = /^(\d{4}-\d{2}-\d{2}T)?\d{2}:\d{2}(:\d{2})?$/u;

/** Every time the demo writes, on the 24-hour clock as the product writes it (sc-30243), through the product's own formatters. */
export function writtenTime(at: string | Date, locale: string, timeZone?: string): string {
  if (typeof at === 'string' && WALL.test(at)) return formatWallClock(at, locale);
  if (timeZone != null) return formatEventClock(new Date(at).toISOString(), timeZone, locale);

  return formatTimeOfDay(at, locale);
}

/** To the second, as an audit entry's detail reads it (sc-611): 09:12:44 in Lagos. */
export function writtenSecond(at: string | Date, locale: string, timeZone: string): string {
  return new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
    timeZone,
  }).format(new Date(at));
}

/** A zone named as CLDR names it on that date, as the web's demo names it (sc-138899): GMT in winter and BST in summer for London, GMT+1 for Lagos; UTC for an account with no zone. */
export function zoneName(at: string | Date, zone: string | null): string {
  if (zone == null) return 'UTC';

  const name =
    new Intl.DateTimeFormat('en-GB', { timeZone: zone, timeZoneName: 'short' })
      .formatToParts(new Date(at))
      .find((part) => part.type === 'timeZoneName')?.value ?? 'UTC';

  return name === 'GMT+0' && zone === 'Europe/London' ? 'GMT' : name;
}

/** A day, a 24-hour time and the zone, as the server writes a moment for a page: "Tuesday, Dec 15 at 22:43 GMT+1" in Lagos. */
export function writtenMoment(at: string | Date, zone: string): string {
  return `${formatDay(at, 'en-US', zone)} at ${writtenTime(at, 'en-GB', zone)} ${zoneName(at, zone)}`;
}
