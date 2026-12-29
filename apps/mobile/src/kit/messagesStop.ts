import { ApiError, type GuestMessageChannel } from '@soirely/api-client';
import { formatDay, formatTimeOfDay } from '@soirely/domain';
import type { TFunction } from 'i18next';

/** What stays true after a refused Send, said after the lead: the composer's words, the guests' invitations, or the link's copy. */
export type StopTail = 'stillHere' | 'notInvited' | 'copyWorks' | null;

export interface StopRefusal {
  lead: string;
  tail: string | null;
  words: string;
}

/** When Soirely's stop refused this press; null for any other answer. */
export function stoppedAtOf(error: unknown, now: () => Date = () => new Date()): string | null {
  if (!(error instanceof ApiError) || error.status !== 409 || !error.is('messages_stopped'))
    return null;
  const said = (error.problem as { stoppedAt?: unknown }).stoppedAt;

  return typeof said === 'string' && said !== '' ? said : now().toISOString();
}

/** "Monday, Nov 2 at 20:40", in the reader's zone. */
export function stopWhen(t: TFunction, stoppedAt: string, locale: string, zone?: string): string {
  return t('messagesStop.when', {
    day: formatDay(stoppedAt, locale, zone),
    time: formatTimeOfDay(stoppedAt, locale, zone),
  });
}

export function stopNotice(
  t: TFunction,
  organisation: string,
  stoppedAt: string,
  locale: string,
  zone?: string,
): { title: string; body: string } {
  return {
    title: t('messagesStop.title'),
    body: t('messagesStop.notice', {
      organisation,
      when: stopWhen(t, stoppedAt, locale, zone),
    }),
  };
}

export function stopRefusal(t: TFunction, organisation: string, tail: StopTail): StopRefusal {
  const lead = t('messagesStop.lead', { organisation });
  const after = tail == null ? null : t(`messagesStop.${tail}`);

  return {
    lead,
    tail: after,
    words: after == null ? lead : t('messagesStop.leadAndTail', { lead, tail: after }),
  };
}

/** "20:40 on Mon, Nov 2", in the event's zone, since the cancelled line is often read the morning after. */
export function caughtTime(t: TFunction, at: string, locale: string, zone: string): string {
  const day = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: zone,
  }).format(new Date(at));

  return t('messagesStop.timeOnDay', { time: formatTimeOfDay(at, locale, zone), day });
}

/** A scheduled message the stop cancelled: the credits line only when it had texts or WhatsApp messages to pay for. */
export function caughtWholeLines(
  t: TFunction,
  message: { endedAt: string | null; channels: readonly GuestMessageChannel[] },
  organisation: string,
  locale: string,
  zone: string,
): { line: string; more: string | null } {
  const time = message.endedAt == null ? '' : caughtTime(t, message.endedAt, locale, zone);

  return {
    line: t('messagesStop.caughtWhole', { time, organisation }),
    more: message.channels.some((channel) => channel !== 'email')
      ? t('messagesStop.creditsBack')
      : null,
  };
}

/** A Send pressed while the stop is known is refused here: no check opens and nothing is asked of Soirely. */
export function refusesAtOnce(stoppedAt: string | null | undefined): boolean {
  return stoppedAt != null;
}
