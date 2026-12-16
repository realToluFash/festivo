import { ApiError } from '@soirely/api-client';
import {
  type PaymentRefusal,
  type Translate,
  minorDigits,
  minorMoney,
  paymentRefusal,
} from '@soirely/domain';
import type { TFunction } from 'i18next';

/** The app's `t` for the Mark paid checks `@soirely/domain` holds, which name their words without the `eventBudget.mark.` before them. */
export function markWords(t: TFunction): Translate {
  return (key: string, values: Record<string, string | number> = {}) =>
    t(`eventBudget.mark.${key}`, values);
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

/** Anything else keeps what was typed: the server's own words for a field, else the connection. */
export function failureWords(t: TFunction, error: unknown): string {
  const said =
    error instanceof ApiError ? Object.values(error.fieldErrors()).find((one) => one !== '') : null;

  return said ?? t('eventBudget.mark.failed');
}

export function refusalWords(
  t: TFunction,
  refusal: PaymentRefusal,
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

  return t('eventBudget.mark.noEntitlement');
}

/** An Undo that did not go through says so on its row, which keeps its Undo; a quiet failure reads as if it worked. */
export function undoFailure(t: TFunction, error: unknown, currencyName: string): string {
  const refusal = paymentRefusal(error instanceof ApiError ? error : null);

  return refusal == null ? failureWords(t, error) : refusalWords(t, refusal, error, currencyName);
}
