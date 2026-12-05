import {
  type BudgetLine,
  type EventBudget,
  type AgainstPlanAfter,
  type AgainstPlanCategory,
  type AgainstPlanComparison,
  type AgainstPlanQuote,
  type AgainstPlanLine,
} from '@soirely/api-client';
import { numberFormat } from '@soirely/domain';
import type { TFunction } from 'i18next';

import { categoriesOf, rowLine, wholeMoney } from './budgetArea.ts';

export interface Pair {
  label: string;
  figure: string;
  sub: string;
}

export type Fact = { words: string; notKnown?: boolean };

export interface CategoryRow {
  category: string;
  name: string;
  planned: string;
  facts: readonly Fact[];
  vendorId: string | null;
}

export interface PlanCost {
  id: string;
  name: string;
  line: string;
  budgetLine: BudgetLine;
}

export interface AcrossRow {
  id: string;
  vendorId: string;
  vendor: string;
  categories: string;
  planned: string | null;
  notPriced: number;
  figures: string;
  against: readonly Fact[];
  costs: readonly PlanCost[];
}

/** A planned line read as sc-84's line, so a cost's words are the Budget's own. */
export function asLine(line: AgainstPlanLine): BudgetLine {
  return { ...line, cost: { confirmed: line.planned, potential: line.planned } };
}

/** The card's four, in whole units: planned, committed, paid and still to pay, each its own figure. */
export function planPairs(t: TFunction, plan: AgainstPlanComparison, locale: string): Pair[] {
  const money = (amount: string) => wholeMoney(amount, plan.currency, locale);

  return [
    {
      label: t('againstPlan.planned'),
      figure: money(plan.planned),
      sub: plan.notPriced === 0 ? '' : t('budget.notPricedCount', { count: plan.notPriced }),
    },
    {
      label: t('againstPlan.committed'),
      figure: money(plan.committed),
      sub: t('againstPlan.quoted'),
    },
    {
      label: t('againstPlan.paid'),
      figure: money(plan.paid),
      sub: t('againstPlan.payments', { count: plan.payments.paid }),
    },
    {
      label: t('againstPlan.stillToPay'),
      figure: money(plan.outstanding),
      sub: t('againstPlan.scheduled', { count: plan.payments.outstanding }),
    },
  ];
}

/** After the event: a per head with nothing to divide by is left out, never 0 (pm, #25367). */
export function afterPairs(
  t: TFunction,
  after: AgainstPlanAfter,
  currency: string,
  locale: string,
): Pair[] {
  const money = (amount: string) => wholeMoney(amount, currency, locale);
  const { perHead } = after;

  return [
    perHead.planned == null
      ? {
          label: t('againstPlan.plannedPerHead'),
          figure: t('budget.noFigure'),
          sub: t('budget.nobodyYes'),
        }
      : {
          label: t('againstPlan.plannedPerHead'),
          figure: money(perHead.planned),
          sub: t('againstPlan.saidYes', { count: after.accepted }),
        },
    ...(perHead.attended == null
      ? []
      : [
          {
            label: t('againstPlan.paidPerHead'),
            figure: money(perHead.attended),
            sub: t('againstPlan.came', { count: after.attended }),
          },
        ]),
    ...(perHead.accepted == null
      ? []
      : [
          {
            label: t('againstPlan.perHeadSaidYes', { count: after.accepted }),
            figure: money(perHead.accepted),
            sub: t('againstPlan.paidToVendorsLower'),
          },
        ]),
    {
      label: t('againstPlan.paidToVendors'),
      figure: money(after.paid),
      sub: t('againstPlan.noVendorLeftOut'),
    },
  ];
}

/** Committed against the plan of the costs it covers: over and under in words, never by colour. */
export function varianceWords(
  t: TFunction,
  quote: AgainstPlanQuote,
  currency: string,
  locale: string,
): string | null {
  const { variance } = quote;
  if (variance == null) return null;
  const gap = Number(variance.amount);
  if (gap === 0) return t('againstPlan.matches');
  const amount = wholeMoney(String(Math.abs(gap)), currency, locale);
  const share =
    variance.percent == null
      ? null
      : numberFormat(locale, {
          style: 'percent',
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        }).format(Math.abs(Number(variance.percent)) / 100);

  if (gap > 0)
    return share == null
      ? t('againstPlan.overAlone', { amount })
      : t('againstPlan.over', { amount, share });

  return share == null
    ? t('againstPlan.underAlone', { amount })
    : t('againstPlan.under', { amount, share });
}

/** A quote's Against plan: the variance only where it covers a cost and every one is priced. */
export function againstFacts(
  t: TFunction,
  quote: AgainstPlanQuote,
  currency: string,
  locale: string,
): Fact[] {
  if (quote.coversNoCost) return [{ words: t('againstPlan.nothingPlanned') }];
  if (quote.notPriced > 0)
    return [
      { words: t('againstPlan.notKnown'), notKnown: true },
      { words: t('budget.notPricedCount', { count: quote.notPriced }) },
    ];

  return [{ words: varianceWords(t, quote, currency, locale) ?? '' }];
}

function moneyFacts(
  t: TFunction,
  quote: AgainstPlanQuote,
  currency: string,
  locale: string,
): string[] {
  const money = (amount: string) => wholeMoney(amount, currency, locale);

  return [
    t('againstPlan.committedIs', { amount: money(quote.committed) }),
    t('againstPlan.paidIs', { amount: money(quote.paid) }),
    t('againstPlan.stillIs', { amount: money(quote.outstanding) }),
  ];
}

/** One row per category in sc-82's order, as the API returns them; a quote's figures are never split. */
export function categoryRows(
  t: TFunction,
  plan: AgainstPlanComparison,
  locale: string,
): CategoryRow[] {
  return plan.categories.map((row: AgainstPlanCategory) => {
    const base = {
      category: row.category,
      name: t(`vendors.categories.${row.category}`),
      planned: row.planned,
    };
    const loose = row.lines.filter((line) => line.notPriced).length;
    const count = loose === 0 ? [] : [{ words: t('budget.notPricedCount', { count: loose }) }];

    if (row.quotes.length === 0)
      return { ...base, vendorId: null, facts: [{ words: t('againstPlan.noQuote') }, ...count] };

    const facts = row.quotes.flatMap((quote): Fact[] => {
      const against = againstFacts(t, quote, plan.currency, locale);
      const vendor = { words: quote.vendor.name };

      if (against[0]?.notKnown === true) return [vendor, ...against];

      return [
        vendor,
        ...moneyFacts(t, quote, plan.currency, locale).map((words) => ({ words })),
        ...against,
      ];
    });

    return {
      ...base,
      vendorId: row.quotes.length === 1 ? (row.quotes[0]?.vendor.id ?? null) : null,
      facts: [...facts, ...count],
    };
  });
}

export function planCost(
  t: TFunction,
  line: AgainstPlanLine,
  locale: string,
  named = false,
): PlanCost {
  const budgetLine = asLine(line);
  const words = rowLine(t, budgetLine, locale);

  return {
    id: line.id,
    name: line.label,
    line: named ? `${t(`vendors.categories.${line.category}`)} · ${words}` : words,
    budgetLine,
  };
}

export function acrossRows(t: TFunction, plan: AgainstPlanComparison, locale: string): AcrossRow[] {
  return plan.across.map((quote) => ({
    id: quote.id,
    vendorId: quote.vendor.id,
    vendor: quote.vendor.name,
    categories:
      quote.categories.length === 0
        ? t('againstPlan.coversNoCost')
        : quote.categories.map((one) => t(`vendors.categories.${one}`)).join(' · '),
    planned: quote.coversNoCost ? null : quote.planned,
    notPriced: quote.notPriced,
    figures: moneyFacts(t, quote, plan.currency, locale).join(' · '),
    against: againstFacts(t, quote, plan.currency, locale),
    costs: quote.lines.map((line) => planCost(t, line, locale, true)),
  }));
}

export interface PlanningCategory {
  category: string;
  name: string;
  costs: readonly PlanCost[];
}

/** The planning tier: sc-84's range and per head, and every cost under its category, with no subtotal. */
export function planningOf(
  t: TFunction,
  budget: EventBudget,
  locale: string,
): { range: string; notPriced: number; pairs: Pair[]; categories: PlanningCategory[] } {
  const money = (amount: string) => wholeMoney(amount, budget.currency, locale);
  const { confirmed, potential } = budget.perHead;

  return {
    range: t('budget.range', { low: money(budget.confirmed), high: money(budget.potential) }),
    notPriced: budget.notPriced,
    pairs: [
      confirmed.amount == null
        ? {
            label: t('budget.perHeadSettled'),
            figure: t('budget.noFigure'),
            sub: t('budget.nobodyYes'),
          }
        : {
            label: t('budget.perHeadSettled'),
            figure: money(confirmed.amount),
            sub: t('againstPlan.forSaidYes', { count: confirmed.heads }),
          },
      potential.amount == null
        ? {
            label: t('budget.perHeadIfAll'),
            figure: t('budget.noFigure'),
            sub: t('budget.nobodyYes'),
          }
        : {
            label: t('budget.perHeadIfAll'),
            figure: money(potential.amount),
            sub: t('againstPlan.forAll', { count: potential.heads }),
          },
    ],
    categories: categoriesOf(budget.lines).map((category) => ({
      category,
      name: t(`vendors.categories.${category}`),
      costs: budget.lines
        .filter((line) => line.category === category)
        .map((line) => ({
          id: line.id,
          name: line.label,
          line: rowLine(t, line, locale),
          budgetLine: line,
        })),
    })),
  };
}

/** When the sheet was printed, in the event's time zone, on the 24-hour clock. */
export function printedLine(t: TFunction, at: Date, timeZone: string, locale: string): string {
  const day = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone,
  }).format(at);
  const time = new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  }).format(at);

  return t('againstPlan.printed', { day, time });
}
