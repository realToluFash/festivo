import { ApiError } from '@soirely/api-client';
import {
  type LimitRefusal,
  type ReadOnlyRefusal,
  type Translate,
  addDays,
  copyStartRefusal,
  limitRefusalOf,
  readOnlyRefusalOf,
  localDateTime,
  roleHolds,
} from '@soirely/domain';

/** The route param through which a copy's page knows the event it was duplicated from (sc-22145). */
export const COPIED_FROM = 'from';

/** The route param that opens an event's page with Duplicate over it, as an Events card's Duplicate does. */
export const DUPLICATING = 'duplicate';

/** The line is read before the copy opens. */
export const OPENING_AFTER = 700;

export interface Starts {
  date: string;
  time: string;
}

export interface DuplicateRun {
  starts: Starts;
  status: 'editing' | 'creating' | 'failed' | 'created';
  error: string | null;
  /** The half that takes focus with the error. */
  focus: 'date' | 'time' | null;
}

/** The copy starts on the original's weekday and time, a year on. */
export function startsAfter(begins: Starts): Starts {
  return { date: addDays(begins.date, 52 * 7), time: begins.time };
}

export function duplicateRunOf(starts: Starts): DuplicateRun {
  return { starts, status: 'editing', error: null, focus: null };
}

/** A chosen start clears its error once both halves are chosen; nothing changes while it sends. */
export function pickedRun(run: DuplicateRun, starts: Starts): DuplicateRun {
  if (run.status === 'creating' || run.status === 'created') return run;
  const whole = starts.date !== '' && starts.time !== '';

  return {
    starts,
    status: 'editing',
    error: whole ? null : run.error,
    focus: whole ? null : run.focus,
  };
}

/** Where the answer leaves the screen: `duplicateStartsBlank` and `duplicateStartsRefused`, `duplicateNotCreated`, or `duplicateCreated`. */
export function answeredRun(run: DuplicateRun, answer: DuplicateAnswer): DuplicateRun {
  switch (answer.kind) {
    case 'refused':
      return { ...run, status: 'editing', error: answer.message, focus: answer.focus };
    case 'failed':
      return { ...run, status: 'failed', error: null, focus: null };
    case 'created':
      return { ...run, status: 'created', error: null, focus: null };
    case 'limited':
    case 'readOnly':
      return { ...run, status: 'editing', error: null, focus: null };
  }
}

export interface DuplicatesEvents {
  duplicateEvent(eventId: string, startsAt: string): Promise<{ id: string }>;
  duplicateEventWithGuests(
    eventId: string,
    startsAt: string,
  ): Promise<{ event: { id: string }; guestsCopied: number }>;
}

export type DuplicateAnswer =
  | { kind: 'refused'; message: string; focus: 'date' | 'time' }
  | { kind: 'created'; href: `/events/${string}`; copied: number | null }
  | { kind: 'limited'; refusal: LimitRefusal }
  | { kind: 'readOnly'; refusal: ReadOnlyRefusal }
  | { kind: 'failed' };

/** The box shows only with a guest left on the list, and for somebody holding Create events and guests.manage (sc-101394). */
export function guestsToCopy(
  guests: number,
  event: { permissions: readonly string[] },
): number | null {
  return guests > 0 && roleHolds(event, 'events.create') && roleHolds(event, 'guests.manage')
    ? guests
    : null;
}

const COPIED_KEYS = [
  'copiedName',
  'copiedType',
  'copiedVenue',
  'copiedCover',
  'copiedTimeZone',
  'copiedCurrency',
  'copiedLength',
] as const;

/** Ticked, Guests and Replies give way to the guest list's own two lines, as the web's lists do. */
export function copyLists(
  ticked: boolean,
  guests: number,
  t: Translate,
): { copied: string[]; notCopied: string[] } {
  const copied = COPIED_KEYS.map((key) => t(`eventDuplicate.${key}`));
  const hosts = t('eventDuplicate.notCopiedHosts');
  const happened = t('eventDuplicate.notCopiedHappened');

  return ticked
    ? {
        copied: [...copied, t('eventDuplicate.copiedGuests', { count: guests })],
        notCopied: [hosts, happened, t('eventDuplicate.notCopiedGuestList')],
      }
    : {
        copied,
        notCopied: [
          hosts,
          t('eventDuplicate.notCopiedGuests'),
          t('eventDuplicate.notCopiedReplies'),
          happened,
        ],
      };
}

/** The success line: the app's, then the count the API says it copied rather than the box's. */
export function createdLine(copied: number | null, t: Translate): string {
  const created = t('eventDuplicate.created');

  return copied == null
    ? created
    : `${created} ${t('eventDuplicate.guestsCopied', { count: copied })}`;
}

/** A start not fully chosen is refused without asking the API; a refused start shows where the missing one does. */
export async function duplicateEvent(
  client: DuplicatesEvents,
  originalId: string,
  date: string,
  time: string,
  t: Translate,
  copyGuests = false,
  locale = 'en',
  organisation = '',
): Promise<DuplicateAnswer> {
  const refusal = copyStartRefusal(date, time, t);

  if (refusal != null) return { kind: 'refused', ...refusal };

  try {
    const startsAt = localDateTime(date, time) ?? '';

    if (copyGuests) {
      const { event, guestsCopied } = await client.duplicateEventWithGuests(originalId, startsAt);

      return { kind: 'created', href: copyHref(event.id, originalId), copied: guestsCopied };
    }

    const copy = await client.duplicateEvent(originalId, startsAt);

    return { kind: 'created', href: copyHref(copy.id, originalId), copied: null };
  } catch (error) {
    const readOnly = readOnlyRefusalOf(error, 'createEvent', t, organisation);

    if (readOnly != null) return { kind: 'readOnly', refusal: readOnly };

    const limit = copyGuests ? limitRefusalOf(error, 'copy', t, locale) : null;

    if (limit != null) return { kind: 'limited', refusal: limit };

    const refused =
      error instanceof ApiError && error.status === 422 ? error.fieldErrors().startsAt : undefined;

    return refused == null
      ? { kind: 'failed' }
      : { kind: 'refused', message: refused, focus: 'date' };
  }
}

export function copyHref(copyId: string, originalId: string): `/events/${string}` {
  return `/events/${encodeURIComponent(copyId)}?${COPIED_FROM}=${encodeURIComponent(originalId)}`;
}

/** Only the copy's own page, reached from Duplicate, goes back to the original; any other event's page goes to the list. */
export function backToOriginal(
  linked: string | null,
  open: string | null,
  copiedFrom: string | undefined,
): string | null {
  return copiedFrom == null || copiedFrom === '' || linked == null || open !== linked
    ? null
    : copiedFrom;
}
