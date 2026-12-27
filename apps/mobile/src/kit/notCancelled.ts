import { ApiError, cancelRefusal, type GuestMessageDetails } from '@soirely/api-client';
import { countdownRunOut, holdCountdown, type Counting } from '@soirely/domain';

export type NotCancelled = 'offline' | 'retry' | 'went';

/** The Cancel that did not stop a message (sc-134174): which message, its line, and how many Cancels have failed on it, so a repeat with the same words is said again. */
export type Missed = { id: string; line: NotCancelled; tries: number };

/** What a refused Cancel leaves, the second it held let go: stopped after all when Soirely says an earlier one reached it, otherwise the line for why, one more try counted. Once its ten seconds have run out, that line is It went (sc-151896). */
export function afterRefusal(
  missed: Missed | null,
  counting: Counting,
  error: unknown,
  confirmed: ReadonlySet<string>,
): { stopped: true } | { stopped: false; missed: Missed } | null {
  const { id } = counting;
  if (confirmed.has(id)) return null;

  holdCountdown(counting, null);
  const refusal = cancelRefusal(error, countdownRunOut(counting));
  if (refusal === 'cancelled') return { stopped: true };

  return {
    stopped: false,
    missed: { id, line: refusal, tries: (missed?.id === id ? missed.tries : 0) + 1 },
  };
}

export function followUpCancelUnconfirmed(counting: Counting, error: unknown): boolean {
  if (error instanceof ApiError && (error.status === 404 || error.status === 409)) return false;

  return countdownRunOut(counting);
}

export function followUpCancelOutcome(
  read: GuestMessageDetails | null,
  error?: unknown,
): 'cancelled' | GuestMessageDetails | null {
  if (readAsStopped(read ?? error)) return 'cancelled';

  return read?.state === 'sent' ? read : null;
}

/** Its ten seconds are over with a Cancel that failed: it went. */
export function overAfter(missed: Missed | null, id: string): Missed | null {
  return missed?.id === id ? { ...missed, line: 'went' } : missed;
}

/** Soirely reads it as stopped after all: a Send now Scheduled again, or a message gone because a Cancel whose answer was lost stopped it. */
export function readAsStopped(read: GuestMessageDetails | unknown): boolean {
  if (read instanceof ApiError) return read.status === 404;
  const state = (read as Partial<GuestMessageDetails> | null)?.state;

  return state === 'scheduled' || state === 'cancelled';
}

/** Whether this is the first word that a Cancel stopped the message: its answer, a yes after the wait ended and a read of It went can each say so, and the words go back in the box once (sc-182335). A Send now goes back to Scheduled each time. */
export function firstStopped(
  back: Set<string>,
  message: Pick<GuestMessageDetails, 'goes'> | null,
  id: string,
): boolean {
  if (message?.goes === 'later') return true;
  if (back.has(id)) return false;
  back.add(id);

  return true;
}
