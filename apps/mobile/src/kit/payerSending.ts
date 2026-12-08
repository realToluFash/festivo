import type { PayerSending, ShareLink } from '@soirely/api-client';
import { formatEventClock, formatEventWeekday } from '@soirely/domain';
import type { TFunction } from 'i18next';

/** What a payer's Send does on its next press (sc-1300): makes their link when none is live, else shares it again. */
export const sendsFirst = (sending: PayerSending): boolean =>
  sending.state === 'never' || sending.state === 'ended';

/** A payer's link state as the link Send just shared leaves it. */
export function sendingOf(link: ShareLink): PayerSending {
  return {
    state: link.opens === 0 ? 'sent' : 'opened',
    opens: link.opens,
    lastOpenedAt: link.lastOpenedAt,
    passphrase: link.passphrase,
  };
}

/** The state line beside Send, or null once every link has ended; the last open in the event's zone, on the 24-hour clock (sc-30243). */
export function sendingLine(
  t: TFunction,
  sending: PayerSending,
  timeZone: string,
  locale: string,
): string | null {
  const line =
    sending.state === 'never'
      ? t('eventBudget.payers.notSent')
      : sending.state === 'sent'
        ? t('eventBudget.payers.sentNotOpened')
        : sending.state === 'opened' && sending.lastOpenedAt != null
          ? t('eventBudget.payers.opened', {
              count: sending.opens,
              day: formatEventWeekday(sending.lastOpenedAt, timeZone, locale),
              time: formatEventClock(sending.lastOpenedAt, timeZone, locale),
            })
          : null;

  if (line == null) return null;

  return sending.passphrase ? t('eventBudget.payers.asksPassphrase', { line }) : line;
}
