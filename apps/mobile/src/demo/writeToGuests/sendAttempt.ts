import { type Say, story } from './writeWords.ts';
import type { Written } from './writeFlow.ts';

/** What a late answer comes to: a window still open, a message on its way, one that went, or an outcome that could not be read. */
export type SendFinds = 'open' | 'sending' | 'sent' | 'unread';

export interface SlowAnswer {
  finds: SendFinds;
  seconds: number;
}

/** A Send from its press until its window to cancel is confirmed, or known to have closed (sc-224837). */
export interface SendAttempt extends SlowAnswer {
  state: 'waiting' | 'unsure' | 'looking';
  goesAt: null;
  sentAt: string;
  /** What was sent, where the box still has a channel that was left out. */
  sends: Written;
  tries: number;
  /** Soirely said that the time to cancel had passed, so it has the message. */
  closed?: true;
}

/** QA2 saw 7 to 11 seconds. */
export const OPEN_SECONDS = 9;
/** Long enough for the original window to close first. */
export const CLOSED_SECONDS = 14;
export const LEFT_AFTER_CHECK = 3;
export const SENDING_SECONDS = 8;
export const SENDING_REACHED = 12;
const AGAIN_SECONDS = 2;

export const slow = (finds: SendFinds): SlowAnswer => ({
  finds,
  seconds: finds === 'open' ? OPEN_SECONDS : CLOSED_SECONDS,
});

export const isOwed = ({ state }: Pick<SendAttempt, 'state'>): boolean => state !== 'unsure';

export const isSendOwed = (
  attempt: Pick<SendAttempt, 'state'> & { goesAt: string | null },
): boolean => attempt.goesAt == null && isOwed(attempt);

export function sendLine(t: Say, { state, tries, closed }: SendAttempt): string {
  if (state === 'waiting') return story(t, 'sendWaiting');
  if (state === 'looking') return t('eventMessages.checkingStatus');
  if (closed) return story(t, 'sendClosedUnread');

  return t(tries > 0 ? 'eventMessages.sendStillUnconfirmed' : 'eventMessages.sendUnconfirmed');
}

/** Too late to cancel, and what became of it was not read: the next check finds that it went. */
export function closedUnread(attempt: SendAttempt): SendAttempt {
  return {
    ...attempt,
    state: 'unsure',
    closed: true,
    finds: 'sent',
    seconds: AGAIN_SECONDS,
    tries: attempt.state === 'looking' ? attempt.tries + 1 : attempt.tries,
  };
}
