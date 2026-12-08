import { formatEventClock, formatEventWeekday } from './datetime.ts';
import { type Translate } from './eventWords.ts';

/** The shape `@soirely/api-client` reads as `PayerSending` (sc-1300). */
export interface PayerSendingInput {
  state: 'never' | 'sent' | 'opened' | 'ended';
  opens: number;
  lastOpenedAt: string | null;
  passphrase: boolean;
}

/** The part of a `ShareLink` that Send's answer carries back. */
export interface SentLinkInput {
  opens: number;
  lastOpenedAt: string | null;
  passphrase: boolean;
}

/** What a payer's Send does on its next press: makes their link when none is live, else shares it again. */
export const sendsFirst = (sending: PayerSendingInput): boolean =>
  sending.state === 'never' || sending.state === 'ended';

/** A payer's link state as the link Send just shared leaves it. */
export function sendingOf(link: SentLinkInput): PayerSendingInput {
  return {
    state: link.opens === 0 ? 'sent' : 'opened',
    opens: link.opens,
    lastOpenedAt: link.lastOpenedAt,
    passphrase: link.passphrase,
  };
}

/** The state line beside Send, or null once every link has ended; the last open in the event's zone, on the 24-hour clock (sc-30243). */
export function sendingLine(
  t: Translate,
  sending: PayerSendingInput,
  timeZone: string,
  locale: string,
): string | null {
  const line =
    sending.state === 'never'
      ? t('notSent')
      : sending.state === 'sent'
        ? t('sentNotOpened')
        : sending.state === 'opened' && sending.lastOpenedAt != null
          ? t('opened', {
              count: sending.opens,
              day: formatEventWeekday(sending.lastOpenedAt, timeZone, locale),
              time: formatEventClock(sending.lastOpenedAt, timeZone, locale),
            })
          : null;

  if (line == null) return null;

  return sending.passphrase ? t('asksPassphrase', { line }) : line;
}
