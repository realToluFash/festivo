import { whole } from '../budget/BudgetModel.ts';
import { W as BW, say as bsay } from '../budget/BudgetWords.ts';

export const COSTS_STATES = [
  'costs',
  'costs_unpriced',
  'costs_nobody_yes',
  'costs_after',
  'costs_unrecorded',
  'costs_without_vendors',
  'costs_empty',
] as const;
export type CostsState = (typeof COSTS_STATES)[number];

/** The ?state= Reports takes as its card's own; any other is left to the event page, so `state=now` keeps its clock. */
export function costsStateIn(value: string | undefined): CostsState | null {
  return COSTS_STATES.find((one) => one === value) ?? null;
}

export function costsStateOf(value: string | undefined): CostsState {
  return costsStateIn(value) ?? 'costs';
}

export interface CostRow {
  key: string;
  name: string;
  /** A quote row's categories, or Covers no budget line. */
  line: string | null;
  /** `null` with `unpriced`: Not priced; `null` on a quote row: Nothing planned. Never 0 for either. */
  planned: number | null;
  notPriced: number;
  unpriced: boolean;
  /** `null`: no quote in this category, so Committed and Paid read Planned only. */
  committed: number | null;
  paid: number | null;
}

export interface PerHead {
  settled: number | null;
  ifAll: number;
}

export interface AfterFigures {
  plannedPerHead: number;
  /** `null`: nobody was checked in at the door. */
  perHeadCame: number | null;
  perHeadSaidYes: number;
  paidToVendors: number;
}

export interface CostsRead {
  vendors: boolean;
  empty: boolean;
  range: { low: number; high: number; notPriced: number };
  perHead: PerHead;
  heads: { settled: number; ifAll: number; came: number };
  rows: readonly CostRow[];
  event: { planned: number; notPriced: number; committed: number; paid: number };
  after: AfterFigures | null;
}

/** The event's bold row, read by its name first, as the web's names it. */
export function eventRowLabel(name: string, total: CostsRead['event'], locale: string): string {
  return [
    name,
    `${BW.planned}: ${whole(total.planned, locale)}`,
    total.notPriced > 0 ? bsay.notPriced(total.notPriced) : null,
    `${BW.committed}: ${whole(total.committed, locale)}`,
    `${BW.paid}: ${whole(total.paid, locale)}`,
  ]
    .filter(Boolean)
    .join('. ');
}

const row = (
  key: string,
  name: string,
  planned: number | null,
  notPriced: number,
  committed: number | null,
  paid: number | null,
  line: string | null = null,
): CostRow => ({ key, name, line, planned, notPriced, unpriced: false, committed, paid });

const HEADS = { settled: 96, ifAll: 133, came: 91 };

const ONE_CATEGORY: readonly CostRow[] = [
  row('catering', 'Catering', 864000, 0, 900000, 0),
  row('venue', 'Venue', 630000, 0, 630000, 315000),
  row('flowers', 'Flowers', 85000, 1, 120000, 36000),
  row('photography', 'Photography', 240000, 0, 240000, 80000),
  row('music', 'Music', 90000, 0, null, null),
  row('transport', 'Transport', 64000, 1, null, null),
];

const BASE: CostsRead = {
  vendors: true,
  empty: false,
  range: { low: 1973000, high: 2306000, notPriced: 2 },
  perHead: { settled: 20552, ifAll: 17338 },
  heads: HEADS,
  rows: ONE_CATEGORY,
  event: { planned: 1973000, notPriced: 2, committed: 1890000, paid: 431000 },
  after: null,
};

const PAID_AFTER: Readonly<Record<string, number>> = {
  catering: 750000,
  venue: 630000,
  flowers: 120000,
  photography: 240000,
};

const AFTER: CostsRead = {
  ...BASE,
  rows: ONE_CATEGORY.map((one) =>
    one.committed == null ? one : { ...one, paid: PAID_AFTER[one.key] ?? one.paid },
  ),
  event: { ...BASE.event, paid: 1740000 },
  after: {
    plannedPerHead: 20552,
    perHeadCame: 19121,
    perHeadSaidYes: 18125,
    paidToVendors: 1740000,
  },
};

/** The two reads, sc-84's budget and sc-89's against plan, as the endpoints return them for the wedding: the web demo's sample. */
export function costsRead(state: CostsState): CostsRead {
  switch (state) {
    case 'costs':
      return {
        ...BASE,
        range: { low: 2093000, high: 2426000, notPriced: 3 },
        perHead: { settled: 21802, ifAll: 18241 },
        rows: [
          ...ONE_CATEGORY.filter((one) => one.key !== 'catering'),
          row('glow', 'Glow Lighting', null, 0, 150000, 50000, 'Covers no budget line'),
          row('savour', 'Savour Kitchen', 984000, 1, 900000, 0, 'Catering · Staffing · Hire'),
        ],
        event: { planned: 2093000, notPriced: 3, committed: 2040000, paid: 481000 },
      };
    case 'costs_unpriced':
      return {
        ...BASE,
        range: { low: 1909000, high: 2242000, notPriced: 3 },
        perHead: { settled: 19885, ifAll: 16857 },
        rows: ONE_CATEGORY.map((one) =>
          one.key === 'transport' ? { ...one, planned: null, notPriced: 2, unpriced: true } : one,
        ),
        event: { ...BASE.event, planned: 1909000, notPriced: 3 },
      };
    case 'costs_nobody_yes':
      return {
        ...BASE,
        range: { low: 1109000, high: 2306000, notPriced: 2 },
        perHead: { settled: null, ifAll: 17338 },
        heads: { ...HEADS, settled: 0 },
        rows: ONE_CATEGORY.map((one) => (one.key === 'catering' ? { ...one, planned: 0 } : one)),
        event: { ...BASE.event, planned: 1109000 },
      };
    case 'costs_after':
      return AFTER;
    case 'costs_unrecorded':
      return { ...AFTER, after: AFTER.after && { ...AFTER.after, perHeadCame: null } };
    case 'costs_without_vendors':
      return { ...BASE, vendors: false, rows: [] };
    case 'costs_empty':
      return { ...BASE, empty: true, rows: [] };
  }
}

const BOARDS: Record<CostsState, readonly [string, string]> = {
  costs: [
    'before the event',
    'Range, per head, the table; a quote over three categories, one over none',
  ],
  costs_unpriced: ['a category not priced', 'Transport reads Not priced, never £0'],
  costs_nobody_yes: [
    'nobody has said yes',
    'Per head, settled: No figure yet; if all come keeps its figure',
  ],
  costs_after: ['after the event', 'Per head of the 91 who came, beside the 96 who said yes'],
  costs_unrecorded: ['attendance not recorded', 'No cost per head of those who came'],
  costs_without_vendors: ['without vendors', 'The range and per head only: no table, no padlock'],
  costs_empty: ['no costs yet', 'No range, no £0, and Open the budget'],
};

export const COSTS_BOARDS = [
  ...COSTS_STATES.map((state) => ({
    state,
    title: `Reports · What it costs · ${BOARDS[state][0]}`,
    what: `${BOARDS[state][1]}. Tablet landscape only: the phone and tablet portrait keep the coming panel`,
    href: `/demo/events/evt-wed-4?area=reports&state=${state}`,
  })),
  {
    state: 'costs' as const,
    title: 'Reports · What it costs · no budget.read (as kemi)',
    what: 'Can edit: the coming panel, no card',
    href: '/demo/events/evt-wed-4?area=reports&state=costs&as=kemi',
  },
];
