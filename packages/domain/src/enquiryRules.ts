import { emailProblem } from './forms.ts';
import { phoneE164, phoneLengthProblem } from './phone.ts';
import { CURRENCY_CODES } from './regions.ts';

/** What New enquiry and an enquiry's page check before they send (sc-31226). Each client words a refusal from its key; the server's `EnquiryRules` is the rule, and a field it refuses comes back as a 422 on the same field. */

export const ENQUIRY_NAME_MOST = 100;
export const ENQUIRY_NOTE_MOST = 5000;
export const ENQUIRY_WHERE_MOST = 200;
export const ENQUIRY_LOST_LINE_MOST = 200;
export const ENQUIRY_GUESTS_MOST = 100_000;

/** Code points of the text that will be saved, as the server counts them. */
export function enquiryLength(typed: string): number {
  return Array.from(typed.trim().normalize('NFC')).length;
}

export interface EnquiryTyped {
  clientName: string;
  country: string;
  phone: string;
  email: string;
  /** What they have in mind: New enquiry only. */
  mind: string;
  date: string;
  guests: string;
  where: string;
  amount: string;
  currency: string;
}

/** In the order focus takes them: the first refused field is the one focused. */
export const ENQUIRY_FIELDS = [
  'clientName',
  'phone',
  'email',
  'mind',
  'date',
  'guests',
  'where',
  'amount',
  'currency',
] as const;
export type EnquiryField = (typeof ENQUIRY_FIELDS)[number];

export type EnquiryProblem =
  | { field: 'clientName'; key: 'blank' | 'long' }
  | { field: 'phone'; key: 'contactMissing' | 'invalid' | 'tooShort' | 'tooLong' }
  | { field: 'email'; key: 'shape' }
  | { field: 'mind'; key: 'long' }
  | { field: 'date'; key: 'passed' }
  | { field: 'guests'; key: 'wrong' }
  | { field: 'where'; key: 'long' }
  | { field: 'amount'; key: 'low' }
  | { field: 'amount'; key: 'decimals'; places: number }
  | { field: 'currency'; key: 'notCode' };

const NOT_DIALLED = /[^\d\s().+-]/u;

/** E.164 for a phone the account's checks accept, fixed line or mobile; null with nothing typed or a number they refuse. */
export function enquiryPhone(typed: string, country: string): string | null {
  if (typed.trim() === '' || NOT_DIALLED.test(typed)) return null;
  if (phoneLengthProblem(typed, country) != null) return null;

  return phoneE164(typed, country);
}

function phoneProblem(typed: string, country: string): EnquiryProblem | null {
  if (typed.trim() === '') return null;
  if (NOT_DIALLED.test(typed)) return { field: 'phone', key: 'invalid' };
  const length = phoneLengthProblem(typed, country);
  if (length === 'tooShort' || length === 'tooLong') return { field: 'phone', key: length };

  return length != null || phoneE164(typed, country) == null
    ? { field: 'phone', key: 'invalid' }
    : null;
}

const NO_DECIMALS = new Set([
  'BIF',
  'CLP',
  'DJF',
  'GNF',
  'ISK',
  'JPY',
  'KMF',
  'KRW',
  'PYG',
  'RWF',
  'UGX',
  'UYI',
  'VND',
  'VUV',
  'XAF',
  'XOF',
  'XPF',
]);
const THREE_DECIMALS = new Set(['BHD', 'IQD', 'JOD', 'KWD', 'LYD', 'OMR', 'TND']);
const FOUR_DECIMALS = new Set(['CLF', 'UYW']);

/** ISO 4217's minor unit, which CLDR's display digits do not always follow (IQD, for one). */
export function minorUnits(currency: string): number {
  if (NO_DECIMALS.has(currency)) return 0;
  if (THREE_DECIMALS.has(currency)) return 3;

  return FOUR_DECIMALS.has(currency) ? 4 : 2;
}

function plainNumber(typed: string): string {
  return typed.trim().replace(/,(?=\d{3}(?:[,.]|$))/gu, '');
}

/** The amount as the API takes it, "30000" or "120.50"; null when blank or refused. */
export function enquiryAmount(typed: string, currency: string): string | null {
  const found = /^(\d+)(?:\.(\d+))?$/u.exec(plainNumber(typed));
  if (found == null || !CURRENCY_CODES.includes(currency)) return null;
  const [, whole = '0', fraction = ''] = found;
  if (fraction.length > minorUnits(currency) || !/[1-9]/u.test(whole + fraction)) return null;

  return fraction === '' ? String(Number(whole)) : `${Number(whole)}.${fraction}`;
}

function amountProblem(typed: string, currency: string): EnquiryProblem | null {
  if (typed.trim() === '') return null;
  if (!CURRENCY_CODES.includes(currency)) return { field: 'currency', key: 'notCode' };
  const plain = plainNumber(typed);
  const found = /^(\d+)(?:\.(\d+))?$/u.exec(plain);
  if (found == null || !/[1-9]/u.test(plain)) return { field: 'amount', key: 'low' };
  const places = minorUnits(currency);

  return (found[2] ?? '').length > places ? { field: 'amount', key: 'decimals', places } : null;
}

/** A whole number from 1 to 100,000; null when blank or refused. */
export function enquiryGuests(typed: string): number | null {
  const plain = typed.trim().replace(/,(?=\d{3}(?:,|$))/gu, '');
  if (!/^\d+$/u.test(plain)) return null;
  const count = Number(plain);

  return count >= 1 && count <= ENQUIRY_GUESTS_MOST ? count : null;
}

/** Today, YYYY-MM-DD, in the viewer's own zone: UTC while their account has none. */
export function enquiryToday(zone: string | null, now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: zone ?? 'UTC' }).format(now);
}

/**
 * Every refusal Save would meet, in focus order. Only a date set or changed is checked against
 * `today`, so an enquiry whose date has gone by still takes other edits.
 */
export function enquiryProblems(
  typed: EnquiryTyped,
  today: string,
  savedDate: string | null = null,
): EnquiryProblem[] {
  const found: (EnquiryProblem | null)[] = [];
  const name = typed.clientName.trim();
  found.push(
    name === ''
      ? { field: 'clientName', key: 'blank' }
      : enquiryLength(name) > ENQUIRY_NAME_MOST
        ? { field: 'clientName', key: 'long' }
        : null,
  );
  found.push(
    typed.phone.trim() === '' && typed.email.trim() === ''
      ? { field: 'phone', key: 'contactMissing' }
      : phoneProblem(typed.phone, typed.country),
  );
  found.push(
    typed.email.trim() !== '' && emailProblem(typed.email.trim()) != null
      ? { field: 'email', key: 'shape' }
      : null,
  );
  found.push(enquiryLength(typed.mind) > ENQUIRY_NOTE_MOST ? { field: 'mind', key: 'long' } : null);
  found.push(
    typed.date !== '' && typed.date !== savedDate && typed.date < today
      ? { field: 'date', key: 'passed' }
      : null,
  );
  found.push(
    typed.guests.trim() !== '' && enquiryGuests(typed.guests) == null
      ? { field: 'guests', key: 'wrong' }
      : null,
  );
  found.push(
    enquiryLength(typed.where) > ENQUIRY_WHERE_MOST ? { field: 'where', key: 'long' } : null,
  );
  found.push(amountProblem(typed.amount, typed.currency));

  return found.filter((problem): problem is EnquiryProblem => problem != null);
}

/** A note to add or edit: blank saves nothing, and a note keeps to a note's limit. */
export function enquiryNoteProblem(text: string): 'blank' | 'long' | null {
  if (text.trim() === '') return 'blank';

  return enquiryLength(text) > ENQUIRY_NOTE_MOST ? 'long' : null;
}

/** Close as lost's line: blank or only spaces is no line. */
export function enquiryLostLine(typed: string): string | null {
  return typed.trim() === '' ? null : typed.trim();
}

export function enquiryLostLineTooLong(typed: string): boolean {
  return enquiryLength(typed) > ENQUIRY_LOST_LINE_MOST;
}

/** The API's field for each of the form's: a 422's `propertyPath` lands on the form field it names. */
export function enquiryFieldOf(propertyPath: string): EnquiryField | null {
  switch (propertyPath) {
    case 'clientName':
      return 'clientName';
    case 'phoneNumber':
    case 'phoneCountryCode':
      return 'phone';
    case 'email':
      return 'email';
    case 'note':
    case 'text':
      return 'mind';
    case 'date':
      return 'date';
    case 'guests':
      return 'guests';
    case 'where':
      return 'where';
    case 'budgetAmount':
      return 'amount';
    case 'budgetCurrency':
      return 'currency';
    default:
      return null;
  }
}
