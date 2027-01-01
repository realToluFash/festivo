import { formatEventClock, formatEventDate } from './datetime.ts';

/** The line under the event's name on the guest's cover: its start day, start time and venue, in the event's zone. */
export function guestCoverLine(
  event: { startsAt: string; timeZone: string; venue: { name?: string | null } | null },
  locale: string,
): string {
  return [
    formatEventDate(event.startsAt, event.timeZone, locale, false),
    formatEventClock(event.startsAt, event.timeZone, locale),
    event.venue?.name,
  ]
    .filter((part) => part != null && part !== '')
    .join(' · ');
}
