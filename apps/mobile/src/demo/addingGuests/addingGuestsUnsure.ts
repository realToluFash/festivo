import type { Batch } from './addingGuestsRules.ts';
import type { Source } from './addingGuestsStates.ts';
import type { InReview } from './useReview.ts';

/** What asking about a save can come back with. */
export type Answer = 'unknown' | 'saved' | 'notSaved';

/** A save nobody confirmed before its review was left. Asking about it sends nothing. */
export interface Unsure {
  batch: Batch;
  source: Source;
  sentAt: string;
  checkedAt: string | null;
  stands: 'unsure' | 'checking' | 'notSaved';
  /** The review as it was sent, while the app still holds it. */
  draft: InReview | null;
  answers: readonly Answer[];
}

const changedAt = (all: readonly Unsure[], key: string, next: (one: Unsure) => Unsure): Unsure[] =>
  all.map((one) => (one.batch.key === key ? next(one) : one));

/** Asked again while it is being looked up, it is not looked up twice. */
export function asked(all: readonly Unsure[], key: string): readonly Unsure[] {
  const one = all.find(({ batch }) => batch.key === key);

  return one?.stands === 'unsure'
    ? changedAt(all, key, (was) => ({ ...was, stands: 'checking' }))
    : all;
}

export function without(all: readonly Unsure[], key: string): Unsure[] {
  return all.filter(({ batch }) => batch.key !== key);
}

/** What came back, once: an answer to a save nobody is asking about changes nothing. */
export function answeredAs(
  all: readonly Unsure[],
  key: string,
  answer: Answer,
  at: string,
): readonly Unsure[] {
  if (all.find(({ batch }) => batch.key === key)?.stands !== 'checking') return all;
  if (answer === 'saved') return without(all, key);

  return changedAt(all, key, (was) => ({
    ...was,
    answers: was.answers.slice(1),
    ...(answer === 'notSaved'
      ? { stands: 'notSaved' as const }
      : { stands: 'unsure' as const, checkedAt: at }),
  }));
}
