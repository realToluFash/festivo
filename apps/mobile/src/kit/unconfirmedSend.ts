import {
  type ApiClient,
  ApiError,
  ApiUnreachableError,
  type GuestMessageCheck,
  type GuestMessageChannel,
  type GuestMessageDetails,
} from '@soirely/api-client';
import { formatEventClock, NotReached } from '@soirely/domain';
import type { TFunction } from 'i18next';

import { type SendKey, type Unsure, type Written, reachWords } from './guestMessages.ts';
import { caughtWholeLines } from './messagesStop.ts';

/** The device was offline at the press, so the send never left it: a known failure, unlike every other lost answer (sc-203546). */
export class NeverLeft extends NotReached {}

/** Whether Soirely may still have this send, or get it yet: no answer, or one that is no answer to the send itself. */
export function mayBeAccepted(error: unknown): boolean {
  if (error instanceof NeverLeft) return false;
  // With no cause it is the token refresh that failed, before the send.
  if (error instanceof ApiUnreachableError) return error.cause != null;
  if (error instanceof ApiError) return error.status >= 500 || error.status === 408;

  return true;
}

/** A send Soirely has not been heard to answer, as this device keeps it until its outcome is known. */
export interface KeptAttempt {
  request: SendKey;
  /** The press, on Soirely's clock: how Soirely tells a request still on its way from one that never came. */
  pressedAt: string;
  written: Written;
  check: GuestMessageCheck;
  channels: readonly GuestMessageChannel[];
  tries: number;
}

/** What an attempt came to, with the page that learned it: `by` keeps it from hearing itself. */
export type SettledAttempt = { by: unknown; request: SendKey } & (
  | {
      state: 'accepted';
      id: string;
      written: Written;
      sentAt: string;
      /** When its countdown ends; null once it is over. */
      sendsAt: string | null;
      message: GuestMessageDetails | undefined;
    }
  | { state: 'refused'; notSent: string }
);

/** What Check status found, in the words on the record it opens; null on a countdown, which says its own. */
export function foundLine(
  message: GuestMessageDetails,
  t: TFunction,
  {
    timeZone,
    clockLocale,
    locale,
    organisation,
  }: { timeZone: string; clockLocale: string; locale: string; organisation: string },
): string | null {
  if (message.state === 'sent') return reachWords(t, message, message.sending);
  const time =
    message.endedAt == null ? '' : formatEventClock(message.endedAt, timeZone, clockLocale);
  if (message.state === 'nobody_matched') return t('eventMessages.nobodyDueLine', { time });
  if (message.state === 'too_late')
    return `${t('eventMessages.notSentTooLate')}. ${t('eventMessages.tooLateWhy', { count: message.tooLateAfterHours })}`;
  if (message.state !== 'cancelled') return null;
  if (message.reason === 'messages_stopped')
    return caughtWholeLines(t, message, organisation, locale, timeZone).line;

  return t('eventMessages.cancelledBy', {
    name: message.cancelledBy ?? t('eventMessages.soirely'),
    time,
  });
}

export function unsureLine(unsure: Unsure, t: TFunction): string {
  if (unsure.looking) return t('eventMessages.checkingStatus');

  return t(
    unsure.tries > 0 ? 'eventMessages.sendStillUnconfirmed' : 'eventMessages.sendUnconfirmed',
  );
}

/** The send on its way: kept on the device before it leaves, so closing the app at any moment after loses nothing. */
export async function sendKept<T>(
  online: () => Promise<boolean>,
  keep: () => Promise<void>,
  attempt: () => Promise<T>,
): Promise<T> {
  if (!(await online().catch(() => true))) throw new NeverLeft();
  await keep();

  return attempt();
}

export type StatusFound =
  Awaited<ReturnType<ApiClient['guestMessageAttempt']>> | { state: 'forbidden' };

/** Check status: a lookup that fails says no more than one that found nothing. */
export async function lookUp(
  ask: () => ReturnType<ApiClient['guestMessageAttempt']>,
): Promise<StatusFound> {
  try {
    return await ask();
  } catch (error) {
    return error instanceof ApiError && (error.status === 403 || error.status === 404)
      ? { state: 'forbidden' }
      : { state: 'unknown' };
  }
}

export function withoutPending<Row extends { attempt?: string | undefined }>(
  rows: readonly Row[],
  pending: ReadonlySet<string>,
): Row[] {
  return rows.filter((row) => row.attempt == null || !pending.has(row.attempt));
}

export interface UnsureSeen {
  message: string | null;
  shown: boolean;
  unsure: unknown;
}

/** What just happened to it for the host: opening its row is the status appearing, whenever the wait ran out. */
export function unsureMoment(
  before: UnsureSeen | undefined,
  now: UnsureSeen,
): 'appeared' | 'changed' | 'settled' | null {
  const same = before?.message === now.message && before.shown;
  if (!now.shown) return null;
  if (now.unsure != null) return same && before.unsure != null ? 'changed' : 'appeared';

  return same && before.unsure != null ? 'settled' : null;
}
