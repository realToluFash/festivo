import { NO_ANSWER_MS, type Timers, answeredWithin, globalTimers } from '@soirely/domain';

import { ApiError, ApiUnreachableError } from './problem.ts';

/** What a Cancel in the ten seconds that did not answer yes means for the host (sc-134174): a line with the message, or that an earlier Cancel had stopped it after all. */
export type CancelRefusal = 'offline' | 'retry' | 'went' | 'cancelled';

/** `over`: its countdown has run out, so there is no Cancel left to press again and it went, whatever kept this one from Soirely (sc-151896). */
export function cancelRefusal(error: unknown, over: boolean): CancelRefusal {
  const answer = error instanceof ApiError ? error : null;
  if (answer?.status === 404) return 'cancelled';
  if (answer?.status === 409 && answer.problem.state === 'cancelled') return 'cancelled';
  if (over || answer?.status === 409) return 'went';

  return error instanceof ApiUnreachableError ? 'offline' : 'retry';
}

/** How long a Cancel waits for Soirely before it counts as not reaching it: inside the ten seconds, so the countdown it holds carries on with Cancel still there to press. */
export const CANCEL_ANSWER_MS = 5_000;

/** A Cancel that Soirely has not answered within its time is one that did not reach it, so a request that never answers ends like an offline one. `over` says whether its countdown has run out by then; if it has, no Cancel is left to press again and Soirely may still stop the message, so the Cancel waits on for its answer as long as any request's (qa2's #166521 on sc-134137). Once that wait ends too, a yes Soirely gives later still stopped the message, so it goes to `late` (sc-182335). `NO_ANSWER_MS` is read here, not when this module loads: `@soirely/domain` imports this package, and a constant taken from it at load was undefined on the web, so the longer wait ended at once (lead's review of #6741). */
export function cancelAnswered<T>(
  cancel: Promise<T>,
  over: () => boolean,
  { late, timers = globalTimers }: { late?: (answer: T) => void; timers?: Timers } = {},
): Promise<T> {
  const unanswered = new ApiUnreachableError();

  return answeredWithin(cancel, () => unanswered, CANCEL_ANSWER_MS, timers).catch(
    (error: unknown) => {
      if (error !== unanswered || !over()) throw error;
      const stillUnanswered = new ApiUnreachableError();

      return answeredWithin(
        cancel,
        () => stillUnanswered,
        NO_ANSWER_MS - CANCEL_ANSWER_MS,
        timers,
      ).catch((longer: unknown) => {
        if (longer === stillUnanswered && late != null) cancel.then(late, () => undefined);
        throw longer;
      });
    },
  );
}
