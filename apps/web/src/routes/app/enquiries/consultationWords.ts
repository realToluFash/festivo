import type {
  Consultation,
  ConsultationHow,
  ConsultationInput,
  Enquiry,
  EnquiryRow,
} from '@soirely/api-client';
import {
  formatEventClock,
  formatWallClock,
  formatWallDay,
  namesZone,
  resolvedInstant,
  skippedTime,
  wallDay,
} from '@soirely/domain';
import type { TFunction } from 'i18next';

export const CONSULTATION_WHERE_MOST = 200;
export const DEFAULT_MINUTES = 60;

export interface ConsultationDraft {
  date: string;
  time: string;
  timeZone: string;
  minutes: number;
  how: ConsultationHow;
  where: string;
  link: string;
  ledBy: string | null;
}

export type ConsultationField = 'date' | 'time' | 'where' | 'link' | 'ledBy';

export const CONSULTATION_FIELDS: readonly ConsultationField[] = [
  'date',
  'time',
  'where',
  'link',
  'ledBy',
];

/** A new one opens on the device's zone, an hour, In person, led by the assignee; a change opens on what it holds. */
export function draftOf(
  consultation: Consultation | null,
  enquiry: Pick<Enquiry, 'assignedTo'>,
  deviceZone: string,
): ConsultationDraft {
  if (consultation != null)
    return {
      date: wallDay(consultation.startsAt, consultation.timeZone),
      time: formatEventClock(consultation.startsAt, consultation.timeZone, 'en-GB'),
      timeZone: consultation.timeZone,
      minutes: consultation.minutes,
      how: consultation.how,
      where: consultation.where ?? '',
      link: consultation.link ?? '',
      ledBy: consultation.ledBy?.membershipId ?? null,
    };

  return {
    date: '',
    time: '',
    timeZone: deviceZone,
    minutes: DEFAULT_MINUTES,
    how: 'in_person',
    where: '',
    link: '',
    ledBy: enquiry.assignedTo?.membershipId ?? null,
  };
}

export function isHttps(typed: string): boolean {
  try {
    const url = new URL(typed.trim());

    return url.protocol === 'https:' && url.hostname.includes('.');
  } catch {
    return false;
  }
}

/** The past check runs only once the date, the time or the zone has been set or changed. */
export function problemsOf(
  draft: ConsultationDraft,
  startTouched: boolean,
  now: Date,
  choosesLeader: boolean,
  t: TFunction,
): Partial<Record<ConsultationField, string>> {
  const problems: Partial<Record<ConsultationField, string>> = {};

  if (draft.date === '') problems.date = t('enquiries.consultations.dateMissing');
  if (draft.time === '') problems.time = t('enquiries.consultations.timeMissing');
  if (startTouched && problems.date == null && problems.time == null) {
    const at = resolvedInstant(draft.date, draft.time, draft.timeZone);

    if (at != null && at <= now.getTime()) problems.time = t('enquiries.consultations.passed');
  }
  if (draft.how === 'in_person' && [...draft.where.trim()].length > CONSULTATION_WHERE_MOST)
    problems.where = t('enquiries.consultations.whereTooLong', { most: CONSULTATION_WHERE_MOST });
  if (draft.how === 'video_call' && draft.link.trim() !== '' && !isHttps(draft.link))
    problems.link = t('enquiries.consultations.linkNotHttps');
  if (choosesLeader && draft.ledBy == null)
    problems.ledBy = t('enquiries.consultations.ledByMissing');

  return problems;
}

/** Only the place or link of the How chosen goes, and blank is none. */
export function inputOf(draft: ConsultationDraft, choosesLeader: boolean): ConsultationInput {
  const where = draft.where.trim();
  const link = draft.link.trim();

  return {
    date: draft.date,
    time: draft.time,
    timeZone: draft.timeZone,
    minutes: draft.minutes,
    how: draft.how,
    where: draft.how === 'in_person' && where !== '' ? where : null,
    link: draft.how === 'video_call' && link !== '' ? link : null,
    ...(choosesLeader ? { ledBy: draft.ledBy } : {}),
  };
}

export function skipLine(draft: ConsultationDraft, locale: string, t: TFunction): string | null {
  const skipped = skippedTime(draft.date, draft.time, draft.timeZone);

  return skipped == null
    ? null
    : t('eventForm.clocksSkip', {
        time: formatWallClock(draft.time, locale),
        day: formatWallDay(draft.date, locale),
        zone: draft.timeZone,
        savedAs: formatWallClock(skipped.savedAs, locale),
      });
}

export function dayWords(
  consultation: Pick<Consultation, 'startsAt' | 'timeZone'>,
  locale: string,
): string {
  return formatWallDay(wallDay(consultation.startsAt, consultation.timeZone), locale);
}

/** Start–end in the consultation's own zone, named when it is not the reader's. */
export function timesWords(
  consultation: Pick<Consultation, 'startsAt' | 'endsAt' | 'timeZone'>,
  readerZone: string,
  locale: string,
): string {
  const zone = consultation.timeZone;
  const range = `${formatEventClock(consultation.startsAt, zone, locale)}–${formatEventClock(consultation.endsAt, zone, locale)}`;

  return namesZone(zone, readerZone) ? `${range} ${zone}` : range;
}

export function cancelledByLost(consultations: readonly Pick<Consultation, 'status'>[]): number {
  return consultations.filter((one) => one.status === 'next' || one.status === 'booked').length;
}

const DAY = 86_400_000;

/** Today and tomorrow, then a weekday within the week, then a short date; 24-hour, in the reader's zone. */
export function nextLine(
  next: NonNullable<EnquiryRow['nextConsultation']>,
  now: Date,
  readerZone: string,
  locale: string,
  t: TFunction,
): string {
  const day = wallDay(next.startsAt, readerZone);
  const today = wallDay(now, readerZone);
  const days = Math.round((Date.parse(`${day}T00:00Z`) - Date.parse(`${today}T00:00Z`)) / DAY);
  const time = formatEventClock(next.startsAt, readerZone, locale);
  const noon = new Date(`${day}T12:00Z`);

  if (days <= 0) return t('enquiries.consultations.openToday', { time });
  if (days === 1) return t('enquiries.consultations.openTomorrow', { time });
  if (days < 7)
    return t('enquiries.consultations.openWeekday', {
      day: new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(noon),
      time,
    });

  return t('enquiries.consultations.openDate', {
    date: new Intl.DateTimeFormat(locale, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(noon),
    time,
  });
}
