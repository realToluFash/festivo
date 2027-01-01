import { ApiError } from '@soirely/api-client';
import type { GuestRequestRead } from '@soirely/domain';

import { answerWithin } from './answerWithin.ts';

export type RequestTaking = 'taken' | 'notTaken' | 'takeClosed' | 'failed';

/** How long I'll do it waits before the card says the request was not taken (sc-4023). */
export const TAKE_WAIT_MS = 10_000;

/** Sends I'll do it. Anything but a take re-reads the floor, so a refusal can name who took it or closed it and a take the API applies after the wait still moves the card. */
export async function takeRequest(
  send: (signal: AbortSignal) => Promise<GuestRequestRead[]>,
  { keep, read }: { keep: (requests: GuestRequestRead[]) => void; read: () => Promise<unknown> },
): Promise<RequestTaking> {
  try {
    keep(await answerWithin(TAKE_WAIT_MS, send));

    return 'taken';
  } catch (error) {
    void read().catch(() => undefined);

    if (!(error instanceof ApiError) || error.status !== 409) return 'failed';

    return error.code === 'request_already_closed' ? 'takeClosed' : 'notTaken';
  }
}
