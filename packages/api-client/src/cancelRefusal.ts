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

export function cancelAnswered<T>(
  cancel: Promise<T>,
  over: () => boolean,
  {
    late,
    lateAfterShortWait = false,
    timers = globalTimers,
  }: { late?: (answer: T) => void; lateAfterShortWait?: boolean; timers?: Timers } = {},
): Promise<T> {
  const unanswered = new ApiUnreachableError();

  return answeredWithin(cancel, () => unanswered, CANCEL_ANSWER_MS, timers).catch(
    (error: unknown) => {
      if (error !== unanswered) throw error;

      const reportLate = (timeout: unknown): never => {
        if (timeout === unanswered && late != null) void cancel.then(late, () => undefined);
        throw timeout;
      };
      if (over()) {
        // Read NO_ANSWER_MS here because @soirely/domain also imports this package.
        return answeredWithin(
          cancel,
          () => unanswered,
          NO_ANSWER_MS - CANCEL_ANSWER_MS,
          timers,
        ).catch(reportLate);
      }
      if (lateAfterShortWait) return reportLate(error);
      throw error;
    },
  );
}
