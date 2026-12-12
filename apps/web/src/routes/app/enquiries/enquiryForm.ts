import type {
  Enquiry,
  EnquiryFieldsInput,
  EnquiryReach,
  EnquirySource,
  Membership,
  SameClientMatch,
} from '@soirely/api-client';
import {
  type EnquiryField,
  type EnquiryProblem,
  type EnquiryTyped,
  enquiryAmount,
  enquiryGuests,
  enquiryPhone,
  phoneFields,
} from '@soirely/domain';
import type { TFunction } from 'i18next';

import { enquiryPath } from './enquiryWords.ts';

export const COUNT_FROM = 4500;

export interface FormTyped extends EnquiryTyped {
  bestWay: EnquiryReach | null;
  eventType: string;
  foundVia: EnquirySource | null;
  /** A membership id; null is Not assigned. */
  assignedTo: string | null;
}

export type Shown = Partial<Record<EnquiryField, string>>;

export function blankTyped(organisation: Membership, assignedTo: string | null): FormTyped {
  return {
    clientName: '',
    country: organisation.countryCode,
    phone: '',
    email: '',
    mind: '',
    bestWay: null,
    eventType: '',
    date: '',
    guests: '',
    where: '',
    amount: '',
    currency: organisation.currency,
    foundVia: null,
    assignedTo,
  };
}

export function typedOf(enquiry: Enquiry, organisation: Membership): FormTyped {
  const phone = enquiry.phone == null ? null : phoneFields(enquiry.phone.number);

  return {
    clientName: enquiry.clientName ?? '',
    country: phone?.country ?? enquiry.phone?.countryCode ?? organisation.countryCode,
    phone: phone?.number ?? enquiry.phone?.number ?? '',
    email: enquiry.email ?? '',
    mind: '',
    bestWay: enquiry.bestWay,
    eventType: enquiry.eventType ?? '',
    date: enquiry.date ?? '',
    guests: enquiry.guests == null ? '' : String(enquiry.guests),
    where: enquiry.where ?? '',
    amount: enquiry.budget?.amount ?? '',
    currency: enquiry.budget?.currency ?? organisation.currency,
    foundVia: enquiry.foundVia,
    assignedTo: enquiry.assignedTo?.membershipId ?? null,
  };
}

/** What Save sends: the phone as typed with its country, which the server parses, and every blank as null. */
export function fieldsOf(typed: FormTyped): EnquiryFieldsInput {
  const phone = typed.phone.trim();

  return {
    clientName: typed.clientName.trim(),
    phoneNumber: phone === '' ? null : (enquiryPhone(phone, typed.country) ?? phone),
    phoneCountryCode: phone === '' ? null : typed.country,
    email: typed.email.trim() === '' ? null : typed.email.trim(),
    bestWay: typed.bestWay,
    eventType: typed.eventType === '' ? null : typed.eventType,
    date: typed.date === '' ? null : typed.date,
    guests: enquiryGuests(typed.guests),
    where: typed.where.trim() === '' ? null : typed.where.trim(),
    budgetAmount: typed.amount.trim() === '' ? null : enquiryAmount(typed.amount, typed.currency),
    budgetCurrency: typed.amount.trim() === '' ? null : typed.currency,
    foundVia: typed.foundVia,
  };
}

/** The first refusal per field, in focus order. */
export function shownOf(
  problems: readonly EnquiryProblem[],
  words: (p: EnquiryProblem) => string,
): Shown {
  const shown: Shown = {};
  for (const problem of problems) shown[problem.field] ??= words(problem);

  return shown;
}

export type Said = { line: string; to: string | null };

export function sameClientWords(match: SameClientMatch, t: TFunction): Said {
  const by = match.by === 'phone' ? 'Phone' : 'Email';
  const seen = match.enquiry;
  if (seen == null) return { line: t(`enquiries.form.duplicate${by}Hidden`), to: null };

  return {
    line:
      seen.assignedTo == null
        ? t(`enquiries.form.duplicate${by}Nobody`, { client: seen.clientName })
        : t(`enquiries.form.duplicate${by}`, { client: seen.clientName, person: seen.assignedTo }),
    to: enquiryPath(seen.id),
  };
}

export function counts(length: number): boolean {
  return length >= COUNT_FROM;
}
