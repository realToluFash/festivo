import { type StaffHeadline, asStaffHeadline } from './staffRates.ts';
import { VENDOR_CATEGORIES, type VendorCategory } from './vendors.ts';

/** What a line's rate is multiplied by (sc-83), in the order Add a cost offers them. */
export const COST_BASES = [
  'per_head',
  'per_table',
  'per_staff_hour',
  'per_day',
  'fixed',
  'from_menu',
] as const;
export type CostBasis = (typeof COST_BASES)[number];

export type QuantitySource = 'accepted' | 'seating_tables' | 'staff_hours' | 'event_days' | 'fixed';

/** How many of a basis the event has, where that came from, and why it is 0 when its source has nothing yet. */
export interface BudgetQuantity {
  count: number;
  source: QuantitySource;
  reason: string | null;
}

/** Amounts are the API's decimal strings in the event's currency ("68.00"); a line's price is `rate`, or `amount` on a fixed line, and neither on staff time. */
export interface BudgetLine {
  id: string;
  label: string;
  category: VendorCategory;
  basis: CostBasis;
  rate: string | null;
  amount: string | null;
  currency: string;
  note: string | null;
  notPriced: boolean;
  quantity: BudgetQuantity;
  /** Null once the staff pay it was made of was erased (`erased`, sc-206777): never 0. */
  cost: { confirmed: string; potential: string } | null;
  erased?: boolean;
}

export interface BudgetPerHead {
  amount: string | null;
  heads: number;
}

/** Where a total stands against its ceiling (sc-90, "Which state"), worked out by the API so every surface agrees. */
export const CEILING_STATES = [
  'within',
  'close',
  'over_if_all_come',
  'over',
  'not_compared',
] as const;
export type CeilingState = (typeof CEILING_STATES)[number];

/** The states that hold a ceiling against figures; `not_compared` has none, because staff pay it covered was erased (sc-206777). */
export type ComparedState = Exclude<CeilingState, 'not_compared'>;

/** A ceiling with its state and the totals it is held against, as decimal strings in the event's currency. */
export interface CeilingHeld {
  amount: string;
  state: CeilingState;
  confirmed: string | null;
  potential: string | null;
}

export interface CategoryCeiling extends CeilingHeld {
  category: VendorCategory;
}

/** The organiser's own ceilings (sc-90): none for the whole event when `whole` is null, and only the categories that have one, in sc-82's order. */
export interface BudgetCeiling {
  whole: CeilingHeld | null;
  categories: CategoryCeiling[];
}

/** What Save the ceiling sends: each field as typed, an empty one clearing its ceiling. */
export interface BudgetCeilingTyped {
  whole: string;
  categories: Partial<Record<VendorCategory, string>>;
}

/** sc-84's range: never one figure, per head null with nobody to divide by. Both ends are null when all of it was staff pay since erased (sc-206777). */
export interface EventBudget {
  currency: string;
  staffingErased?: boolean;
  /** Its figures leave out erased staff pay. */
  staffPayExcluded?: boolean;
  confirmed: string | null;
  potential: string | null;
  perHead: { confirmed: BudgetPerHead; potential: BudgetPerHead };
  notPriced: number;
  quantities: Record<CostBasis, BudgetQuantity>;
  lines: BudgetLine[];
  /** Staff rates' headline (sc-101): the staff-time line's amount and the hours behind it. */
  staff: StaffHeadline | null;
  ceiling: BudgetCeiling;
  /** What a From the menu line costs (sc-163895), as counts and never names, whether or not the budget has one. */
  menu: BudgetMenu;
}

/** A dish or variant on a course's table; a dish with variants is a head row with no guests of its own, and a null cost is unpriced. */
export interface BudgetMenuRow {
  id: string;
  kind: 'dish' | 'variant';
  name: string;
  dish: string | null;
  dishId: string;
  guests: number | null;
  cost: string | null;
  subtotal: string | null;
}

/** Guests costed at the course's average; `subtotal` is null where the course has no average. */
export interface BudgetMenuAtAverage {
  guests: number;
  subtotal: string | null;
}

export interface BudgetMenuCourse {
  id: string;
  name: string;
  /** To the minor unit; null when a dish's cost is missing (`missing`) or no dish is for everyone. */
  average: string | null;
  missing: string[];
  noneForEveryone: boolean;
  rows: BudgetMenuRow[];
  kitchen: BudgetMenuAtAverage;
  skipped: number;
  notChosen: BudgetMenuAtAverage;
  needsHost: BudgetMenuAtAverage;
  menuChanged: BudgetMenuAtAverage;
  notNamed: BudgetMenuAtAverage;
  subtotal: string;
}

export interface BudgetMenu {
  hasMenu: boolean;
  confirmed: string;
  potential: string;
  /** See picks' header: picks in of the room. */
  answered: number;
  room: number;
  courses: BudgetMenuCourse[];
  /** Each guest once, however many courses it applies to. */
  atAverage: { notChosen: number; needsHost: number; menuChanged: number; notNamed: number };
  notCounted: {
    dishes: { id: string; name: string; dishId: string; guests: number }[];
    courses: { id: string; name: string; guests: number; noneForEveryone: boolean }[];
    waiting: number;
  };
}

/** What Add a cost and a rate's change send: the API trims and checks each field (sc-83's Form checks). */
export interface BudgetLineTyped {
  label: string;
  category: string;
  basis: string;
  rate?: string;
  amount?: string;
  currency?: string;
  note?: string;
}

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value != null ? (value as Record<string, unknown>) : {};

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

const textOrNull = (value: unknown): string | null => (typeof value === 'string' ? value : null);

const whole = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0;

const SOURCES: readonly QuantitySource[] = [
  'accepted',
  'seating_tables',
  'staff_hours',
  'event_days',
  'fixed',
];

function asQuantity(value: unknown): BudgetQuantity {
  const one = record(value);
  const source = SOURCES.find((each) => each === one.source) ?? 'fixed';

  return { count: whole(one.count), source, reason: textOrNull(one.reason) };
}

export function asCostBasis(value: unknown): CostBasis | null {
  return COST_BASES.find((one) => one === value) ?? null;
}

export function asBudgetLine(value: unknown): BudgetLine | null {
  const one = record(value);
  const category = VENDOR_CATEGORIES.find((each) => each === one.category);
  const basis = asCostBasis(one.basis);
  if (typeof one.id !== 'string' || category == null || basis == null) return null;
  const cost = record(one.cost);

  return {
    id: one.id,
    label: text(one.label),
    category,
    basis,
    rate: textOrNull(one.rate),
    amount: textOrNull(one.amount),
    currency: text(one.currency),
    note: textOrNull(one.note),
    notPriced: one.notPriced === true,
    quantity: asQuantity(one.quantity),
    cost:
      one.erased === true
        ? null
        : { confirmed: text(cost.confirmed) || '0', potential: text(cost.potential) || '0' },
    erased: one.erased === true,
  };
}

function asCeilingHeld(value: unknown): CeilingHeld | null {
  const one = record(value);
  const state = CEILING_STATES.find((each) => each === one.state);
  if (typeof one.amount !== 'string' || state == null) return null;

  return {
    amount: one.amount,
    state,
    confirmed: textOrNull(one.confirmed),
    potential: textOrNull(one.potential),
  };
}

export function asBudgetCeiling(value: unknown): BudgetCeiling {
  const body = record(value);
  const categories = (Array.isArray(body.categories) ? body.categories : []).flatMap(
    (raw): CategoryCeiling[] => {
      const held = asCeilingHeld(raw);
      const category = VENDOR_CATEGORIES.find((each) => each === record(raw).category);

      return held == null || category == null ? [] : [{ ...held, category }];
    },
  );

  return { whole: asCeilingHeld(body.whole), categories };
}

const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

function asAtAverage(value: unknown): BudgetMenuAtAverage {
  const one = record(value);

  return { guests: whole(one.guests), subtotal: textOrNull(one.subtotal) };
}

function asMenuRow(value: unknown): BudgetMenuRow {
  const one = record(value);

  return {
    id: text(one.id),
    kind: one.kind === 'variant' ? 'variant' : 'dish',
    name: text(one.name),
    dish: textOrNull(one.dish),
    dishId: text(one.dishId),
    guests: typeof one.guests === 'number' ? one.guests : null,
    cost: textOrNull(one.cost),
    subtotal: textOrNull(one.subtotal),
  };
}

export function asBudgetMenu(value: unknown): BudgetMenu {
  const body = record(value);
  const atAverage = record(body.atAverage);
  const notCounted = record(body.notCounted);

  return {
    hasMenu: body.hasMenu === true,
    confirmed: text(body.confirmed) || '0',
    potential: text(body.potential) || '0',
    answered: whole(body.answered),
    room: whole(body.room),
    courses: list(body.courses).map((raw) => {
      const one = record(raw);

      return {
        id: text(one.id),
        name: text(one.name),
        average: textOrNull(one.average),
        missing: list(one.missing).map(text),
        noneForEveryone: one.noneForEveryone === true,
        rows: list(one.rows).map(asMenuRow),
        kitchen: asAtAverage(one.kitchen),
        skipped: whole(one.skipped),
        notChosen: asAtAverage(one.notChosen),
        needsHost: asAtAverage(one.needsHost),
        menuChanged: asAtAverage(one.menuChanged),
        notNamed: asAtAverage(one.notNamed),
        subtotal: text(one.subtotal) || '0',
      };
    }),
    atAverage: {
      notChosen: whole(atAverage.notChosen),
      needsHost: whole(atAverage.needsHost),
      menuChanged: whole(atAverage.menuChanged),
      notNamed: whole(atAverage.notNamed),
    },
    notCounted: {
      dishes: list(notCounted.dishes).map((raw) => {
        const one = record(raw);

        return {
          id: text(one.id),
          name: text(one.name),
          dishId: text(one.dishId),
          guests: whole(one.guests),
        };
      }),
      courses: list(notCounted.courses).map((raw) => {
        const one = record(raw);

        return {
          id: text(one.id),
          name: text(one.name),
          guests: whole(one.guests),
          noneForEveryone: one.noneForEveryone === true,
        };
      }),
      waiting: whole(notCounted.waiting),
    },
  };
}

function asPerHead(value: unknown): BudgetPerHead {
  const one = record(value);

  return { amount: textOrNull(one.amount), heads: whole(one.heads) };
}

export function asEventBudget(value: unknown): EventBudget {
  const body = record(value);
  const perHead = record(body.perHead);
  const quantities = record(body.quantities);

  return {
    currency: text(body.currency),
    staffingErased: body.staffingErased === true,
    staffPayExcluded: body.staffPayExcluded === true,
    confirmed: textOrNull(body.confirmed),
    potential: textOrNull(body.potential),
    perHead: { confirmed: asPerHead(perHead.confirmed), potential: asPerHead(perHead.potential) },
    notPriced: whole(body.notPriced),
    quantities: Object.fromEntries(
      COST_BASES.map((basis) => [basis, asQuantity(quantities[basis])]),
    ) as Record<CostBasis, BudgetQuantity>,
    lines: (Array.isArray(body.lines) ? body.lines : [])
      .map(asBudgetLine)
      .filter((line): line is BudgetLine => line != null),
    staff: body.staff == null ? null : asStaffHeadline(body.staff),
    ceiling: asBudgetCeiling(body.ceiling),
    menu: asBudgetMenu(body.menu),
  };
}

/** The line's price as typed, whichever field holds it. */
export function linePrice(line: Pick<BudgetLine, 'rate' | 'amount'>): string | null {
  return line.rate ?? line.amount;
}

/** What a decision costs (sc-86): the API's answer to `POST /api/events/{id}/budget/what-if`, both ends of the range moved. */

export type WhatIfChange = 'guests' | 'tables' | 'staff_hours' | 'days';

export interface Moved {
  from: string;
  to: string;
  delta: string;
}

export interface MovedLine {
  id: string;
  label: string;
  category: string;
  basis: string;
  quantity: {
    confirmed: { from: number; to: number };
    potential: { from: number; to: number };
    reason: string | null;
  };
  /** False for a line with no price yet: its cost is not known, never 0. */
  known: boolean;
  cost: { confirmed: Moved; potential: Moved } | null;
}

/** The ceiling a change would raise a total above (sc-90): the whole event's when `category` is null, settled before if all come. */
export interface CeilingCrossing {
  category: VendorCategory | null;
  figure: 'settled' | 'if_all_come';
  total: string;
  ceiling: string;
}

export interface WhatIf {
  currency: string;
  confirmed: Moved;
  potential: Moved;
  fullCostKnown: boolean;
  lines: MovedLine[];
  ceiling: CeilingCrossing | null;
}

function asCrossing(raw: unknown): CeilingCrossing | null {
  const one = record(raw);
  const category =
    one.category == null ? null : VENDOR_CATEGORIES.find((each) => each === one.category);
  const figure = one.figure === 'settled' || one.figure === 'if_all_come' ? one.figure : null;

  return category === undefined ||
    figure == null ||
    typeof one.total !== 'string' ||
    typeof one.ceiling !== 'string'
    ? null
    : { category, figure, total: one.total, ceiling: one.ceiling };
}

function asMoved(raw: unknown): Moved | null {
  const one = raw as Record<string, unknown> | null | undefined;

  return one != null &&
    typeof one.from === 'string' &&
    typeof one.to === 'string' &&
    typeof one.delta === 'string'
    ? { from: one.from, to: one.to, delta: one.delta }
    : null;
}

function asCount(raw: unknown): { from: number; to: number } | null {
  const one = raw as Record<string, unknown> | null | undefined;

  return one != null && typeof one.from === 'number' && typeof one.to === 'number'
    ? { from: one.from, to: one.to }
    : null;
}

function asMovedLine(raw: unknown): MovedLine | null {
  const line = raw as Record<string, unknown> | null | undefined;
  const quantity = line?.quantity as Record<string, unknown> | null | undefined;
  const cost = line?.cost as Record<string, unknown> | null | undefined;
  const confirmed = asCount(quantity?.confirmed);
  const potential = asCount(quantity?.potential);
  const costs =
    cost == null
      ? null
      : { confirmed: asMoved(cost.confirmed), potential: asMoved(cost.potential) };

  if (
    line == null ||
    typeof line.id !== 'string' ||
    typeof line.label !== 'string' ||
    typeof line.category !== 'string' ||
    typeof line.basis !== 'string' ||
    typeof line.known !== 'boolean' ||
    confirmed == null ||
    potential == null ||
    (quantity?.reason !== null && typeof quantity?.reason !== 'string') ||
    (costs != null && (costs.confirmed == null || costs.potential == null)) ||
    (costs == null) === line.known
  )
    return null;

  return {
    id: line.id,
    label: line.label,
    category: line.category,
    basis: line.basis,
    quantity: { confirmed, potential, reason: quantity.reason },
    known: line.known,
    cost: costs == null ? null : (costs as MovedLine['cost']),
  };
}

export function asWhatIf(raw: unknown): WhatIf | null {
  const body = raw as Record<string, unknown> | null | undefined;
  const confirmed = asMoved(body?.confirmed);
  const potential = asMoved(body?.potential);
  const lines = Array.isArray(body?.lines) ? body.lines.map(asMovedLine) : null;

  if (
    body == null ||
    typeof body.currency !== 'string' ||
    typeof body.fullCostKnown !== 'boolean' ||
    confirmed == null ||
    potential == null ||
    lines == null ||
    lines.some((line) => line == null)
  )
    return null;

  return {
    currency: body.currency,
    confirmed,
    potential,
    fullCostKnown: body.fullCostKnown,
    lines: lines as MovedLine[],
    ceiling: asCrossing(body.ceiling),
  };
}
