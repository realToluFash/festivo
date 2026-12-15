import { ApiError, type Membership } from '@soirely/api-client';
import { formatEventClock, formatEventWeekday } from '@soirely/domain';
import type { TFunction } from 'i18next';

import { dateLocale } from './i18n/index.ts';
import { replaceOrganisation, useSessionState } from './session.ts';

/** Where a refused Send says what stays: the words, the invitation, or the staff link's Copy link. Who it reached's sends say only what Soirely did: the message is already on their page. */
export type StoppedSurface = 'message' | 'invitations' | 'link' | 'reached';

const REFUSAL_KEY = {
  message: 'messagesStopped.refusedMessage',
  invitations: 'messagesStopped.refusedInvitations',
  link: 'messagesStopped.refusedLink',
  reached: 'messagesStopped.refusedReached',
} as const satisfies Record<StoppedSurface, string>;

export interface MessagesStop {
  organisation: string;
  stoppedAt: string;
}

/** The stop's instant when Soirely refused a Send as `messages_stopped`, else null. */
export function stoppedAtOf(error: unknown): string | null {
  if (!(error instanceof ApiError) || !error.is('messages_stopped')) return null;

  const { stoppedAt } = error.problem as { stoppedAt?: unknown };

  return typeof stoppedAt === 'string' ? stoppedAt : new Date().toISOString();
}

export function stopOf(organisation: Membership | null): MessagesStop | null {
  const at = organisation?.messagesStoppedAt;

  return organisation == null || at == null
    ? null
    : { organisation: organisation.name, stoppedAt: at };
}

/** The organisation this page holds learns of the stop, so every pane shows the notice from now on. */
export function learnStopped(organisation: Membership | null, stoppedAt: string): void {
  if (organisation == null || organisation.messagesStoppedAt != null) return;

  replaceOrganisation({ ...organisation, messagesStoppedAt: stoppedAt });
}

/** The organisation worked in and its stop, or null while its messages go. Outside the signed-in tree there is neither. */
export function useMessagesStop(): {
  organisation: Membership | null;
  stop: MessagesStop | null;
  learn: (error: unknown) => boolean;
} {
  const state = useSessionState();
  const organisation = state.status === 'signedIn' ? state.session.organisation : null;

  return {
    organisation,
    stop: stopOf(organisation),
    learn: (error) => {
      const at = stoppedAtOf(error);

      if (at == null) return false;
      learnStopped(organisation, at);

      return true;
    },
  };
}

/** "Tuesday, Nov 3 at 09:20", in the event's zone. */
export function stoppedWhen(at: string, timeZone: string, t: TFunction): string {
  const locale = dateLocale();

  return t('messagesStopped.when', {
    day: formatEventWeekday(at, timeZone, locale),
    time: formatEventClock(at, timeZone, locale),
  });
}

/** "09:20 on Tue, Nov 3": the clock with its day, as a line read days later carries it. */
export function cancelledAtWords(at: string, timeZone: string, t: TFunction): string {
  const locale = dateLocale();
  const day = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone,
  }).format(new Date(at));

  return t('messagesStopped.cancelledAt', { time: formatEventClock(at, timeZone, locale), day });
}

export function refusalWords(surface: StoppedSurface, organisation: string, t: TFunction): string {
  return t(REFUSAL_KEY[surface], { organisation });
}
