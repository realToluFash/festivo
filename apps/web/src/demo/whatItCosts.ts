import { fromMinor } from '../routes/app/events/payersArea.ts';
import type { CostRow as TableRow, CostsTable } from '../routes/app/events/reportsCosts.ts';
import { type EventQuote, type Payment, BUDGET_EVENT, CURRENCY, READER, whole } from './budget.ts';
import { type DemoGroup, budgetAt, viewerOf } from './budgetSample.ts';
import {
  type Pair,
  type PlanSample,
  AFTER,
  acrossRows,
  afterPairs,
  fourOf,
  isAcross,
  planRows,
  planningOf,
  sampleOf,
} from './plan.ts';

export const COSTS_STATES: readonly string[] = [
  'costs',
  'costs_one_category',
  'costs_unpriced',
  'costs_nobody_yes',
  'costs_after',
  'costs_unrecorded',
  'costs_without_vendors',
  'costs_empty',
];

export function reportsAt(state?: string, extra: Record<string, string> = {}): string {
  const query = new URLSearchParams({ area: 'reports', ...extra });
  if (state != null) query.set('state', state);

  return `/demo/events/${BUDGET_EVENT}?${query.toString()}`;
}

export const COSTS_PAGES: readonly DemoGroup[] = [
  {
    name: 'What it costs, on Reports (sc-106)',
    states: [
      {
        to: reportsAt('costs'),
        name: 'Before the event: the range, per head and the table, with a quote over three categories and one over no cost (costs)',
      },
      {
        to: reportsAt('costs_one_category'),
        name: 'Every quote wholly in one category: no quote rows (costs_one_category)',
      },
      {
        to: reportsAt('costs_unpriced'),
        name: 'A category with nothing priced: Transport reads Not priced, never £0 (costs_unpriced)',
      },
      {
        to: reportsAt('costs_nobody_yes'),
        name: 'Nobody has said yes: No figure yet, if all come keeps its figure (costs_nobody_yes)',
      },
      {
        to: reportsAt('costs_after'),
        name: 'After the event: per head of those who came (costs_after)',
      },
      {
        to: reportsAt('costs_unrecorded'),
        name: 'After the event, attendance not recorded (costs_unrecorded)',
      },
      {
        to: reportsAt('costs_without_vendors'),
        name: 'A plan without vendors: the range and per head only, no table (costs_without_vendors)',
      },
      { to: reportsAt('costs_empty'), name: 'No costs yet, with Open the budget (costs_empty)' },
      {
        to: reportsAt('costs', { as: 'kemi' }),
        name: 'Without budget.read: Reports’ coming panel, no card (as Kemi)',
      },
    ],
  },
];

export type CostsKind = 'before' | 'after' | 'unrecorded';

export interface CostsView {
  kind: CostsKind;
  vendors: boolean;
  empty: boolean;
  sample: PlanSample;
  plan: string;
}

const PLAN_STATE: Record<string, string> = {
  costs: 'plan_across',
  costs_one_category: 'plan',
  costs_unpriced: 'plan_unpriced',
  costs_nobody_yes: 'plan_zero_heads',
  costs_after: 'plan_after',
  costs_unrecorded: 'plan_unrecorded',
  costs_without_vendors: 'planning',
  costs_empty: 'plan_empty',
};

export function costsViewOf(state: string | null): CostsView {
  const known = state != null && COSTS_STATES.includes(state) ? state : 'costs';
  const plan = PLAN_STATE[known] ?? 'plan_across';
  const kind: CostsKind =
    known === 'costs_after' ? 'after' : known === 'costs_unrecorded' ? 'unrecorded' : 'before';

  const sample = sampleOf(plan);

  return {
    kind,
    vendors: known !== 'costs_without_vendors',
    empty: known === 'costs_empty',
    sample: kind === 'before' ? sample : { ...sample, payments: sample.payments.map(settled) },
    plan,
  };
}

/** After the event every payment still owed is marked paid, so Paid to vendors and the Paid column read the same. */
function settled(payment: Payment): Payment {
  return payment.paid != null || payment.cancelled != null
    ? payment
    : {
        ...payment,
        paid: { amount: payment.amount, on: payment.dueOn, by: READER, reference: '' },
      };
}

export function showsCard(as: string | null): boolean {
  return viewerOf(as).seesBudget;
}

/** One row of the table, each figure as Budget returns it: `null` is never drawn as 0. */
export interface CostRow {
  key: string;
  name: string;
  line: string | null;
  planned: number | null;
  notPriced: number;
  unpriced: boolean;
  /** `null`: no quote in this category, so Committed and Paid read Planned only. */
  committed: number | null;
  paid: number | null;
  to: string;
}

const VENDOR_PAGES = new Set(['v3', 'v4', 'v5', 'v6']);

const paidOf = (payments: readonly Payment[], vendorId: string): number =>
  payments
    .filter((one) => one.vendorId === vendorId && one.paid != null)
    .reduce((sum, one) => sum + (one.paid?.amount ?? 0), 0);

function quotesIn(sample: PlanSample, category: string): EventQuote[] {
  const { lines, quotes } = sample;

  return quotes.filter(
    (one) =>
      !isAcross(one, lines) &&
      lines.some((line) => one.lineIds.includes(line.id) && line.category === category),
  );
}

export function costRows(view: CostsView): CostRow[] {
  const { sample, plan } = view;
  const categories = planRows(sample).map((row): CostRow => {
    const inside = quotesIn(sample, row.category);

    return {
      key: row.category,
      name: row.name,
      line: null,
      planned: row.unpriced ? null : row.planned,
      notPriced: row.notPriced,
      unpriced: row.unpriced,
      committed: inside.length === 0 ? null : inside.reduce((sum, one) => sum + one.amount, 0),
      paid:
        inside.length === 0
          ? null
          : inside.reduce((sum, one) => sum + paidOf(sample.payments, one.vendorId), 0),
      to: budgetAt(plan, { category: row.category }),
    };
  });
  const across = acrossRows(sample).map((row): CostRow => {
    const quote = sample.quotes.find((one) => one.vendorId === row.vendorId);

    return {
      key: row.vendorId,
      name: row.vendor,
      line: row.categories,
      planned: row.unpriced ? null : row.planned,
      notPriced: row.notPriced,
      unpriced: row.unpriced,
      committed: quote?.amount ?? null,
      paid: paidOf(sample.payments, row.vendorId),
      to: VENDOR_PAGES.has(row.vendorId)
        ? budgetAt(undefined, { vendor: row.vendorId })
        : budgetAt(plan),
    };
  });

  return [...categories, ...across];
}

/** sc-89's event figures, read as they are, never the sum of the rows. */
export function eventRow(view: CostsView): Omit<CostRow, 'key' | 'name' | 'line' | 'to'> {
  const four = fourOf(view.sample);

  return {
    planned: four.planned,
    notPriced: four.notPriced,
    unpriced: false,
    committed: four.committed,
    paid: four.paid,
  };
}

const written = (minor: number): string => fromMinor(minor, CURRENCY);

/** The same rows and event figures in the product's own shape, for the table both samples share. */
export function tableOf(view: CostsView): CostsTable {
  const event = eventRow(view);
  const rows = costRows(view).map((row): TableRow => ({
    ...row,
    planned: row.planned == null ? null : written(row.planned),
    notCounted: false,
    committed: row.committed == null ? null : written(row.committed),
    paid: row.paid == null ? null : written(row.paid),
  }));

  return {
    categories: rows.filter((row) => row.line == null),
    quotes: rows.filter((row) => row.line != null),
    event: {
      planned: event.planned == null ? null : written(event.planned),
      excludes: false,
      notPriced: event.notPriced,
      committed: written(event.committed ?? 0),
      paid: written(event.paid ?? 0),
    },
  };
}

/** Budget's line under each per head, as both clients' Budget build it (`budget.coming`). */
const comingOf = (count: number): string => `${count} coming`;

export function rangeOf(view: CostsView): {
  range: string;
  line: string;
  notPriced: number;
  pairs: Pair[];
} {
  const read = planningOf(view.sample);
  const { heads } = view.sample;
  const subs = [heads.coming === 0 ? null : heads.coming, heads.ifAllCome];
  const pairs = read.pairs.map((pair, at) => {
    const count = subs[at];

    return count == null ? pair : { ...pair, sub: comingOf(count) };
  });

  return { range: read.range, line: read.line, notPriced: read.notPriced, pairs };
}

export function afterOf(view: CostsView): Pair[] | null {
  if (!view.vendors || view.kind === 'before') return null;

  return afterPairs(view.sample, view.kind === 'after', {
    paidToVendors: fourOf(view.sample).paid,
    came: AFTER.came,
  });
}

export const money = (minor: number): string => whole(minor);
