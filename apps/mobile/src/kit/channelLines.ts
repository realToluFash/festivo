import type { GuestMessageChannel, GuestMessageCheck } from '@soirely/api-client';
import { listFormat } from '@soirely/domain';
import type { TFunction } from 'i18next';

import { CHANNELS } from './guestMessages.ts';

/** "SMS reaches 39 of 142 · 102 have no mobile number and 1 stopped texts", a part at 0 left out; whoever WhatsApp tells instead still counted (sc-3954). */
export function smsReachWords(check: GuestMessageCheck, t: TFunction, locale: string) {
  const noMobile = check.cantBeToldByTexts.filter((one) => one.reason === 'no_address').length;
  const stopped = check.cantBeToldByTexts.filter((one) => one.reason === 'opted_out').length;

  return reachWords(
    t('eventMessages.smsReaches', {
      count: check.toldByTexts + check.insteadOfTexts,
      total: check.people,
    }),
    [
      noMobile > 0 ? t('eventMessages.noMobile', { count: noMobile }) : null,
      stopped > 0 ? t('eventMessages.stoppedTextsCount', { count: stopped }) : null,
    ],
    locale,
  );
}

export function whatsAppReachWords(check: GuestMessageCheck, t: TFunction, locale: string) {
  const counted = (reason: string) =>
    check.cantBeToldByWhatsApp.filter((one) => one.reason === reason).length;
  const noMobile = counted('no_address');
  const stopped = counted('opted_out');
  const notAgreed = counted('no_whatsapp_consent');
  const usNumbers = counted('us_number');

  return reachWords(
    t('eventMessages.whatsAppReaches', { count: check.toldByWhatsApp, total: check.people }),
    [
      noMobile > 0 ? t('eventMessages.noMobile', { count: noMobile }) : null,
      stopped > 0 ? t('eventMessages.stoppedWhatsAppCount', { count: stopped }) : null,
      notAgreed > 0 ? t('eventMessages.notAgreedWhatsApp', { count: notAgreed }) : null,
      usNumbers > 0 ? t('eventMessages.usNumbers', { count: usNumbers }) : null,
    ],
    locale,
  );
}

function reachWords(head: string, parts: (string | null)[], locale: string): string {
  const shown = parts.filter((part) => part != null);

  return shown.length === 0
    ? head
    : `${head} · ${listFormat(locale, { type: 'conjunction' }).format(shown)}`;
}

/** "Soirely tells them it is there by email, text and WhatsApp.", the ticked channels in the chips' order; with none, that it tells nobody. */
export function toldWords(
  channels: readonly GuestMessageChannel[],
  t: TFunction,
  locale: string,
): string {
  const by = { email: 'byEmail', sms: 'bySms', whatsapp: 'byWhatsApp' } as const;

  if (channels.length === 0) return t('eventMessages.nobodyTold');

  return t('eventMessages.toldThere', {
    channels: listFormat(locale, { type: 'conjunction' }).format(
      CHANNELS.filter((one) => channels.includes(one)).map((one) => t(`eventMessages.${by[one]}`)),
    ),
  });
}

/** Texts and WhatsApp messages waiting for 09:00 their time, each person counted once when both are ticked; nothing when none waits (sc-3946). */
export function morningWait(
  check: Pick<GuestMessageCheck, 'textsWaiting' | 'whatsAppWaiting' | 'peopleWaiting'>,
  channels: readonly GuestMessageChannel[],
  t: TFunction,
  locale: string,
): string | null {
  const sms = channels.includes('sms');
  const whatsApp = channels.includes('whatsapp');
  const [key, count] =
    sms && whatsApp
      ? (['bothWaits', check.peopleWaiting] as const)
      : sms
        ? (['smsWaits', check.textsWaiting] as const)
        : (['whatsAppWaits', whatsApp ? check.whatsAppWaiting : 0] as const);

  if (count === 0) return null;

  const time = new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'UTC',
  }).format(Date.UTC(2000, 0, 1, 9, 0));

  return t(`eventMessages.${key}`, { count, time });
}
