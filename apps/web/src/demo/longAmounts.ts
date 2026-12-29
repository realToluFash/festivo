import type { EventBudget } from '@soirely/api-client';
import type { TFunction } from 'i18next';

import { fromMinor } from '../routes/app/events/payersArea.ts';
import { figureGroups } from '../routes/app/events/exactMoney.ts';
import { type CostLine, CURRENCY, amounts, totals } from './budget.ts';
import { type DemoGroup, budgetAt } from './budgetSample.ts';

/** sc-215667's event: three invited, two coming, one still to reply. */
export const LONG_HEADS = { settled: 2, ifAll: 3 } as const;

export type LongCost = 'nine' | 'huge' | 'break' | 'small';

const fixed = (rate: number): CostLine => ({
  id: 'room',
  name: 'Room hire',
  category: 'venue',
  basis: 'fixed',
  rate,
});

const DINNER: CostLine = {
  id: 'dinner',
  name: 'Dinner',
  category: 'catering',
  basis: 'perHead',
  rate: 9_500_000,
  heads: LONG_HEADS,
};

export const LONG_LINES: Readonly<Record<LongCost, readonly CostLine[]>> = {
  nine: [fixed(10_844_999_900), DINNER],
  huge: [fixed(99_999_999_999_900)],
  break: [fixed(99_999_999_999_900), DINNER],
  small: [fixed(123_400)],
};

const named = (first: string): Readonly<Record<string, LongCost>> => ({
  [first]: 'nine',
  [`${first}_huge`]: 'huge',
  [`${first}_break`]: 'break',
  [`${first}_small`]: 'small',
});

export const LONG_PAYERS = named('payers_long');
export const LONG_BUDGET = named('budget_long');
export const LONG_COSTS = named('costs_long');
/** A quote is one amount, never a range, so it has no state that breaks. */
export const LONG_QUOTE: Readonly<Record<string, LongCost>> = {
  quote_long: 'nine',
  quote_long_huge: 'huge',
  quote_long_small: 'small',
};

export const LONG_STATES: readonly string[] = [
  ...Object.keys(LONG_BUDGET),
  ...Object.keys(LONG_QUOTE),
];

const written = (minor: number): string => fromMinor(minor, CURRENCY);

/** The Budget and Reports cards' figures as the API sends them, for the product's own words. */
export function longBudget(
  cost: LongCost,
): Pick<EventBudget, 'confirmed' | 'potential' | 'currency' | 'perHead' | 'staffPayExcluded'> {
  const { settled, ifAll } = totals(LONG_LINES[cost]);

  return {
    confirmed: written(settled),
    potential: written(ifAll),
    currency: CURRENCY,
    perHead: {
      confirmed: {
        heads: LONG_HEADS.settled,
        amount: written(Math.round(settled / LONG_HEADS.settled)),
      },
      potential: { heads: LONG_HEADS.ifAll, amount: written(Math.round(ifAll / LONG_HEADS.ifAll)) },
    },
  };
}

/** The AC's quote is the settled end of the same event's costs; the other two are its fixed cost. */
export function longQuote(cost: LongCost): string {
  const lines = LONG_LINES[cost];

  return written(cost === 'nine' ? totals(lines).settled : amounts(lines[0] as CostLine).settled);
}

const LOW = '\u0001';
const HIGH = '\u0002';

/** A range in its two pieces, each amount with the joining word before it; anything else whole. */
export function piecesOf(t: TFunction, figure: string): string[] {
  const words = t('budget.range', { low: LOW, high: HIGH });
  const between = words.slice(words.indexOf(LOW) + 1, words.indexOf(HIGH));
  const at = figure.indexOf(between);

  return at < 0 ? [figure] : [figure.slice(0, at), figure.slice(at).trimStart()];
}

/** Where a piece may break when it is too wide even at the smallest size: after a group separator. */
export const partsOf = (piece: string): string[] => figureGroups(piece);

const BANDS = [12, 15, 18, 22, 30] as const;

/** The Design table's row for the longest piece; longAmounts.css has each row's widths. */
export function bandOf(pieces: readonly string[]): string {
  const longest = Math.max(...pieces.map((piece) => [...piece].length));
  const band = BANDS.find((most) => longest <= most);

  return band == null ? 'is-over' : `is-${band}`;
}

export function longCostsAt(state: string): string {
  return budgetAt(state).replace('area=budget', 'area=reports');
}

export const LONG_PAGES: readonly DemoGroup[] = [
  {
    name: 'A long amount never splits from its currency (sc-215667), at 320, 1024 and 1440 px, in the language the web is in',
    states: [
      {
        to: budgetAt('payers_long'),
        name: 'Who is paying: 108,639,999 to 108,734,999, two lines (payers_long)',
      },
      {
        to: budgetAt('payers_long_huge'),
        name: 'Who is paying: 999,999,999,999, one line at 320 px (payers_long_huge)',
      },
      {
        to: budgetAt('payers_long_break'),
        name: 'Who is paying: a range from 1,000,000,189,999, broken between groups of digits at 320 px (payers_long_break)',
      },
      {
        to: budgetAt('payers_long_small'),
        name: 'Who is paying: 1,234, as before (payers_long_small)',
      },
      { to: budgetAt('budget_long'), name: 'This event will cost, the same range (budget_long)' },
      {
        to: budgetAt('budget_long_huge'),
        name: 'This event will cost: 999,999,999,999 (budget_long_huge)',
      },
      {
        to: budgetAt('budget_long_break'),
        name: 'This event will cost: the range that breaks at 320 px (budget_long_break)',
      },
      {
        to: budgetAt('budget_long_small'),
        name: 'This event will cost: 1,234, as before (budget_long_small)',
      },
      { to: longCostsAt('costs_long'), name: 'What it costs, the same range (costs_long)' },
      {
        to: longCostsAt('costs_long_huge'),
        name: 'What it costs: 999,999,999,999 (costs_long_huge)',
      },
      {
        to: longCostsAt('costs_long_break'),
        name: 'What it costs: the range that breaks at 320 px (costs_long_break)',
      },
      {
        to: longCostsAt('costs_long_small'),
        name: 'What it costs: 1,234, as before (costs_long_small)',
      },
      { to: budgetAt('quote_long'), name: 'Quoted: 108,639,999 (quote_long)' },
      { to: budgetAt('quote_long_huge'), name: 'Quoted: 999,999,999,999 (quote_long_huge)' },
      { to: budgetAt('quote_long_small'), name: 'Quoted: 1,234, as before (quote_long_small)' },
    ],
  },
];
