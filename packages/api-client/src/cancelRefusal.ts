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
