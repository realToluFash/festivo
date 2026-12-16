import type { Consultation, ConsultationTold, EnquiryReach, TellWay } from '@soirely/api-client';

import { formatEventClock } from './datetime.ts';
import { copyLocale } from './locales.ts';

export const TELL_LANGUAGES = ['en', 'es', 'fr', 'pt'] as const;
export type TellLanguage = (typeof TELL_LANGUAGES)[number];

/** Starts on the language the planner sees Soirely in, every time, and nothing keeps the choice (pm, 10 Nov). */
export function tellLanguage(shown: string | null | undefined): TellLanguage {
  const bare = (shown ?? 'en').slice(0, 2);

  return TELL_LANGUAGES.find((one) => one === bare) ?? 'en';
}

export interface TellReach {
  /** E.164. */
  phone: string | null;
  email: string | null;
  best: EnquiryReach | null;
}

/** What the device opens. A web page can't tell, so it offers both (sc-26025); the app asks. */
export interface TellDevice {
  whatsApp: boolean;
  mail: boolean;
}

export const EVERY_WAY: TellDevice = { whatsApp: true, mail: true };

const ORDER: Record<EnquiryReach | 'none', readonly TellWay[]> = {
  whatsapp: ['whatsapp', 'email', 'copy'],
  email: ['email', 'whatsapp', 'copy'],
  text_message: ['copy', 'whatsapp', 'email'],
  phone_call: ['whatsapp', 'email', 'copy'],
  none: ['whatsapp', 'email', 'copy'],
};

export function tellWays(reach: TellReach, device: TellDevice): TellWay[] {
  return ORDER[reach.best ?? 'none'].filter((way) => {
    if (way === 'whatsapp') return reach.phone != null && device.whatsApp;
    if (way === 'email') return reach.email != null && device.mail;

    return true;
  });
}

export type TellVariant = 'video' | 'videoNoLink' | 'inPerson' | 'inPersonNoWhere' | 'phone';

export function tellVariant(
  consultation: Pick<Consultation, 'how' | 'where' | 'link'>,
): TellVariant {
  if (consultation.how === 'video_call') return consultation.link == null ? 'videoNoLink' : 'video';
  if (consultation.how === 'in_person')
    return consultation.where == null ? 'inPersonNoWhere' : 'inPerson';

  return 'phone';
}

export interface TellMessageWords {
  body: string;
  subject: string;
  values: {
    client: string;
    org: string;
    day: string;
    time: string;
    city: string;
    minutes: number;
    where: string;
    link: string;
    /** The hour the message writes, 0 to 23: es and pt put the 01 hour in the singular (l10n, #37170). */
    count: number;
  };
}

function yearIn(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en', { year: 'numeric', timeZone }).format(instant);
}

export function tellDay(
  consultation: Pick<Consultation, 'startsAt' | 'timeZone'>,
  language: TellLanguage,
  now: Date,
): string {
  const zone = consultation.timeZone;
  const start = new Date(consultation.startsAt);

  return new Intl.DateTimeFormat(copyLocale(language), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: zone,
    ...(yearIn(start, zone) === yearIn(now, zone) ? {} : { year: 'numeric' }),
  }).format(start);
}

export function tellMessage(
  consultation: Pick<
    Consultation,
    'startsAt' | 'timeZone' | 'minutes' | 'how' | 'where' | 'link' | 'cities'
  >,
  told: ConsultationTold,
  client: string,
  org: string,
  language: TellLanguage,
  now: Date,
): TellMessageWords {
  const time = formatEventClock(consultation.startsAt, consultation.timeZone, copyLocale(language));

  return {
    body:
      told === 'cancelled'
        ? 'enquiries.tell.messages.cancelled'
        : `enquiries.tell.messages.${told}.${tellVariant(consultation)}`,
    subject:
      told === 'cancelled' ? 'enquiries.tell.subject.cancelled' : 'enquiries.tell.subject.booked',
    values: {
      client,
      org,
      day: tellDay(consultation, language, now),
      time,
      city: consultation.cities[language],
      minutes: consultation.minutes,
      where: consultation.where ?? '',
      link: consultation.link ?? '',
      count: Number(time.slice(0, 2)),
    },
  };
}

/** WhatsApp's own address on the device, with the E.164 digits: never wa.me or any web page, which would carry the words (sc-26025). */
export function whatsAppSend(phone: string | null | undefined, text: string): string | null {
  const digits = phone?.replace(/\D/gu, '') ?? '';

  return digits === '' ? null : `whatsapp://send?phone=${digits}&text=${encodeURIComponent(text)}`;
}

/** RFC 6068: the address with its @ kept, and the subject and body percent-encoded, a space as %20. */
export function mailtoHref(email: string, subject: string, body: string): string {
  const to = encodeURIComponent(email).replace(/%40/gu, '@');

  return `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function tellHref(
  way: TellWay,
  reach: TellReach,
  message: { body: string; subject: string },
): string | null {
  if (way === 'whatsapp') return whatsAppSend(reach.phone, message.body);
  if (way === 'email' && reach.email != null)
    return mailtoHref(reach.email, message.subject, message.body);

  return null;
}
