import { type Translate } from './eventWords.ts';
import { type MoneyLanguage, minorDigits, readAmount, typedAmount } from './money.ts';

/** sc-88's limits on what Mark paid sends, in characters. */
export const PAID_LIMITS = { reference: 100, reason: 200, description: 100 } as const;

export interface MarkDraft {
  amount: string;
  paidOn: string;
  reference: string;
}

export type MarkField = keyof MarkDraft;
export type MarkProblems = Partial<Record<MarkField, string>>;

export interface MoneyAt {
  language: MoneyLanguage;
  currency: string;
  today: string;
}

export const lengthOf = (typed: string): number => [...typed.trim()].length;

/** A typed amount as the API takes it, or null unless it is a number above 0 in the currency's minor unit. */
export function sentAmount(
  typed: string,
  language: MoneyLanguage,
  currency: string,
): string | null {
  const read = readAmount(typed, language, currency);

  return read == null || Number(read) <= 0 ? null : read;
}

export function amountProblem(t: Translate, language: MoneyLanguage, currency: string): string {
  const example = typedAmount(minorDigits(currency) === 0 ? '3500' : '3500.50', language, currency);

  return t('enterAmount', { example });
}

/** The amount scheduled, and today in the event's time zone. */
export function draftToMark(
  payment: { amount: string },
  language: MoneyLanguage,
  currency: string,
  today: string,
): MarkDraft {
  return { amount: typedAmount(payment.amount, language, currency), paidOn: today, reference: '' };
}

/** The checks before anything is sent, the same on the web and in the app: an amount above 0, a date paid no later than today, a reference within its limit. */
export function markProblems(t: Translate, draft: MarkDraft, at: MoneyAt): MarkProblems {
  const problems: MarkProblems = {};

  if (sentAmount(draft.amount, at.language, at.currency) == null)
    problems.amount = amountProblem(t, at.language, at.currency);
  if (draft.paidOn === '') problems.paidOn = t('datePaidBlank');
  else if (draft.paidOn > at.today) problems.paidOn = t('datePaidAhead');
  if (lengthOf(draft.reference) > PAID_LIMITS.reference)
    problems.reference = t('referenceTooLong', { count: PAID_LIMITS.reference });

  return problems;
}
