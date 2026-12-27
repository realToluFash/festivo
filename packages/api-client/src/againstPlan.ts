import { type BudgetLine, type EventBudget, asBudgetLine, asEventBudget } from './budget.ts';
import { VENDOR_CATEGORIES, type VendorCategory } from './vendors.ts';

/** A cost as Against plan lists it: its planned figure only, never a share of a quote's (sc-89). */
export type AgainstPlanLine = Omit<BudgetLine, 'cost'> & { planned: string | null };

/** Planned, committed, paid and still to pay: three different numbers and a fourth, never one "actual". */
export interface AgainstPlanFigures {
  /** Null when all of it was staff pay since erased (sc-206777). */
  planned: string | null;
  staffPayExcluded?: boolean;
  committed: string;
  paid: string;
  outstanding: string;
  notPriced: number;
  payments: { paid: number; outstanding: number };
}

/** Absent where the quote covers no cost or one not priced yet, never 0; a plan of 0 has no percent. */
export interface AgainstPlanVariance {
  amount: string;
  percent: string | null;
}

export interface AgainstPlanQuote extends AgainstPlanFigures {
  id: string;
  vendor: { id: string; name: string };
  categories: VendorCategory[];
  /** A quote over no cost has nothing planned against it, and no variance. */
  coversNoCost: boolean;
  variance: AgainstPlanVariance | null;
  lines: AgainstPlanLine[];
}

export interface AgainstPlanCategory extends AgainstPlanFigures {
  category: VendorCategory;
  quotes: AgainstPlanQuote[];
  lines: AgainstPlanLine[];
}

/** After the event: a per head with nobody to divide by is null, never 0. */
export interface AgainstPlanAfter {
  paid: string;
  attended: number;
  accepted: number;
  perHead: { attended: string | null; accepted: string | null; planned: string | null };
}

export interface AgainstPlanComparison extends AgainstPlanFigures {
  entitled: true;
  currency: string;
  categories: AgainstPlanCategory[];
  across: AgainstPlanQuote[];
  after: AgainstPlanAfter | null;
}

/** Without `vendors`: sc-84's range, cost per head and lines, and no comparison figure. */
export type AgainstPlanPlanning = Pick<
  EventBudget,
  'currency' | 'confirmed' | 'potential' | 'perHead' | 'notPriced' | 'lines'
> & { entitled: false; staffPayExcluded: boolean };

export type AgainstPlan = AgainstPlanComparison | AgainstPlanPlanning;

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value != null ? (value as Record<string, unknown>) : {};

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

const textOrNull = (value: unknown): string | null => (typeof value === 'string' ? value : null);

const whole = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0;

const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

function asPlannedLine(value: unknown): AgainstPlanLine | null {
  const line = asBudgetLine({ ...record(value), cost: {} });
  if (line == null) return null;
  const { cost: _cost, ...rest } = line;

  return { ...rest, planned: line.erased === true ? null : text(record(value).planned) || '0' };
}

const plannedLines = (value: unknown): AgainstPlanLine[] =>
  list(value)
    .map(asPlannedLine)
    .filter((line): line is AgainstPlanLine => line != null);

function asFigures(value: unknown): AgainstPlanFigures {
  const one = record(value);
  const payments = record(one.payments);

  return {
    planned: one.staffPayExcluded === true ? textOrNull(one.planned) : text(one.planned) || '0',
    staffPayExcluded: one.staffPayExcluded === true,
    committed: text(one.committed) || '0',
    paid: text(one.paid) || '0',
    outstanding: text(one.outstanding) || '0',
    notPriced: whole(one.notPriced),
    payments: { paid: whole(payments.paid), outstanding: whole(payments.outstanding) },
  };
}

const asCategory = (value: unknown): VendorCategory | null =>
  VENDOR_CATEGORIES.find((each) => each === value) ?? null;

function asQuote(value: unknown): AgainstPlanQuote | null {
  const one = record(value);
  const vendor = record(one.vendor);
  const variance = one.variance == null ? null : record(one.variance);
  if (typeof one.id !== 'string') return null;

  return {
    ...asFigures(one),
    id: one.id,
    vendor: { id: text(vendor.id), name: text(vendor.name) },
    categories: list(one.categories)
      .map(asCategory)
      .filter((each): each is VendorCategory => each != null),
    coversNoCost: one.planned == null && one.staffPayExcluded !== true,
    variance:
      variance == null
        ? null
        : { amount: text(variance.amount) || '0', percent: textOrNull(variance.percent) },
    lines: plannedLines(one.lines),
  };
}

const quotes = (value: unknown): AgainstPlanQuote[] =>
  list(value)
    .map(asQuote)
    .filter((quote): quote is AgainstPlanQuote => quote != null);

function asAfter(value: unknown): AgainstPlanAfter | null {
  if (value == null) return null;
  const one = record(value);
  const perHead = record(one.perHead);

  return {
    paid: text(one.paid) || '0',
    attended: whole(one.attended),
    accepted: whole(one.accepted),
    perHead: {
      attended: textOrNull(perHead.attended),
      accepted: textOrNull(perHead.accepted),
      planned: textOrNull(perHead.planned),
    },
  };
}

export function asAgainstPlan(value: unknown): AgainstPlan {
  const body = record(value);
  const currency = text(body.currency);

  if (body.entitled !== true) {
    const { confirmed, potential, perHead, notPriced, staffPayExcluded, lines } =
      asEventBudget(body);

    return {
      entitled: false,
      currency,
      confirmed,
      potential,
      perHead,
      notPriced,
      staffPayExcluded: staffPayExcluded === true,
      lines,
    };
  }

  return {
    ...asFigures(body),
    entitled: true,
    currency,
    categories: list(body.categories).flatMap((raw) => {
      const one = record(raw);
      const category = asCategory(one.category);

      return category == null
        ? []
        : [
            {
              ...asFigures(one),
              category,
              quotes: quotes(one.quotes),
              lines: plannedLines(one.lines),
            },
          ];
    }),
    across: quotes(body.across),
    after: asAfter(body.after),
  };
}
