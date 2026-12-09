import type { Consultation, Enquiry, EnquiryRow } from '@soirely/api-client';
import {
  CONSULTATION_WHERE_MOST,
  type ConsultationDraft,
  type ConsultationField,
  consultationDraft,
  consultationProblems,
  consultationSkip,
  nextConsultationWords,
} from '@soirely/domain';
import type { TFunction } from 'i18next';

export {
  CONSULTATION_FIELDS,
  CONSULTATION_WHERE_MOST,
  type ConsultationDraft,
  type ConsultationField,
  cancelledByLost,
  consultationDay as dayWords,
  consultationInput as inputOf,
  consultationTimes as timesWords,
} from '@soirely/domain';

export function draftOf(
  consultation: Consultation | null,
  enquiry: Pick<Enquiry, 'assignedTo'>,
  deviceZone: string,
): ConsultationDraft {
  return consultationDraft(consultation, enquiry.assignedTo?.membershipId ?? null, deviceZone);
}

export function problemsOf(
  draft: ConsultationDraft,
  startTouched: boolean,
  now: Date,
  choosesLeader: boolean,
  t: TFunction,
): Partial<Record<ConsultationField, string>> {
  return Object.fromEntries(
    Object.entries(consultationProblems(draft, startTouched, now, choosesLeader)).map(
      ([field, problem]) => [
        field,
        t(`enquiries.consultations.${problem}`, { most: CONSULTATION_WHERE_MOST }),
      ],
    ),
  );
}

export function skipLine(draft: ConsultationDraft, locale: string, t: TFunction): string | null {
  const values = consultationSkip(draft, locale);

  return values == null ? null : t('eventForm.clocksSkip', values);
}

export function nextLine(
  next: NonNullable<EnquiryRow['nextConsultation']>,
  now: Date,
  readerZone: string,
  locale: string,
  t: TFunction,
): string {
  const { key, ...values } = nextConsultationWords(next.startsAt, now, readerZone, locale);

  return t(`enquiries.consultations.${key}`, values);
}
