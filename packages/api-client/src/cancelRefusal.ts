import { type Timers, answeredWithin, globalTimers } from '@soirely/domain';

import { ApiError, ApiUnreachableError } from './problem.ts';

/** What a Cancel in the ten seconds that did not answer yes means for the host (sc-134174): a line with the message, or that an earlier Cancel had stopped it after all. */
export type CancelRefusal = 'offline' | 'retry' | 'went' | 'cancelled';

export function cancelRefusal(error: unknown): CancelRefusal {
  if (error instanceof ApiUnreachableError) return 'offline';
  if (!(error instanceof ApiError)) return 'retry';
  if (error.status === 404) return 'cancelled';
  if (error.status !== 409) return 'retry';

  return error.problem.state === 'cancelled' ? 'cancelled' : 'went';
}

/** How long a Cancel waits for Soirely before it counts as not reaching it: inside the ten seconds, so the countdown it holds carries on with Cancel still there to press. */
export const CANCEL_ANSWER_MS = 5_000;

/** A Cancel that Soirely has not answered within its time is one that did not reach it, so a request that never answers ends like an offline one. */
export function cancelAnswered(
  cancel: Promise<void>,
  timers: Timers = globalTimers,
): Promise<void> {
  return answeredWithin(cancel, () => new ApiUnreachableError(), CANCEL_ANSWER_MS, timers);
}
