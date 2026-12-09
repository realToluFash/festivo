import type { Consultation, ConsultationHow, ConsultationInput } from '@soirely/api-client';

import { wallDay } from './calendar.ts';
import { formatEventClock, formatWallClock, formatWallDay } from './datetime.ts';
import { resolvedInstant, skippedTime } from './events.ts';
import { namesZone } from './timeline.ts';

export const CONSULTATION_WHERE_MOST = 200;
export const CONSULTATION_MINUTES = 60;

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

export const CONSULTATION_FIELDS = ['date', 'time', 'where', 'link', 'ledBy'] as const;

export type ConsultationField = (typeof CONSULTATION_FIELDS)[number];

/** Each names its words under enquiries.consultations in both clients. */
export type ConsultationProblem =
  'dateMissing' | 'timeMissing' | 'passed' | 'whereTooLong' | 'linkNotHttps' | 'ledByMissing';

/** A new one opens on the device's zone, an hour, In person, led by the assignee; a change opens on what it holds. */
export function consultationDraft(
  consultation: Consultation | null,
  assignee: string | null,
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
    minutes: CONSULTATION_MINUTES,
    how: 'in_person',
    where: '',
    link: '',
    ledBy: assignee,
  };
}

export function isHttpsLink(typed: string): boolean {
  try {
    const url = new URL(typed.trim());

    return url.protocol === 'https:' && url.hostname.includes('.');
  } catch {
    return false;
  }
}

/** The past check runs only once the date, the time or the zone has been set or changed. */
export function consultationProblems(
  draft: ConsultationDraft,
  startTouched: boolean,
  now: Date,
  choosesLeader: boolean,
): Partial<Record<ConsultationField, ConsultationProblem>> {
  const problems: Partial<Record<ConsultationField, ConsultationProblem>> = {};

  if (draft.date === '') problems.date = 'dateMissing';
  if (draft.time === '') problems.time = 'timeMissing';
  if (startTouched && problems.date == null && problems.time == null) {
    const at = resolvedInstant(draft.date, draft.time, draft.timeZone);

    if (at != null && at <= now.getTime()) problems.time = 'passed';
  }
  if (draft.how === 'in_person' && [...draft.where.trim()].length > CONSULTATION_WHERE_MOST)
    problems.where = 'whereTooLong';
  if (draft.how === 'video_call' && draft.link.trim() !== '' && !isHttpsLink(draft.link))
    problems.link = 'linkNotHttps';
  if (choosesLeader && draft.ledBy == null) problems.ledBy = 'ledByMissing';

  return problems;
}

/** Only the place or link of the How chosen goes, and blank is none. */
export function consultationInput(
  draft: ConsultationDraft,
  choosesLeader: boolean,
): ConsultationInput {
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

/** The values of eventForm.clocksSkip when the clocks skip the time typed, or null. */
export function consultationSkip(
  draft: ConsultationDraft,
  locale: string,
): { time: string; day: string; zone: string; savedAs: string } | null {
  const skipped = skippedTime(draft.date, draft.time, draft.timeZone);

  return skipped == null
    ? null
    : {
        time: formatWallClock(draft.time, locale),
        day: formatWallDay(draft.date, locale),
        zone: draft.timeZone,
        savedAs: formatWallClock(skipped.savedAs, locale),
      };
}

export function consultationDay(
  consultation: Pick<Consultation, 'startsAt' | 'timeZone'>,
  locale: string,
): string {
  return formatWallDay(wallDay(consultation.startsAt, consultation.timeZone), locale);
}

/** Start–end in the consultation's own zone, named when it is not the reader's. */
export function consultationTimes(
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

export type NextConsultationWords =
  | { key: 'openToday' | 'openTomorrow'; time: string }
  | { key: 'openWeekday'; day: string; time: string }
  | { key: 'openDate'; date: string; time: string };

/** The Open row's line: today and tomorrow, a weekday within the week, then a short date; 24-hour, in the reader's zone. */
export function nextConsultationWords(
  startsAt: string,
  now: Date,
  readerZone: string,
  locale: string,
): NextConsultationWords {
  const day = wallDay(startsAt, readerZone);
  const today = wallDay(now, readerZone);
  const days = Math.round(
    (Date.parse(`${day}T00:00Z`) - Date.parse(`${today}T00:00Z`)) / 86_400_000,
  );
  const time = formatEventClock(startsAt, readerZone, locale);
  const noon = new Date(`${day}T12:00Z`);

  if (days <= 0) return { key: 'openToday', time };
  if (days === 1) return { key: 'openTomorrow', time };
  if (days < 7)
    return {
      key: 'openWeekday',
      day: new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(noon),
      time,
    };

  return {
    key: 'openDate',
    date: new Intl.DateTimeFormat(locale, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(noon),
    time,
  };
}
