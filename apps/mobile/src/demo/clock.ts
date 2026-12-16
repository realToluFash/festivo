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

function offsetMinutes(at: Date, zone: string): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: zone,
  }).formatToParts(at);
  const part = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((p) => p.type === type)?.value ?? 0);
  const wall = Date.UTC(part('year'), part('month') - 1, part('day'), part('hour'), part('minute'));

  return Math.round((wall - Math.floor(at.getTime() / 60_000) * 60_000) / 60_000);
}

/** From the offset, not Intl's short name: Hermes names Lagos "GMT" where the web names it "GMT+1". */
export function zoneName(at: string | Date, zone: string | null): string {
  if (zone == null || zone === 'UTC' || zone === 'Etc/UTC') return 'UTC';

  const offset = offsetMinutes(new Date(at), zone);
  if (zone === 'Europe/London') return offset === 0 ? 'GMT' : 'BST';

  const hours = Math.floor(Math.abs(offset) / 60);
  const minutes = Math.abs(offset) % 60;

  return `GMT${offset < 0 ? '-' : '+'}${hours}${minutes === 0 ? '' : `:${String(minutes).padStart(2, '0')}`}`;
}

/** A day, a 24-hour time and the zone, as the server writes a moment for a page: "Tuesday, Dec 15 at 22:43 GMT+1" in Lagos. */
export function writtenMoment(at: string | Date, zone: string): string {
  return `${formatDay(at, 'en-US', zone)} at ${writtenTime(at, 'en-GB', zone)} ${zoneName(at, zone)}`;
}
