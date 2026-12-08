import { type Translate } from './eventWords.ts';
import { amountOfMinor, minorMoney, minorOf, wholeMoney } from './budgetLines.ts';

/** The shape `@soirely/api-client` reads as `CeilingHeld`: a ceiling, its state and the totals it is held against. */
export interface CeilingHeldInput {
  amount: string;
  state: 'within' | 'close' | 'over_if_all_come' | 'over';
  confirmed: string;
  potential: string;
}

/** The shape `@soirely/api-client` reads as `CeilingCrossing`, with the category already named. */
export interface CeilingCrossingInput {
  category: string | null;
  figure: 'settled' | 'if_all_come';
  total: string;
  ceiling: string;
}

/** The state's word, drawn beside its shape and never alone in colour (sc-90). */
export function ceilingStateWord(t: Translate, state: CeilingHeldInput['state']): string {
  return t(`ceiling.state.${state}`);
}

/** The sentence a state carries, naming settled or if everyone comes, in whole units (sc-90, Picked 7 Nov). */
export function ceilingSentence(
  t: Translate,
  held: CeilingHeldInput,
  currency: string,
  locale: string,
): string {
  const money = (amount: string) => wholeMoney(amount, currency, locale);
  const values = {
    settled: money(held.confirmed),
    ifAll: money(held.potential),
    ceiling: money(held.amount),
  };

  if (minorOf(held.potential, currency) === 0)
    return t(
      minorOf(held.amount, currency) === 0
        ? 'ceiling.sentence.nothingAllowed'
        : 'ceiling.sentence.nothingYet',
    );
  if (held.state === 'over') return t('ceiling.sentence.over', values);
  if (held.state === 'over_if_all_come') return t('ceiling.sentence.overIfAll', values);

  return t('ceiling.sentence.ifAll', values);
}

/** sc-90's difference line (decided 8 Nov): none when the sums agree; the minor unit only for a gap under one whole unit. */
export function ceilingDifference(
  t: Translate,
  wholeMinor: number | null,
  categoryMinors: readonly number[],
  currency: string,
  locale: string,
): string | null {
  if (wholeMinor == null || categoryMinors.length === 0) return null;
  const sum = categoryMinors.reduce((total, one) => total + one, 0);
  const gap = Math.abs(wholeMinor - sum);
  if (gap === 0) return null;
  const unit = minorOf('1', currency);
  const said = (minor: number) =>
    (gap < unit ? minorMoney : wholeMoney)(amountOfMinor(minor, currency), currency, locale);

  return t(sum < wholeMinor ? 'ceiling.difference.less' : 'ceiling.difference.more', {
    amount: said(sum),
    difference: said(gap),
  });
}

/** sc-86's answer's line when a change would take a total over a ceiling (#30719): which ceiling, then which figure. */
export function crossingWords(
  t: Translate,
  crossing: CeilingCrossingInput,
  currency: string,
  locale: string,
): [string, string] {
  const values = {
    amount: wholeMoney(crossing.total, currency, locale),
    ceiling: wholeMoney(crossing.ceiling, currency, locale),
  };

  return [
    crossing.category == null
      ? t('ceiling.crossing.event')
      : t('ceiling.crossing.category', { category: crossing.category }),
    t(crossing.figure === 'settled' ? 'ceiling.figure.settled' : 'ceiling.figure.ifAll', values),
  ];
}
