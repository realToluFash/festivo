import type { GuestDetails, WhatsAppConsentHow } from '@soirely/api-client';
import type { TFunction } from 'i18next';

export type WhatsAppReading =
  | { kind: 'notAgreed' }
  | { kind: 'guest'; at: string }
  | { kind: 'host'; how: WhatsAppConsentHow; by: string; at: string }
  | { kind: 'optedOut'; at: string };

export interface WhatsAppRowWords {
  title: string;
  line: string;
  agree: boolean;
}

/** sc-3950: only under a mobile number, and only with guests.manage, which alone carries `whatsAppConsent`; an opt-out wins over any agreement. */
export function whatsAppReadingOf(
  guest: Pick<GuestDetails, 'mobile' | 'optOuts' | 'whatsAppConsent'>,
): WhatsAppReading | null {
  if (guest.mobile == null) return null;
  const optedOut = guest.optOuts?.whatsApp ?? null;
  if (optedOut != null) return { kind: 'optedOut', at: optedOut };
  const consent = guest.whatsAppConsent;
  if (consent === undefined) return null;
  if (consent == null) return { kind: 'notAgreed' };
  if (consent.by === 'host' && consent.how != null && consent.recordedBy != null)
    return { kind: 'host', how: consent.how, by: consent.recordedBy, at: consent.at };

  return { kind: 'guest', at: consent.at };
}

export function whatsAppRowWords(
  reading: WhatsAppReading,
  t: TFunction,
  day: (at: string) => string,
): WhatsAppRowWords {
  const label = t('guestList.whatsApp');

  switch (reading.kind) {
    case 'notAgreed':
      return { title: t('guestList.whatsAppNotAgreed'), line: label, agree: true };
    case 'guest':
      return {
        title: t('guestList.whatsAppAgreedOn', { date: day(reading.at) }),
        line: label,
        agree: false,
      };
    case 'host':
      return {
        title: t(`guestList.whatsAppRecorded.${reading.how}`, {
          name: reading.by,
          date: day(reading.at),
        }),
        line: label,
        agree: false,
      };
    case 'optedOut':
      return {
        title: t('guestList.optedOutWhatsApp', { date: day(reading.at) }),
        line: t('guestList.onlyTheGuest'),
        agree: false,
      };
  }
}

export interface AgreeForm {
  how: WhatsAppConsentHow | null;
  tried: boolean;
  notSaved: boolean;
}

export const AGREE_START: AgreeForm = { how: null, tried: false, notSaved: false };

/** Save with How? blank sends nothing and marks the chips; with a pick it sends that pick. */
export function saveAgreement(form: AgreeForm): {
  form: AgreeForm;
  send: WhatsAppConsentHow | null;
} {
  return {
    form: { ...form, tried: true, notSaved: form.notSaved && form.how == null },
    send: form.how,
  };
}

export function agreementNotSaved(form: AgreeForm): AgreeForm {
  return { ...form, notSaved: true };
}

export function howMissing(form: AgreeForm): boolean {
  return form.tried && form.how == null;
}
