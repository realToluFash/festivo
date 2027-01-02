import type { EventBudget } from '@soirely/api-client';
import type { TFunction } from 'i18next';

import { fromMinor } from '../routes/app/events/payersArea.ts';
import type { CostRow, CostsTable } from '../routes/app/events/reportsCosts.ts';
import { type CostLine, CURRENCY, amounts, totals } from './budget.ts';
import { type DemoGroup, budgetAt } from './budgetSample.ts';

/** sc-215667's event: three invited, two coming, one still to reply. */
export const LONG_HEADS = { settled: 2, ifAll: 3 } as const;

export type LongCost = 'nine' | 'huge' | 'break' | 'small';
/** `staff`: `nine`, with a Staffing cost that was only staff pay since erased. */
export type TableCost = LongCost | 'staff';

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
/** What it costs with its table under the card (sc-220651). */
export const LONG_TABLE: Readonly<Record<string, TableCost>> = {
  ...named('costs_table'),
  costs_table_staff: 'staff',
};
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

const costOf = (table: TableCost): LongCost => (table === 'staff' ? 'nine' : table);

/** The Budget and Reports cards' figures as the API sends them, for the product's own words. */
export function longBudget(
  table: TableCost,
): Pick<EventBudget, 'confirmed' | 'potential' | 'currency' | 'perHead' | 'staffPayExcluded'> {
  const { settled, ifAll } = totals(LONG_LINES[costOf(table)]);

  return {
    confirmed: written(settled),
    potential: written(ifAll),
    currency: CURRENCY,
    staffPayExcluded: table === 'staff',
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

/** sc-220651's table: the venue quoted and paid at its fixed cost, except in the ordinary event, which has no quote. */
export function longTable(t: TFunction, table: TableCost): CostsTable {
  const cost = costOf(table);
  const lines = LONG_LINES[cost];
  const quoted = cost === 'small' ? null : written(amounts(lines[0] as CostLine).settled);

  const erased: CostRow = {
    key: 'staffing',
    name: t('vendors.categories.staffing'),
    line: null,
    planned: null,
    notCounted: true,
    notPriced: 0,
    unpriced: false,
    committed: null,
    paid: null,
    to: budgetAt('plan', { category: 'staffing' }),
  };
  const counted = lines.map((line): CostRow => {
    const vendor = line.category === 'venue' ? quoted : null;

    return {
      key: line.category,
      name: t(`vendors.categories.${line.category}`),
      line: null,
      planned: written(amounts(line).settled),
      notCounted: false,
      notPriced: 0,
      unpriced: false,
      committed: vendor,
      paid: vendor,
      to: budgetAt('plan', { category: line.category }),
    };
  });

  return {
    categories: table === 'staff' ? [...counted, erased] : counted,
    quotes: [],
    event: {
      planned: written(totals(lines).settled),
      excludes: table === 'staff',
      notPriced: 0,
      committed: quoted ?? written(0),
      paid: quoted ?? written(0),
    },
  };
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

export const TABLE_PAGES: readonly DemoGroup[] = [
  {
    name: 'The costs table keeps its amounts and headings whole (sc-220651), at 320, 1024 and 1440 px, in the language the web is in',
    states: [
      {
        to: longCostsAt('costs_table'),
        name: 'Venue 108,449,999, planned, committed and paid, and Catering 190,000 (costs_table)',
      },
      {
        to: longCostsAt('costs_table_huge'),
        name: 'Venue 999,999,999,999, one line at 320 px (costs_table_huge)',
      },
      {
        to: longCostsAt('costs_table_break'),
        name: 'The event’s 1,000,000,189,999, whole or broken between groups of digits at 320 px (costs_table_break)',
      },
      {
        to: longCostsAt('costs_table_small'),
        name: 'Venue 1,234 and no quote, columns as before at a desk (costs_table_small)',
      },
      {
        to: longCostsAt('costs_table_staff'),
        name: 'Staff pay since erased: Staffing reads Not counted, and the event’s Planned excludes it (costs_table_staff)',
      },
    ],
  },
];
