import {
  ApiError,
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
  enquiryAmount,
  enquiryFieldOf,
  enquiryGuests,
  enquiryPhone,
  isEventType,
  minorUnits,
  phoneFields,
} from '@soirely/domain';
import type { TFunction } from 'i18next';

/** Enquiries (sc-31226) as the app shows them: who sees the way in, what a row and the page say, and what the form sends. */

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

/** "Wedding · Saturday, Jun 12", the year shown only when it is not this one; No date yet when it has none. */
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

/** When a row last changed, as Events' rows say it: "5 minutes ago", "Yesterday", "2 weeks ago". */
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

/** When a note was written: minutes, hours, then days. */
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

/** Money in its own currency, its minor unit shown only when the amount has one. */
export function moneyWords(budget: { amount: string; currency: string }, locale: string): string {
  const digits = minorUnits(budget.currency);

  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: budget.currency,
    minimumFractionDigits: budget.amount.includes('.') ? digits : 0,
    maximumFractionDigits: digits,
  }).format(Number(budget.amount));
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

/** Everything the form holds: the checked text fields, and the choices that need no check. */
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

/** The enquiry's own values as Edit opens them; its notes stay in Notes. */
export function formOf(
  enquiry: Enquiry,
  organisation: { countryCode: string; currency: string },
): EnquiryForm {
  const phone = enquiry.phone == null ? null : phoneFields(enquiry.phone.number);

  return {
    clientName: enquiry.clientName,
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

/** New enquiry's body: What they have in mind as its first note, and who it is for only from someone who assigns. */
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
      return t(
        problem.key === 'blank' ? 'enquiries.refusal.nameBlank' : 'enquiries.refusal.nameLong',
      );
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
      return t('enquiries.refusal.noteLong');
    case 'date':
      return t('enquiries.refusal.datePassed');
    case 'guests':
      return t('enquiries.refusal.guests');
    case 'where':
      return t('enquiries.refusal.whereLong');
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

/** The same client, as the form says it under the field that matched; null when there is no match to say. */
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

/** WhatsApp's own link to a chat with the number, from its E.164 form. */
export function whatsAppUrl(e164: string): string {
  return `https://wa.me/${e164.replace(/^\+/u, '')}`;
}
