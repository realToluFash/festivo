import {
  ApiError,
  type GuestCondition,
  type GuestMessageDetails,
  type GuestMessageState,
  type GuestMessageSummary,
} from '@soirely/api-client';
import {
  type Counting,
  cityWords,
  countdownDeadline,
  countdownHeld,
  formatEventMoment,
} from '@soirely/domain';
import type { TFunction } from 'i18next';

import type { ToChoice, Written } from './guestMessages.ts';

export const COUNTDOWN_SECONDS = 10;

/** The second the countdown shows: 10 when it starts, never below 1 while it runs. */
export function secondsLeft(sendsAt: string, now: number): number {
  const left = Math.ceil((Date.parse(sendsAt) - now) / 1000);

  return Math.min(COUNTDOWN_SECONDS, Math.max(1, left));
}

/** What its countdown reads (sc-134137): held while a Cancel is on its way, otherwise the seconds left from when it showed. */
export function countdownReads(message: Counting, now: number): number {
  const until = countdownDeadline(message);

  return countdownHeld(message) ?? (until == null ? COUNTDOWN_SECONDS : secondsLeft(until, now));
}

/** The moments a countdown's second changes, so a list row counts down with its message rather than on the list's own clock. */
export function countdownEdges(sendsAts: readonly string[]): number[] {
  return sendsAts.flatMap((sendsAt) =>
    Array.from(
      { length: COUNTDOWN_SECONDS - 1 },
      (_, back) => Date.parse(sendsAt) - (back + 1) * 1000,
    ),
  );
}

/** A message that has not gone and will not go as it stands: Scheduled, or ended without going (sc-3963). */
export function unsent(state: GuestMessageState): boolean {
  return (
    state === 'scheduled' ||
    state === 'cancelled' ||
    state === 'too_late' ||
    state === 'nobody_matched'
  );
}

/** Why a save of a Scheduled message was refused: a colleague's save since (412), or what the message became (409). */
export type SaveRefusal =
  { kind: 'changed'; name: string } | { kind: 'sent' | 'cancelled' | 'too_late' };

export function saveRefusalOf(error: unknown): SaveRefusal | null {
  if (!(error instanceof ApiError)) return null;
  if (error.status === 412) return { kind: 'changed', name: error.problem.changedBy ?? '' };
  if (error.status === 409) return { kind: error.problem.state ?? 'sent' };

  return null;
}

export const REFUSAL_KEY = {
  changed: 'eventMessages.notSavedChanged',
  sent: 'eventMessages.notSavedSent',
  cancelled: 'eventMessages.notSavedCancelled',
  too_late: 'eventMessages.notSavedTooLate',
} as const;

/** The moment a Scheduled row sorts and is dated by: when it goes, else when it ended. */
export function rowMoment(
  message: Pick<GuestMessageSummary, 'state' | 'goesAt' | 'endedAt' | 'sentAt'>,
): string {
  if (message.state === 'scheduled') return message.goesAt ?? message.sentAt;
  if (unsent(message.state)) return message.goesAt ?? message.endedAt ?? message.sentAt;

  return message.sentAt;
}

/** The words of a message stopped in its ten seconds, back as they were in the box with its ticks; To falls back to All guests where the app's three choices cannot say its conditions. */
export function writtenOf(
  message: Pick<
    GuestMessageDetails,
    'audience' | 'conditions' | 'subject' | 'message' | 'channels'
  >,
): Written {
  const only = message.conditions?.length === 1 ? message.conditions[0]?.type : undefined;
  const to: ToChoice =
    message.audience === 'conditions' && (only === 'coming' || only === 'notReplied')
      ? only
      : 'all';

  return {
    to,
    subject: message.subject ?? '',
    message: message.message,
    channels: message.channels,
  };
}

export type AudienceOf =
  | { kind: 'all' }
  | { kind: 'chosen'; ids: readonly string[] }
  | { kind: 'conditions'; conditions: GuestCondition[] };

export function audienceOf(
  message: Pick<GuestMessageDetails, 'audience' | 'conditions' | 'guestIds'>,
): AudienceOf {
  if (message.audience === 'chosen') return { kind: 'chosen', ids: message.guestIds };
  if (message.audience !== 'conditions' || message.conditions == null) return { kind: 'all' };

  return {
    kind: 'conditions',
    conditions: message.conditions.map((shown) =>
      shown.type === 'inGroup' ? { type: 'inGroup', groupId: shown.groupId } : shown,
    ),
  };
}

export const LATER_AHEAD_MS = 5 * 60 * 1000;

/** The time Later opens at: the next whole hour an hour on, or ten minutes on when the event ends before that. */
export function laterFirst(endsAt: string, now: number): string {
  const hour = 3_600_000;
  const next = Math.ceil((now + hour) / hour) * hour;

  return new Date(next < Date.parse(endsAt) ? next : now + 10 * 60_000).toISOString();
}

/** A Later time the API takes: at least five minutes ahead and before the event ends; a typed date and time that make no moment (null) never is. */
export function laterAllowed(instant: number | null, endsAt: string, now: number): boolean {
  return instant != null && instant >= now + LATER_AHEAD_MS && instant < Date.parse(endsAt);
}

/** The date and time a moment reads in the event's zone, as Later's date and time boxes hold them. */
export function wallIn(moment: string, timeZone: string): { date: string; time: string } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(new Date(moment))
      .map((part) => [part.type, part.value]),
  );

  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
  };
}

/** The minutes a zone is ahead of UTC at a moment, from the date and time the moment reads there. */
function offsetMinutes(moment: string, timeZone: string): number {
  const { date, time } = wallIn(moment, timeZone);

  return Math.round((Date.parse(`${date}T${time}:00Z`) - Date.parse(moment)) / 60_000 / 15) * 15;
}

/** The zones the web names plain "GMT" at UTC+0 in English and Spanish; Lisbon, the Canaries and the rest at UTC+0 read "GMT+0" there, and every one does in French and Portuguese (sc-127392). */
const PLAIN_GMT_ZONES = new Set([
  'Africa/Abidjan',
  'Africa/Accra',
  'Africa/Bamako',
  'Africa/Banjul',
  'Africa/Bissau',
  'Africa/Conakry',
  'Africa/Dakar',
  'Africa/Freetown',
  'Africa/Lome',
  'Africa/Monrovia',
  'Africa/Nouakchott',
  'Africa/Ouagadougou',
  'Africa/Sao_Tome',
  'America/Danmarkshavn',
  'Antarctica/Troll',
  'Atlantic/Reykjavik',
  'Atlantic/St_Helena',
  'Europe/Dublin',
  'Europe/Guernsey',
  'Europe/Isle_of_Man',
  'Europe/Jersey',
  'Europe/London',
]);
const PLAIN_GMT_LANGUAGES = new Set(['en', 'es']);

/** "GMT+2", "UTC+2" in French: from the whole date, as the engine's zone part read "GMT" for every zone; at UTC+0 from the zone, as Hermes writes "GMT+0" for every one (sc-127392). */
export function zoneShortName(moment: string, timeZone: string, language: string): string | null {
  const at = new Date(moment);
  const bare = new Intl.DateTimeFormat(language, { timeZone }).format(at);
  const whole = new Intl.DateTimeFormat(language, { timeZone, timeZoneName: 'short' }).format(at);
  if (!whole.startsWith(bare)) return null;
  const name = whole
    .slice(bare.length)
    .replace(/^[\s,]+/u, '')
    .trim();
  if (name === '') return null;
  const gmt = /^(GMT|UTC)(?:([+\-\u2212])(\d{1,2})(?::(\d{2}))?)?$/u.exec(name);
  if (gmt == null) return name;
  const [, prefix = 'GMT', sign, hours = '0', minutes = '0'] = gmt;
  const offset = (sign === '+' ? 1 : -1) * (Number(hours) * 60 + Number(minutes));
  if (offset !== offsetMinutes(moment, timeZone)) return null;
  if (offset !== 0) return name;

  return PLAIN_GMT_LANGUAGES.has(language) && PLAIN_GMT_ZONES.has(timeZone)
    ? prefix
    : `${prefix}+0`;
}

/** "heure d’Amsterdam": the event's city, as `useZoneCity` names it, in the words round it (sc-120018). */
export function cityTime(t: TFunction, city: string, timeZone: string, locale: string): string {
  return t('eventMessages.cityTime', cityWords(city, locale, timeZone));
}

/** "Thu, Nov 5, 09:00 London time": a Later time in the event's zone, as Later and a Scheduled row show it. */
export function laterWhen(
  t: TFunction,
  at: string,
  timeZone: string,
  city: string,
  locale: string,
): string {
  return `${formatEventMoment(at, timeZone, locale)} ${cityTime(t, city, timeZone, locale)}`;
}
