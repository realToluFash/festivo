import {
  ApiError,
  ApiUnreachableError,
  type Enquiry,
  type EnquiryEdit,
  type EnquiryLostReason,
  type EnquiryPerson,
  type EnquiryReach,
  type EnquiryRow,
  type EnquirySource,
  type NewEnquiryInput,
  type SameClientMatch,
} from '@soirely/api-client';
import {
  type EnquiryField,
  type EnquiryProblem,
  type EnquiryTyped,
  type EventType,
  ENQUIRY_FIELDS,
  ENQUIRY_GUESTS_MOST,
  ENQUIRY_NAME_MOST,
  ENQUIRY_NOTE_MOST,
  ENQUIRY_WHERE_MOST,
  enquiryAmount,
  enquiryFieldOf,
  enquiryGuests,
  enquiryPhone,
  isEventType,
  minorUnits,
  numberFormat,
  phoneFields,
} from '@soirely/domain';
import type { TFunction } from 'i18next';

export const ENQUIRIES_HREF = '/enquiries';

export function enquiryHref(id: string): `/enquiries/${string}` {
  return `/enquiries/${encodeURIComponent(id)}`;
}

/** Only where the plan switches it on: a Free organisation's Events is as it was, with no way in and no line saying one is missing. */
export function enquiriesUnlocked(organisation: { features: readonly string[] } | null): boolean {
  return organisation?.features.includes('enquiries') === true;
}

export const ENQUIRY_TABS = ['open', 'won', 'lost'] as const;

const DAY = 86_400_000;

export function whatLine(
  row: Pick<EnquiryRow, 'eventType' | 'date'>,
  typeWord: (type: EventType) => string,
  noDate: string,
  now: Date,
  locale: string,
): string {
  const type = row.eventType != null && isEventType(row.eventType) ? typeWord(row.eventType) : null;
  const date = row.date == null ? noDate : dayWords(row.date, now, locale);

  return type == null ? date : `${type} · ${date}`;
}

/** A calendar day, in no zone: it is the day the client named. */
export function dayWords(date: string, now: Date, locale: string): string {
  const day = new Date(`${date}T12:00:00Z`);

  return new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
    ...(day.getUTCFullYear() === now.getUTCFullYear() ? {} : { year: 'numeric' }),
  }).format(day);
}

/** An erased enquiry's month, YYYY-MM: its day went with the client's details. */
export function monthWords(month: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${month}-15T12:00:00Z`));
}

/** The day of a timestamp or a YYYY-MM-DD, with its year: when it was erased, created or closed. A YYYY-MM-DD is that day; a timestamp is its day where the reader is. */
export function shortDay(at: string, locale: string): string {
  const words = { month: 'short', day: 'numeric', year: 'numeric' } as const;
  return at.length === 10
    ? new Intl.DateTimeFormat(locale, { ...words, timeZone: 'UTC' }).format(
        new Date(`${at}T12:00:00Z`),
      )
    : new Intl.DateTimeFormat(locale, words).format(new Date(at));
}

/** A part it never had is left out with its separator, and an erased row never says No date yet. */
export function erasedTitle(
  row: Pick<EnquiryRow, 'eventType' | 'month'>,
  erased: string,
  typeWord: (type: EventType) => string,
  locale: string,
): string {
  return [
    erased,
    row.eventType != null && isEventType(row.eventType) ? typeWord(row.eventType) : null,
    row.month == null ? null : monthWords(row.month, locale),
  ]
    .filter((part) => part != null)
    .join(' · ');
}

export function changedWords(changedAt: string, now: Date, locale: string): string {
  const ago = Math.max(0, now.getTime() - Date.parse(changedAt));
  const words = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  const said =
    ago < 3_600_000
      ? words.format(-Math.max(1, Math.round(ago / 60_000)), 'minute')
      : ago < DAY
        ? words.format(-Math.round(ago / 3_600_000), 'hour')
        : ago < 7 * DAY
          ? words.format(-Math.max(1, Math.round(ago / DAY)), 'day')
          : ago < 30 * DAY
            ? words.format(-Math.round(ago / (7 * DAY)), 'week')
            : words.format(-Math.round(ago / (30 * DAY)), 'month');

  return said.charAt(0).toLocaleUpperCase(locale) + said.slice(1);
}

export function noteWhen(at: string, now: Date, locale: string): string {
  const ago = Math.max(0, now.getTime() - Date.parse(at));
  const words = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  if (ago < 3_600_000) return words.format(-Math.max(1, Math.round(ago / 60_000)), 'minute');
  if (ago < DAY) return words.format(-Math.round(ago / 3_600_000), 'hour');

  return words.format(-Math.round(ago / DAY), 'day');
}

export function personWords(person: EnquiryPerson | null, t: TFunction, marksYou: boolean): string {
  if (person == null) return t('enquiries.notAssigned');

  return marksYou && person.you ? t('enquiries.you', { name: person.name }) : person.name;
}

export function ledByWords(leader: EnquiryPerson | null, t: TFunction): string | null {
  return leader == null ? null : t('enquiries.consultations.ledBy', { name: leader.name });
}

export function moneyWords(budget: { amount: string; currency: string }, locale: string): string {
  const amount = Number(budget.amount);
  const digits = Number.isInteger(amount) ? 0 : minorUnits(budget.currency);

  return numberFormat(locale, {
    style: 'currency',
    currency: budget.currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(amount);
}

export const BEST_WAY_KEYS: Record<EnquiryReach, string> = {
  phone_call: 'enquiries.bestWays.phoneCall',
  whatsapp: 'enquiries.bestWays.whatsapp',
  text_message: 'enquiries.bestWays.textMessage',
  email: 'enquiries.bestWays.email',
};

export const SOURCE_KEYS: Record<EnquirySource, string> = {
  phone_call: 'enquiries.foundVias.phoneCall',
  whatsapp: 'enquiries.foundVias.whatsapp',
  instagram: 'enquiries.foundVias.instagram',
  referral: 'enquiries.foundVias.referral',
  website: 'enquiries.foundVias.website',
  event_or_fair: 'enquiries.foundVias.eventOrFair',
  other: 'enquiries.foundVias.other',
};

export const REASON_KEYS: Record<EnquiryLostReason, string> = {
  chose_someone_else: 'enquiries.reasons.choseSomeoneElse',
  budget: 'enquiries.reasons.budget',
  date_not_available: 'enquiries.reasons.dateNotAvailable',
  stopped_replying: 'enquiries.reasons.stoppedReplying',
  not_going_ahead: 'enquiries.reasons.notGoingAhead',
  other: 'enquiries.reasons.other',
};

export interface EnquiryForm extends EnquiryTyped {
  bestWay: EnquiryReach | null;
  eventType: EventType | null;
  foundVia: EnquirySource | null;
  /** A membership id; null is Not assigned. */
  assignedTo: string | null;
}

export function blankForm(
  organisation: { countryCode: string; currency: string },
  assignedTo: string | null,
): EnquiryForm {
  return {
    clientName: '',
    country: organisation.countryCode,
    phone: '',
    email: '',
    mind: '',
    bestWay: null,
    eventType: null,
    date: '',
    guests: '',
    where: '',
    amount: '',
    currency: organisation.currency,
    foundVia: null,
    assignedTo,
  };
}

export function formOf(
  enquiry: Enquiry,
  organisation: { countryCode: string; currency: string },
): EnquiryForm {
  const phone = enquiry.phone == null ? null : phoneFields(enquiry.phone.number);

  return {
    clientName: enquiry.clientName ?? '',
    country: enquiry.phone?.countryCode ?? phone?.country ?? organisation.countryCode,
    phone: phone?.number ?? enquiry.phone?.number ?? '',
    email: enquiry.email ?? '',
    mind: '',
    bestWay: enquiry.bestWay,
    eventType:
      enquiry.eventType != null && isEventType(enquiry.eventType) ? enquiry.eventType : null,
    date: enquiry.date ?? '',
    guests: enquiry.guests == null ? '' : String(enquiry.guests),
    where: enquiry.where ?? '',
    amount: enquiry.budget?.amount ?? '',
    currency: enquiry.budget?.currency ?? organisation.currency,
    foundVia: enquiry.foundVia,
    assignedTo: enquiry.assignedTo?.membershipId ?? null,
  };
}

function blankToNull(typed: string): string | null {
  return typed.trim() === '' ? null : typed.trim();
}

function fieldsOf(form: EnquiryForm) {
  const phone = form.phone.trim() === '' ? null : form.phone.trim();

  return {
    clientName: form.clientName.trim(),
    phoneNumber: phone,
    phoneCountryCode: phone == null ? null : form.country,
    email: blankToNull(form.email),
    bestWay: form.bestWay,
    eventType: form.eventType,
    date: form.date === '' ? null : form.date,
    guests: enquiryGuests(form.guests),
    where: blankToNull(form.where),
    budgetAmount: enquiryAmount(form.amount, form.currency),
    budgetCurrency: form.amount.trim() === '' ? null : form.currency,
    foundVia: form.foundVia,
  };
}

export function newEnquiryInput(form: EnquiryForm, assigns: boolean): NewEnquiryInput {
  return {
    ...fieldsOf(form),
    note: blankToNull(form.mind),
    assignedTo: assigns ? form.assignedTo : null,
  };
}

/** An edit sends only what changed, so a date gone by and left alone is never checked again. */
export function enquiryEditOf(form: EnquiryForm, was: EnquiryForm): EnquiryEdit {
  const now = fieldsOf(form);
  const before = fieldsOf(was);
  const changed: EnquiryEdit = {};
  const keys = Object.keys(now) as (keyof typeof now)[];

  for (const key of keys) {
    if (now[key] !== before[key]) Object.assign(changed, { [key]: now[key] });
  }
  // The number and its country travel together, as the API reads them.
  if ('phoneNumber' in changed || 'phoneCountryCode' in changed) {
    changed.phoneNumber = now.phoneNumber;
    changed.phoneCountryCode = now.phoneCountryCode;
  }
  if ('budgetAmount' in changed || 'budgetCurrency' in changed) {
    changed.budgetAmount = now.budgetAmount;
    changed.budgetCurrency = now.budgetCurrency;
  }

  return changed;
}

export type Refusals = Partial<Record<EnquiryField, string>>;

/** A refusal in the reader's words; the phone's too short and too long are the account's own. */
export function refusalWords(
  problem: EnquiryProblem,
  t: TFunction,
  country: string,
  countryName: (code: string) => string,
  currency: string,
): string {
  switch (problem.field) {
    case 'clientName':
      return problem.key === 'blank'
        ? t('enquiries.refusal.nameBlank')
        : t('enquiries.refusal.nameLong', { most: ENQUIRY_NAME_MOST });
    case 'phone':
      switch (problem.key) {
        case 'contactMissing':
          return t('enquiries.refusal.contactMissing');
        case 'tooShort':
          return t('verifyPhone.tooShort', { country: countryName(country) });
        case 'tooLong':
          return t('verifyPhone.tooLong', { country: countryName(country) });
        default:
          return t('enquiries.refusal.phoneInvalid', { country: countryName(country) });
      }
    case 'email':
      return t('enquiries.refusal.email');
    case 'mind':
      return t('enquiries.refusal.noteLong', { most: ENQUIRY_NOTE_MOST });
    case 'date':
      return t('enquiries.refusal.datePassed');
    case 'guests':
      return t('enquiries.refusal.guests', { most: ENQUIRY_GUESTS_MOST });
    case 'where':
      return t('enquiries.refusal.whereLong', { most: ENQUIRY_WHERE_MOST });
    case 'amount':
      return problem.key === 'low'
        ? t('enquiries.refusal.amountLow')
        : problem.places === 0
          ? t('enquiries.refusal.noDecimals', { currency })
          : t('enquiries.refusal.decimals', { currency, count: problem.places });
    case 'currency':
      return t('enquiries.refusal.currency');
  }
}

export function refusalsOf(
  problems: readonly EnquiryProblem[],
  words: (problem: EnquiryProblem) => string,
): Refusals {
  const found: Refusals = {};
  for (const problem of problems) found[problem.field] ??= words(problem);

  return found;
}

export function firstRefused(refusals: Refusals): EnquiryField | null {
  return ENQUIRY_FIELDS.find((field) => refusals[field] != null) ?? null;
}

/** A 422 from the API, each violation on the form field it names, in the server's own words. */
export function apiRefusals(error: unknown): Refusals | null {
  if (!(error instanceof ApiError) || error.status !== 422) return null;
  const found: Refusals = {};
  for (const violation of error.problem.violations ?? []) {
    const field = enquiryFieldOf(violation.propertyPath);
    if (field != null) found[field] ??= violation.message;
  }

  return Object.keys(found).length === 0 ? null : found;
}

export function sameClientWords(match: SameClientMatch | null, t: TFunction): string | null {
  if (match == null) return null;
  const by = match.by === 'phone' ? 'Phone' : 'Email';
  if (match.enquiry == null) return t(`enquiries.form.sameHidden${by}`);

  return match.enquiry.assignedTo == null
    ? t(`enquiries.form.sameSeen${by}NotAssigned`, { client: match.enquiry.clientName })
    : t(`enquiries.form.sameSeen${by}`, {
        client: match.enquiry.clientName,
        person: match.enquiry.assignedTo,
      });
}

/** What the same-client check sends for a field just left: only a phone the checks pass, or an email typed. */
export function sameClientAsked(
  form: Pick<EnquiryForm, 'phone' | 'country' | 'email'>,
  by: 'phone' | 'email',
): { phoneNumber: string | null; phoneCountryCode: string | null; email: string | null } | null {
  if (by === 'phone') {
    const e164 = enquiryPhone(form.phone, form.country);

    return e164 == null ? null : { phoneNumber: e164, phoneCountryCode: form.country, email: null };
  }

  return form.email.trim() === ''
    ? null
    : { phoneNumber: null, phoneCountryCode: null, email: form.email.trim() };
}

export function whatsAppUrl(e164: string): string {
  return `https://wa.me/${e164.replace(/^\+/u, '')}`;
}

export type DeleteAsking = 'confirm' | 'deleting' | 'failed' | 'offline' | 'race';

/** Won since the confirm opened, offline, or anything else, which changed nothing. */
export function deleteRefusal(error: unknown): 'race' | 'offline' | 'failed' {
  if (error instanceof ApiError && error.is('enquiry_has_event')) return 'race';

  return error instanceof ApiUnreachableError ? 'offline' : 'failed';
}

let deleted = false;

/** An enquiry's page tells the Enquiries it lands on that it deleted one. */
export function markEnquiryDeleted(): void {
  deleted = true;
}

export function takeEnquiryDeleted(): boolean {
  const taken = deleted;
  deleted = false;

  return taken;
}
