import {
  type BudgetLine,
  type EventBudget,
  VENDOR_CATEGORIES,
  type VendorCategory,
} from '@soirely/api-client';
import {
  type MoneyLanguage,
  amountOfMinor,
  minorDigits,
  minorOf,
  readAmount,
  typedAmount,
} from '@soirely/domain';
import type { TFunction } from 'i18next';

import { currencySign, priceProblem } from './budgetArea.ts';

/** The ceiling form's fields (sc-90): Whole event, then sc-82's nine. */
export type CeilingKey = 'whole' | VendorCategory;
export const CEILING_KEYS: readonly CeilingKey[] = ['whole', ...VENDOR_CATEGORIES];

export type CeilingProblem = 'negative' | 'wrongCurrency' | 'decimals' | 'number';

function bare(typed: string, currency: string, locale: string): string {
  return typed.trim().replace(currencySign(currency, locale), '').replace(currency, '').trim();
}

/** sc-90's Form checks on one field: empty is no ceiling; 0 or more, the event's currency, no more decimals than it has. */
export function ceilingProblem(
  typed: string,
  language: MoneyLanguage,
  currency: string,
  locale: string,
): CeilingProblem | null {
  const text = bare(typed, currency, locale);

  if (typed.trim() === '') return null;
  if (/^[-−]/u.test(text)) return 'negative';
  if (/\p{Sc}|\b[A-Z]{3}\b/u.test(text)) return 'wrongCurrency';
  const found = priceProblem(text, language, currency);

  return found === 'decimals' ? 'decimals' : found == null ? null : 'number';
}

export function ceilingProblemWords(
  t: TFunction,
  problem: CeilingProblem,
  language: MoneyLanguage,
  currency: string,
): string {
  const example = typedAmount(
    minorDigits(currency) === 0 ? '20000' : '20000.5',
    language,
    currency,
  );

  if (problem === 'negative') return t('budget.ceiling.negative');
  if (problem === 'wrongCurrency') return t('budget.ceiling.wrongCurrency', { currency });
  if (problem === 'decimals') return t('budget.ceiling.decimals', { example });

  return t('budget.ceiling.number', { example });
}

/** What Save the ceiling sends for a field: the API's plain decimal, or empty to clear it. */
export function sentCeiling(
  typed: string,
  language: MoneyLanguage,
  currency: string,
  locale: string,
): string {
  return typed.trim() === ''
    ? ''
    : (readAmount(bare(typed, currency, locale), language, currency) ?? '');
}

export function startCeilings(
  budget: EventBudget,
  language: MoneyLanguage,
): Record<CeilingKey, string> {
  const typed = (amount: string) => typedAmount(amount, language, budget.currency);
  const values = Object.fromEntries(CEILING_KEYS.map((key) => [key, ''])) as Record<
    CeilingKey,
    string
  >;
  if (budget.ceiling.whole != null) values.whole = typed(budget.ceiling.whole.amount);
  for (const one of budget.ceiling.categories) values[one.category] = typed(one.amount);

  return values;
}

/** The ceilings as the minor unit, from the fields that pass, for the difference line as it is typed. */
export function typedMinors(
  values: Record<CeilingKey, string>,
  language: MoneyLanguage,
  currency: string,
  locale: string,
): { whole: number | null; categories: number[] } {
  const minor = (key: CeilingKey): number | null => {
    if (ceilingProblem(values[key], language, currency, locale) != null) return null;
    const sent = sentCeiling(values[key], language, currency, locale);

    return sent === '' ? null : minorOf(sent, currency);
  };

  return {
    whole: minor('whole'),
    categories: VENDOR_CATEGORIES.map(minor).filter((one): one is number => one != null),
  };
}

export interface RateCrossing {
  category: VendorCategory | null;
  settled: boolean;
  total: string;
  ceiling: string;
}

/** The rate-edit warning's rule (sc-90, decided 18 Oct): an upward edit only, a first price included (8 Dec); the event's ceiling first, settled before if all come. */
export function rateCrossing(
  budget: EventBudget,
  line: BudgetLine,
  rate: string,
): RateCrossing | null {
  if (line.cost == null) return null;
  const currency = budget.currency;
  const price = line.rate ?? line.amount;
  const priceNow = price == null ? 0 : minorOf(price, currency);
  if (minorOf(rate, currency) <= priceNow) return null;
  const confirmedNow = minorOf(line.cost.confirmed, currency);
  const potentialNow = minorOf(line.cost.potential, currency);
  const heads = line.basis === 'per_head' ? budget.perHead.potential.heads : line.quantity.count;
  const confirmedThen = minorOf(rate, currency) * line.quantity.count;
  const potentialThen = minorOf(rate, currency) * heads;
  const held = [
    budget.ceiling.whole == null ? null : { category: null, ...budget.ceiling.whole },
    budget.ceiling.categories.find((one) => one.category === line.category) ?? null,
  ];

  for (const one of held) {
    if (one?.confirmed == null || one.potential == null) continue;
    const limit = minorOf(one.amount, currency);
    const confirmed = minorOf(one.confirmed, currency) - confirmedNow + confirmedThen;
    const potential = minorOf(one.potential, currency) - potentialNow + potentialThen;
    const ceiling = one.amount;

    if (confirmedThen > confirmedNow && confirmed > limit)
      return {
        category: one.category,
        settled: true,
        total: amountOfMinor(confirmed, currency),
        ceiling,
      };
    if (potentialThen > potentialNow && potential > limit)
      return {
        category: one.category,
        settled: false,
        total: amountOfMinor(potential, currency),
        ceiling,
      };
  }

  return null;
}
