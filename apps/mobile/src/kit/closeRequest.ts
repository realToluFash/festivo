import { ApiError } from '@soirely/api-client';
import type { GuestRequestRead } from '@soirely/domain';

import { answerWithin } from './answerWithin.ts';

export type RequestClosing =
  'closed' | 'notClosed' | 'stage' | 'flag' | 'refused' | 'blank' | 'offline' | 'failed';

/** How long Done or Decline request waits before the card says the request was not closed. */
export const CLOSE_WAIT_MS = 10_000;

const PLATE_REFUSALS: Readonly<Record<string, RequestClosing>> = {
  plate_stage_invalid: 'stage',
  dish_not_for_guest: 'flag',
};

/** Sends Done or Decline request. Anything but a close re-reads the floor, so a refusal can name who closed it and a close the API applies after the wait still moves the card. */
export async function closeRequest(
  send: (signal: AbortSignal) => Promise<GuestRequestRead[]>,
  { keep, read }: { keep: (requests: GuestRequestRead[]) => void; read: () => Promise<unknown> },
): Promise<RequestClosing> {
  try {
    keep(await answerWithin(CLOSE_WAIT_MS, send));

    return 'closed';
  } catch (error) {
    void read().catch(() => undefined);
    if (!(error instanceof ApiError) || (error.status !== 409 && error.status !== 403))
      return 'failed';
    if (error.status === 403) return 'refused';

    return PLATE_REFUSALS[error.code] ?? 'notClosed';
  }
}
