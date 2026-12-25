import { type Translate } from './eventWords.ts';
import { amountOfMinor, minorMoney, minorOf, wholeMoney } from './budgetLines.ts';

/** The shape `@soirely/api-client` reads as `CeilingHeld`: a ceiling, its state and the totals it is held against. */
export interface CeilingHeldInput {
  amount: string;
  state: 'within' | 'close' | 'over_if_all_come' | 'over' | 'not_compared';
  confirmed: string | null;
  potential: string | null;
}

/** The shape `@soirely/api-client` reads as `CeilingCrossing`, with the category already named. */
export interface CeilingCrossingInput {
  category: string | null;
  figure: 'settled' | 'if_all_come';
  total: string;
  ceiling: string;
}

/** The state's word, drawn beside its shape and never alone in colour (sc-90). */
export function ceilingStateWord(
  t: Translate,
  state: Exclude<CeilingHeldInput['state'], 'not_compared'>,
): string {
  return t(`ceiling.state.${state}`);
}

/** The sentence a state carries, naming settled or if everyone comes, in whole units (sc-90, Picked 7 Nov); a total that leaves out erased staff pay is held against nothing (sc-206777). */
export function ceilingSentence(
  t: Translate,
  held: CeilingHeldInput,
  currency: string,
  locale: string,
): string {
  if (held.state === 'not_compared' || held.confirmed == null || held.potential == null)
    return t('ceiling.sentence.notCompared');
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

/** The shape `@soirely/api-client` reads as `BudgetCeiling`; only the amounts the live line compares. */
export interface CeilingsInput {
  whole: { amount: string } | null;
  categories: readonly { category: string; amount: string }[];
}

/** The live line for ceilings set, changed or cleared elsewhere (sc-90, decided 8 Dec): it names no one; null when no ceiling moved. */
export function ceilingLiveWords(
  t: Translate,
  was: CeilingsInput,
  now: CeilingsInput,
  name: (category: string) => string,
  currency: string,
  locale: string,
): string | null {
  const amounts = (ceilings: CeilingsInput) =>
    new Map<string | null, number>([
      ...(ceilings.whole == null
        ? []
        : [[null, minorOf(ceilings.whole.amount, currency)] as const]),
      ...ceilings.categories.map((one) => [one.category, minorOf(one.amount, currency)] as const),
    ]);
  const before = amounts(was);
  const after = amounts(now);
  const moved = [...new Set([...before.keys(), ...after.keys()])].filter(
    (key) => before.get(key) !== after.get(key),
  );
  const [one] = moved;

  if (moved.length === 0 || one === undefined) return null;
  if (moved.length > 1)
    return t(after.size === 0 ? 'ceiling.live.cleared' : 'ceiling.live.changed');

  const minor = after.get(one);
  const subject = one == null ? 'whole' : 'category';
  const values = {
    category: one == null ? '' : name(one),
    amount:
      minor == null
        ? ''
        : (minor % minorOf('1', currency) === 0 ? wholeMoney : minorMoney)(
            amountOfMinor(minor, currency),
            currency,
            locale,
          ),
  };

  if (minor == null) return t(`ceiling.live.${subject}.cleared`, values);

  return t(`ceiling.live.${subject}.${before.has(one) ? 'changed' : 'set'}`, values);
}
