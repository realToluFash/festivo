import { type BudgetLine, type CostBasis, type EventBudget } from '@soirely/api-client';
import {
  type MoneyLanguage,
  type Translate,
  lineState,
  minorDigits,
  minorMoney,
  numberFormat,
  readAmount,
  readFigure,
  reasonWords,
  typedAmount,
  wholeMoney,
} from '@soirely/domain';
import type { TFunction } from 'i18next';

export {
  type LineState,
  amountOfMinor,
  lineState,
  minorMoney,
  minorOf,
  wholeMoney,
} from '@soirely/domain';

/** The web's `t` for the budget rules `@soirely/domain` holds, which name their words without the `budget.` before them. */
export function budgetWords(t: TFunction): Translate {
  return (key: string, values: Record<string, string | number> = {}) => t(`budget.${key}`, values);
}

export interface Pair {
  label: string;
  figure: string;
  sub: string;
}

/** The card's two per-head figures, Budget's on its card and Reports' on What it costs (sc-106). */
export function perHeadPairs(
  t: TFunction,
  budget: Pick<EventBudget, 'perHead' | 'currency'>,
  locale: string,
): Pair[] {
  const pair = (label: string, perHead: EventBudget['perHead']['confirmed']): Pair =>
    perHead.amount == null
      ? { label, figure: t('budget.noFigure'), sub: t('budget.nobodyYes') }
      : {
          label,
          figure: wholeMoney(perHead.amount, budget.currency, locale),
          sub: t('budget.coming', { count: perHead.heads }),
        };

  return [
    pair(t('budget.perHeadSettled'), budget.perHead.confirmed),
    pair(t('budget.perHeadIfAll'), budget.perHead.potential),
  ];
}

/** The card's figure and the sentence under it, both from the figures as printed: one figure says replies do not change it, two say which end is which (sc-149071). */
export function cardFigure(
  t: TFunction,
  budget: Pick<EventBudget, 'confirmed' | 'potential' | 'currency'>,
  locale: string,
): { figure: string; line: string } {
  const figure = wholeRange(t, budget, budget.currency, locale);
  const one = figure === wholeMoney(budget.confirmed, budget.currency, locale);

  return { figure, line: t(one ? 'payers.fixedShare' : 'budget.rangeLine') };
}

/** The card's ranges in whole units (sc-92, "Picked, 7 Nov"): one figure when both ends agree. */
export function wholeRange(
  t: TFunction,
  pair: Pick<EventBudget, 'confirmed' | 'potential'>,
  currency: string,
  locale: string,
): string {
  const low = wholeMoney(pair.confirmed, currency, locale);
  const high = wholeMoney(pair.potential, currency, locale);

  return low === high ? low : t('budget.range', { low, high });
}

export function currencySign(currency: string, locale: string): string {
  return (
    numberFormat(locale, { style: 'currency', currency })
      .formatToParts(0)
      .find((part) => part.type === 'currency')?.value ?? currency
  );
}

export type PriceProblem = 'blank' | 'number' | 'decimals';

/** sc-83's Form checks on a typed rate or amount: required, 0 or more, digits and the reader's marks only, and no more decimals than the currency has. */
export function priceProblem(
  typed: string,
  language: MoneyLanguage,
  currency: string,
): PriceProblem | null {
  const text = typed.trim();

  if (text === '') return 'blank';
  if (readAmount(text, language, currency) != null) return null;

  const figure = readFigure(text, language);

  return figure != null && figure.fraction.length > minorDigits(currency) ? 'decimals' : 'number';
}

export function priceProblemWords(
  t: TFunction,
  problem: PriceProblem,
  fixed: boolean,
  language: MoneyLanguage,
  currency: string,
): string {
  if (problem === 'blank') return t(fixed ? 'budget.amountBlank' : 'budget.rateBlank');
  if (problem === 'decimals')
    return t(fixed ? 'budget.amountDecimals' : 'budget.rateDecimals', {
      example: typedAmount(minorDigits(currency) === 0 ? '12' : '12.5', language, currency),
    });

  return t('budget.rateNumber');
}

export const WHAT_MAX = 100;
export const NOTE_MAX = 500;
/** How long a figure another tab changed stays washed: the length of `bt-wash` in budget.css. */
export const WASH_MS = 1600;

export const characters = (typed: string): number => [...typed.trim()].length;

export function basisLine(
  t: TFunction,
  budget: EventBudget,
  basis: CostBasis,
  locale: string,
): string {
  const quantity = budget.quantities[basis];
  const count = numberFormat(locale).format(quantity.count);

  if (basis === 'per_staff_hour') return t('budget.basisLine.per_staff_hour');
  if (basis === 'from_menu') return t('budget.basisLine.from_menu');
  if (basis === 'fixed') return t('budget.basisLine.fixed');
  if (quantity.count === 0) return reasonWords(budgetWords(t), quantity.reason);
  if (basis === 'per_head')
    return t('budget.basisLine.per_head', {
      quantity: count,
      ifAll: numberFormat(locale).format(budget.perHead.potential.heads),
    });

  return t(`budget.basisLine.${basis}`, { count: quantity.count, shown: count });
}

export function removedWords(t: TFunction, line: BudgetLine, locale: string): string {
  const state = lineState(line);

  if (state === 'notPriced') return t('budget.removedNotPriced', { name: line.label });
  if (state === 'nothingYet') return t('budget.removedNothingYet', { name: line.label });
  if (Number(line.cost.confirmed) === 0)
    return t('budget.removedCostNothing', { name: line.label });

  return t('budget.removed', {
    name: line.label,
    amount: wholeMoney(line.cost.confirmed, line.currency, locale),
  });
}

/** sc-164563: a per head rate in a sentence, with no minor unit when it has none (£48, £12.50). */
export function rateInSentence(rate: string, currency: string, locale: string): string {
  return Number.isInteger(Number(rate))
    ? wholeMoney(rate, currency, locale)
    : minorMoney(rate, currency, locale);
}

export function sentPrice(typed: string, language: MoneyLanguage, currency: string): string | null {
  return readAmount(typed, language, currency);
}
