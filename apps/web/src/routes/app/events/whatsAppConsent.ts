import { type GuestDetails } from '@soirely/api-client';
import type { TFunction } from 'i18next';

export interface WhatsAppRow {
  title: string;
  line: string;
  agree: boolean;
}

/** sc-3950: only with a mobile number, and only for a reader the details carry the agreement for (guests.manage). */
export function whatsAppRowOf(
  t: TFunction,
  guest: GuestDetails,
  dayOf: (at: string) => string,
): WhatsAppRow | null {
  if (guest.mobile == null || !('whatsAppConsent' in guest)) return null;
  const consent = guest.whatsAppConsent ?? null;
  const line = t('guestList.whatsApp');

  if (consent == null) return { title: t('guestList.whatsAppNotAgreed'), line, agree: true };

  const date = dayOf(consent.at);
  const title =
    consent.by === 'host' && consent.how != null && consent.recordedBy != null
      ? t(`guestList.whatsAppAgreedBy.${consent.how}`, { name: consent.recordedBy, date })
      : t('guestList.whatsAppAgreedOn', { date });

  return { title, line, agree: false };
}
