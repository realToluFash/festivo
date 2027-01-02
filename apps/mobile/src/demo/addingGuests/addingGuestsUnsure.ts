import { wallDayNumber } from '@soirely/domain';

import type { Sent } from '../addGuest/guestFormRules.ts';
import type { Batch } from './addingGuestsRules.ts';
import type { Source } from './addingGuestsStates.ts';
import type { InReview } from './useReview.ts';

/** What asking about a save can come back with. */
export type Answer = 'unknown' | 'saved' | 'notSaved';

export interface Asked {
  sentAt: string;
  checkedAt: string | null;
  stands: 'unsure' | 'checking' | 'notSaved' | 'expired';
  answers: readonly Answer[];
}

/** People from contacts or a pasted list, saved together. */
export interface UnsureBatch extends Asked {
  batch: Batch;
  source: Source;
  /** The review as it was sent, while the app still holds it. */
  draft: InReview | null;
}

/** One guest, as Add guest sent them. */
export interface UnsureGuest extends Asked {
  sent: Sent;
  /** Whether the app still holds who it was for. */
  named: boolean;
}

/** A save nobody confirmed before it was left. Asking about it sends nothing. */
export type Unsure = UnsureBatch | UnsureGuest;

export const keyOf = (one: Unsure): string => ('sent' in one ? one.sent.key : one.batch.key);

const changedAt = (all: readonly Unsure[], key: string, next: (one: Unsure) => Unsure): Unsure[] =>
  all.map((one) => (keyOf(one) === key ? next(one) : one));

/** Asked again while it is being looked up, it is not looked up twice. */
export function asked(all: readonly Unsure[], key: string): readonly Unsure[] {
  const one = all.find((each) => keyOf(each) === key);

  return one?.stands === 'unsure'
    ? changedAt(all, key, (was) => ({ ...was, stands: 'checking' }))
    : all;
}

/** The minute a list is read at, in its event's own time zone. */
export interface ReadAt {
  now: string;
  timeZone: string;
}

export type SentDay = 'today' | 'yesterday' | 'before';

/** The event's calendar day a save was sent on, which its words go by. Whether it can still be checked goes by the hours since: where the clocks change the two part. */
export function sentOn({ sentAt }: Pick<Asked, 'sentAt'>, { now, timeZone }: ReadAt): SentDay {
  const days = wallDayNumber(now, timeZone) - wallDayNumber(sentAt, timeZone);
  if (days <= 0) return 'today';

  return days === 1 ? 'yesterday' : 'before';
}

const DAY_MS = 24 * 60 * 60 * 1000;

function dayIsUp({ sentAt }: Asked, now: string): boolean {
  return Date.parse(now) - Date.parse(sentAt) >= DAY_MS;
}

function turned(one: Unsure): Unsure {
  if (one.stands === 'expired') return one;
  if (one.stands === 'notSaved') return 'sent' in one && one.named ? { ...one, named: false } : one;
  const past = { stands: 'expired', checkedAt: null, answers: [] } as const;

  return 'sent' in one ? { ...one, ...past, named: false } : { ...one, ...past, draft: null };
}

/** The saves of a list left open, each turned as its own day is up, whether or not it is being asked about: it can be looked up no more, and no name outlasts the day. */
export function turnedBy(all: readonly Unsure[], now: string): readonly Unsure[] {
  const next = all.map((one) => (dayIsUp(one, now) ? turned(one) : one));

  return next.every((one, at) => one === all[at]) ? all : next;
}

/** A save past its day is told of only on the list it passed on: a later visit to that list has none. */
export function afterLeaving(all: readonly Unsure[]): readonly Unsure[] {
  const next = all.filter((one) => one.stands !== 'expired');

  return next.length === all.length ? all : next;
}

export function without(all: readonly Unsure[], key: string): Unsure[] {
  return all.filter((one) => keyOf(one) !== key);
}

/** Whose notice is left where one was: the next moves up into its place, or it was the last of them. */
export function leftAt(all: readonly Unsure[], gone: string): string | null {
  const next = without(all, gone);
  const left =
    next[
      Math.min(
        all.findIndex((one) => keyOf(one) === gone),
        next.length - 1,
      )
    ];

  return left == null ? null : keyOf(left);
}

/** What came back, once: an answer to a save nobody is asking about changes nothing. */
export function answeredAs(
  all: readonly Unsure[],
  key: string,
  answer: Answer,
  at: string,
): readonly Unsure[] {
  if (all.find((one) => keyOf(one) === key)?.stands !== 'checking') return all;
  if (answer === 'saved') return without(all, key);

  return changedAt(all, key, (was) => ({
    ...was,
    answers: was.answers.slice(1),
    ...(answer === 'notSaved'
      ? { stands: 'notSaved' as const }
      : { stands: 'unsure' as const, checkedAt: at }),
  }));
}
