import { formatEventClock, formatTimeOfDay, formatWallClock } from '@soirely/domain';

/** A wall-clock time with no zone of its own, as the samples hold one: "18:00", or "2026-11-10T18:05" for a deadline in London. */
const WALL = /^(\d{4}-\d{2}-\d{2}T)?\d{2}:\d{2}(:\d{2})?$/u;

/** Every time the demo writes, on the 24-hour clock as the product writes it (sc-30243), through the product's own formatters. */
export function writtenTime(at: string | Date, locale: string, timeZone?: string): string {
  if (typeof at === 'string' && WALL.test(at)) return formatWallClock(at, locale);
  if (timeZone != null) return formatEventClock(new Date(at).toISOString(), timeZone, locale);

  return formatTimeOfDay(at, locale);
}

/** A zone named as CLDR names it on that date (sc-138899): GMT in winter and BST in summer for London, CEST for Paris; UTC for an account with no zone. Some browsers' ICU writes London's winter as "GMT+0" (sc-169213); Lisbon and the Canaries stay "GMT+0", as the product writes them (sc-127392). */
export function zoneName(at: string | Date, zone: string | null): string {
  if (zone == null) return 'UTC';

  const name =
    new Intl.DateTimeFormat('en-GB', { timeZone: zone, timeZoneName: 'short' })
      .formatToParts(new Date(at))
      .find((part) => part.type === 'timeZoneName')?.value ?? 'UTC';

  return name === 'GMT+0' && zone === 'Europe/London' ? 'GMT' : name;
}
