import { formatTimeOfDay, lockLiftsAt } from '@soirely/domain';

/** The sample's 429 on Ask an owner (sc-171229): the hour's tenth ask frees up 19 minutes after the press. */
export const SAMPLE_RETRY_AFTER = '1140';

/** Retry-After as a whole number of seconds above 0, or null for anything else (sc-171229 AC). */
export function retryAfterSeconds(header: string | null): number | null {
  const value = header?.trim() ?? '';
  if (!/^\d+$/u.test(value)) return null;
  const seconds = Number(value);

  return seconds > 0 ? seconds : null;
}

/** The minute a 429 names, rounded up as the API's own message rounds it; null when the header cannot say. */
export function askLiftsAt(header: string | null, answeredAt: number): number | null {
  const seconds = retryAfterSeconds(header);

  return seconds == null ? null : (lockLiftsAt(seconds, new Date(answeredAt))?.getTime() ?? null);
}

/** The demo's server stays past the limit from `opened` until a second before the minute its first refusal names, so a later press in that hour names the same minute. */
export function limitEndsAt(opened: number): number {
  return (askLiftsAt(SAMPLE_RETRY_AFTER, opened) ?? opened) - 1000;
}

/** The demo's server while past the limit: the Retry-After it answers at `now`, or null once the hour has freed up and the ask goes. */
export function stillLimited(until: number, now: number): string | null {
  const seconds = Math.ceil((until - now) / 1000);

  return seconds > 0 ? String(seconds) : null;
}

/** What a press hears back (sc-171229 AC): offline, no answer and no minute; past the limit, the minute its 429 names; otherwise sent. */
export function askAnswer(
  online: boolean,
  until: number | null,
  now: number,
): { sent: boolean; liftsAt: number | null } {
  if (!online) return { sent: false, liftsAt: null };
  const retryAfter = until == null ? null : stillLimited(until, now);

  return retryAfter == null
    ? { sent: true, liftsAt: null }
    : { sent: false, liftsAt: askLiftsAt(retryAfter, now) };
}

/** The minute on the reader's own clock, in 24 hours. */
export function liftsAtWords(at: number, locale = 'en-GB', timeZone?: string): string {
  return formatTimeOfDay(new Date(at), locale, timeZone);
}
