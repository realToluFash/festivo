import type { GuestMessageDelivery } from '@soirely/api-client';
import { notSentOnKey } from '@soirely/domain';
import type { TFunction } from 'i18next';

const CHANNEL_KEY = { email: 'email', sms: 'sms', whatsapp: 'whatsApp' } as const;

export type BeforeLine = { word: string; under: string | null };

export type BeforeInset = { kind: 'held' | 'tooLate'; word: string; line: string };

const noEmailOf = (delivery: GuestMessageDelivery): boolean =>
  delivery.channel === 'email' && delivery.state === 'not_sent' && delivery.reason === 'no_address';

const creditsRanOut = (delivery: GuestMessageDelivery): boolean =>
  delivery.state === 'not_sent' && delivery.reason === 'too_late' && delivery.held === 'credits';

/** Before you come's own lines, as its demo draws them (sc-4329): a text held for credits, or dropped at the start for want of them, says why under its status, and a guest it could not email reads Not reached. */
export function beforeLineOf(t: TFunction, delivery: GuestMessageDelivery): BeforeLine | null {
  const channel = t(`eventMessages.${CHANNEL_KEY[delivery.channel]}`);

  if (delivery.state === 'queued' && delivery.held === 'credits')
    return {
      word: [channel, t('eventMessages.receipt.held')].join(' · '),
      under: t('eventMessages.automatic.heldNoCredits'),
    };
  if (delivery.state === 'not_sent' && delivery.reason === 'too_late')
    return {
      word: [channel, t('eventMessages.notSentTooLate')].join(' · '),
      under: creditsRanOut(delivery) ? t('eventMessages.automatic.tooLateNoCredits') : null,
    };
  if (noEmailOf(delivery))
    return {
      word: [
        t('eventMessages.automatic.notReached'),
        t(`eventMessages.${notSentOnKey(delivery.channel, delivery.reason)}`),
      ].join(' · '),
      under: null,
    };

  return null;
}

/** A guest it texted reads by their texts alone; the email it had no address for shows only when nothing else went. */
export function beforeLines(
  lines: readonly GuestMessageDelivery[],
): readonly GuestMessageDelivery[] {
  const others = lines.filter((delivery) => !noEmailOf(delivery));

  return others.length > 0 ? others : lines;
}

/** Over the list while its texts wait for credits, or once the credits ran out at the start. */
export function beforeInsetOf(
  t: TFunction,
  deliveries: readonly GuestMessageDelivery[],
): BeforeInset | null {
  if (deliveries.some((one) => one.state === 'queued' && one.held === 'credits'))
    return {
      kind: 'held',
      word: t('eventMessages.receipt.held'),
      line: t('eventMessages.automatic.heldNoCredits'),
    };
  if (deliveries.some(creditsRanOut))
    return {
      kind: 'tooLate',
      word: t('eventMessages.notSentTooLate'),
      line: t('eventMessages.automatic.tooLateNoCredits'),
    };

  return null;
}
