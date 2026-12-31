import type { CheckIn } from '@soirely/api-client';
import { NO_ANSWER_MS } from '@soirely/domain';

import { api } from '../api.ts';
import { answerWithin } from './answerWithin.ts';
import type { followDoor } from './doorRead.ts';
import { type WaitingArrival, sendWaiting } from './doorScan.ts';
import { loadRefused, settleErased, settleWaiting } from './doorStore.ts';

type AfterFailedWrite = ReturnType<typeof followDoor>['afterFailedWrite'];

export interface SyncedDoor {
  sent: WaitingArrival[];
  left: WaitingArrival[];
  /** Whether any was refused because its guest was erased. */
  erased: boolean;
  checkIn: CheckIn | null;
}

const turns = new Map<string, Promise<unknown>>();

/** One pass at a time for an account's event: both door screens can be open, and two passes would send and count the same arrival twice. */
export function syncDoor({
  accountId,
  eventId,
  waiting,
  accepts,
  afterFailedWrite,
  onAnswered = () => {},
  onErased = () => {},
}: {
  accountId: string;
  eventId: string;
  /** Read once this pass has its turn, never before. */
  waiting: () => Promise<readonly WaitingArrival[]>;
  accepts: () => boolean;
  afterFailedWrite: AfterFailedWrite;
  onAnswered?: (arrival: WaitingArrival) => void;
  onErased?: (arrival: WaitingArrival) => void;
}): Promise<SyncedDoor> {
  const send = async (one: WaitingArrival) => {
    if (!accepts()) throw new Error('The door list is no longer open.');
    try {
      return await answerWithin(NO_ANSWER_MS, (signal) =>
        api.arrive(eventId, one.guestId, one.at, signal),
      );
    } catch (error) {
      if ((await afterFailedWrite(error)) !== 'open')
        throw new Error('The door list could not be confirmed open.');
      throw error;
    }
  };
  const pass = async (): Promise<SyncedDoor> => {
    const sending = await waiting();
    let erased = false;
    const { left, checkIn } = await sendWaiting(sending, send, async (one, guestErased) => {
      if (!guestErased) {
        onAnswered(one);
        await settleWaiting(accountId, eventId, one);
        return;
      }
      erased = true;
      // Before onErased, which may store the queue without this arrival: only one still stored is counted.
      await settleErased(accountId, eventId, one);
      onErased(one);
    });
    if (erased) await loadRefused(accountId, eventId);

    return { sent: sending.slice(0, sending.length - left.length), left, erased, checkIn };
  };
  const key = `${accountId}.${eventId}`;
  const mine = (turns.get(key) ?? Promise.resolve()).then(pass);
  const settled = mine.catch(() => {});
  turns.set(key, settled);
  void settled.then(() => {
    if (turns.get(key) === settled) turns.delete(key);
  });

  return mine;
}
