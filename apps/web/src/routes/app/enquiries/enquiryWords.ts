import type { Enquiry, EnquiryRow, Membership, Plan } from '@soirely/api-client';
import {
  ENQUIRY_GUESTS_MOST,
  ENQUIRY_NAME_MOST,
  ENQUIRY_NOTE_MOST,
  ENQUIRY_WHERE_MOST,
  type EnquiryProblem,
  countryChoices,
  formatPhone,
  numberFormat,
} from '@soirely/domain';
import type { TFunction } from 'i18next';

import { phoneProblemMessage } from '../../../phoneProblem.ts';

export const LIST = '/app/enquiries';
export const NEW = `${LIST}/new`;

export function enquiryPath(id: string): string {
  return `${LIST}/${encodeURIComponent(id)}`;
}

export function hasEnquiries(organisation: Pick<Membership, 'features'> | null): boolean {
  return organisation?.features.includes('enquiries') === true;
}

export function enquiriesPlan(organisation: Membership | null): Plan | null {
  return hasEnquiries(organisation) ? null : (organisation?.enquiriesAvailableOn ?? null);
}

const MINUTE = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;

/** When a row last changed, as Events' rows say it: "2 hours ago", "Yesterday". */
export function changedWords(changedAt: string, now: Date, locale: string): string {
  const ago = now.getTime() - Date.parse(changedAt);
  const words = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  const said =
    ago < HOUR
      ? words.format(-Math.max(1, Math.round(ago / MINUTE)), 'minute')
      : ago < DAY
        ? words.format(-Math.round(ago / HOUR), 'hour')
        : ago < 7 * DAY
          ? words.format(-Math.max(1, Math.round(ago / DAY)), 'day')
          : ago < 30 * DAY
            ? words.format(-Math.round(ago / (7 * DAY)), 'week')
            : words.format(-Math.round(ago / (30 * DAY)), 'month');

  return said.charAt(0).toLocaleUpperCase(locale) + said.slice(1);
}

/** The row's second line: the event type and the date, or No date yet. */
export function whatLine(
  row: Pick<EnquiryRow, 'eventType' | 'date'>,
  typeWord: (type: string) => string,
  noDate: string,
  now: Date,
  locale: string,
): string {
  const type = row.eventType == null ? null : typeWord(row.eventType);
  if (row.date == null) return type == null ? noDate : `${type} · ${noDate}`;
  const day = new Date(`${row.date}T12:00:00Z`);
  const date = new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
    ...(day.getUTCFullYear() === now.getUTCFullYear() ? {} : { year: 'numeric' }),
  }).format(day);

  return type == null ? date : `${type} · ${date}`;
}

export function dayWords(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${date}T12:00:00Z`));
}

export function moneyWords(budget: NonNullable<Enquiry['budget']>, locale: string): string {
  const amount = Number(budget.amount);

  return numberFormat(locale, {
    style: 'currency',
    currency: budget.currency,
    ...(Number.isInteger(amount) ? { minimumFractionDigits: 0, maximumFractionDigits: 0 } : {}),
  }).format(amount);
}

export function whatsAppLink(e164: string): string {
  return `https://wa.me/${e164.replace(/\D/gu, '')}`;
}

export function shownPhone(e164: string): string {
  return formatPhone(e164);
}

function countryName(code: string, locale: string): string {
  return countryChoices(locale).find((one) => one.code === code)?.name ?? code;
}

/** A refusal Save met before sending, in the shown language; too short and too long keep the account phone's words. */
export function problemWords(
  problem: EnquiryProblem,
  { country, currency }: { country: string; currency: string },
  locale: string,
  t: TFunction,
): string {
  switch (problem.field) {
    case 'clientName':
      return problem.key === 'blank'
        ? t('enquiries.form.nameBlank')
        : t('enquiries.form.nameLong', { most: ENQUIRY_NAME_MOST });
    case 'phone':
      if (problem.key === 'contactMissing') return t('enquiries.form.contactMissing');
      if (problem.key === 'invalid')
        return t('enquiries.form.phoneWrong', { country: countryName(country, locale) });

      return phoneProblemMessage(problem.key, country, t) ?? '';
    case 'email':
      return t('enquiries.form.emailWrong');
    case 'mind':
      return t('enquiries.form.mindLong', { most: ENQUIRY_NOTE_MOST });
    case 'date':
      return t('enquiries.form.datePassed');
    case 'guests':
      return t('enquiries.form.guestsWrong', { most: ENQUIRY_GUESTS_MOST });
    case 'where':
      return t('enquiries.form.whereLong', { most: ENQUIRY_WHERE_MOST });
    case 'amount':
      if (problem.key === 'low') return t('enquiries.form.amountLow');

      return problem.places === 0
        ? t('enquiries.form.decimalsNone', { currency })
        : t('enquiries.form.decimals', { count: problem.places, currency });
    case 'currency':
      return t('enquiries.form.notCode');
  }
}

/** An erased enquiry's month, in the reader's own words: "June 2027", "junio de 2027" (sc-31235). */
export function monthWords(month: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${month}-15T12:00:00Z`));
}

/** "Oct 14, 2026": the erasure and warning days, and an erased enquiry's Dates; a timestamp is its day where the reader is. */
export function shortDay(day: string, locale: string): string {
  const words = { month: 'short', day: 'numeric', year: 'numeric' } as const;
  return day.length === 10
    ? new Intl.DateTimeFormat(locale, { ...words, timeZone: 'UTC' }).format(
        new Date(`${day}T12:00:00Z`),
      )
    : new Intl.DateTimeFormat(locale, words).format(new Date(day));
}

/** "Erased enquiry · Wedding · June 2027", a part it never had left out with its separator; never No date yet. */
export function erasedTitle(
  row: Pick<EnquiryRow, 'eventType' | 'month'>,
  erased: string,
  typeWord: (type: string) => string,
  locale: string,
): string {
  return [
    erased,
    row.eventType == null ? null : typeWord(row.eventType),
    row.month == null ? null : monthWords(row.month, locale),
  ]
    .filter((part) => part != null)
    .join(' · ');
}
