import { ApiError, type DuePayment } from '@soirely/api-client';
import { type MoneyLanguage, minorDigits, readAmount, typedAmount } from '@soirely/domain';
import type { TFunction } from 'i18next';

import { minorMoney } from './budgetView.ts';

export const REFERENCE_MAXIMUM = 100;

export type Refusal = 'paid' | 'cancelled' | 'currency' | 'future' | 'plan';

export interface MarkDraft {
  amount: string;
  paidOn: string;
  reference: string;
}

export interface MarkProblems {
  amount?: string;
  paidOn?: string;
  reference?: string;
}

export function draftOf(
  payment: DuePayment,
  language: MoneyLanguage,
  currency: string,
  today: string,
): MarkDraft {
  return { amount: typedAmount(payment.amount, language, currency), paidOn: today, reference: '' };
}

/** sc-88's checks before anything is sent: an amount above 0 at the currency's decimals, a date no later than today, a reference of 100 at most. */
export function markProblems(
  t: TFunction,
  draft: MarkDraft,
  { language, currency, today }: { language: MoneyLanguage; currency: string; today: string },
): MarkProblems {
  const problems: MarkProblems = {};
  const amount = sentAmount(draft.amount, language, currency);
  if (amount == null)
    problems.amount = t('eventBudget.mark.amountWrong', {
      example: typedAmount(minorDigits(currency) === 0 ? '3500' : '3500.50', language, currency),
    });
  if (draft.paidOn > today) problems.paidOn = t('eventBudget.mark.dateAhead');
  if ([...draft.reference.trim()].length > REFERENCE_MAXIMUM)
    problems.reference = t('eventBudget.mark.referenceLong', { count: REFERENCE_MAXIMUM });

  return problems;
}

export function sentAmount(
  typed: string,
  language: MoneyLanguage,
  currency: string,
): string | null {
  const read = readAmount(typed, language, currency);

  return read == null || Number(read) <= 0 ? null : read;
}

/** A different amount says by how much, and that nothing absorbs it (sc-88). */
export function differenceWords(
  t: TFunction,
  scheduled: string,
  typed: string | null,
  currency: string,
  locale: string,
): string | null {
  if (typed == null) return null;
  const digits = minorDigits(currency);
  const gap = Math.round((Number(typed) - Number(scheduled)) * 10 ** digits);
  if (gap === 0) return null;
  const amount = minorMoney(String(Math.abs(gap) / 10 ** digits), currency, locale);

  return t(gap > 0 ? 'eventBudget.mark.more' : 'eventBudget.mark.less', { amount });
}

/** A refusal no field can fix: the form gives way to it, with only Close. A date in the future is the server's too, in case the device's clock is ahead. */
export function refusalOf(error: unknown): Refusal | null {
  if (!(error instanceof ApiError)) return null;
  if (error.is('payment_already_paid')) return 'paid';
  if (error.is('payment_cancelled')) return 'cancelled';
  if (error.is('plan_required')) return 'plan';
  if (error.fieldErrors()['currency'] != null) return 'currency';
  if (error.violated('payment_date_in_future')) return 'future';

  return null;
}

/** Anything else keeps what was typed: the server's own words for a field, else the connection. */
export function failureWords(t: TFunction, error: unknown): string {
  const said =
    error instanceof ApiError ? Object.values(error.fieldErrors()).find((one) => one !== '') : null;

  return said ?? t('eventBudget.mark.failed');
}

export function refusalWords(
  t: TFunction,
  refusal: Refusal,
  error: unknown,
  currencyName: string,
): string {
  if (refusal === 'paid') {
    const detail = error instanceof ApiError ? error.problem.detail : null;

    return detail != null && detail !== '' ? detail : t('eventBudget.mark.alreadyPaidNoName');
  }
  if (refusal === 'cancelled') return t('eventBudget.mark.cancelled');
  if (refusal === 'currency')
    return t('eventBudget.mark.wrongCurrency', { currency: currencyName });
  if (refusal === 'future') return t('eventBudget.mark.dateAhead');

  return t('eventBudget.mark.noEntitlement');
}
