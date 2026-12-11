import { ApiError, cancelRefusal, type GuestMessageDetails } from '@soirely/api-client';

export type NotCancelled = 'offline' | 'retry' | 'went';

/** The Cancel that did not stop a message (sc-134174): which message, its line, and how many Cancels have failed on it, so a repeat with the same words is said again. */
export type Missed = { id: string; line: NotCancelled; tries: number };

/** What a refused Cancel leaves: stopped after all when Soirely says an earlier one reached it, otherwise the line for why, one more try counted. Once its countdown is `over`, that line is It went (sc-151896). */
export function afterRefusal(
  missed: Missed | null,
  id: string,
  error: unknown,
  over: boolean,
): { stopped: true } | { stopped: false; missed: Missed } {
  const refusal = cancelRefusal(error, over);
  if (refusal === 'cancelled') return { stopped: true };

  return {
    stopped: false,
    missed: { id, line: refusal, tries: (missed?.id === id ? missed.tries : 0) + 1 },
  };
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
