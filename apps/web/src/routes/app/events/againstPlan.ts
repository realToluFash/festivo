import {
  type BudgetLine,
  type AgainstPlanAfter,
  type AgainstPlanCategory,
  type AgainstPlanComparison,
  type AgainstPlanFigures,
  type AgainstPlanQuote,
  type AgainstPlanLine,
} from '@soirely/api-client';
import { categoryUnpriced, numberFormat, quoteUnpriced, rowLine } from '@soirely/domain';
import type { TFunction } from 'i18next';

import { type Pair, budgetWords, excludingStaffPay, wholeMoney } from './budgetArea.ts';

export type Fact = { words: string; notKnown?: boolean };

export interface QuoteRow {
  id: string;
  vendorId: string;
  vendor: string;
  planned: string | null;
  /** What it covers was only staff pay since erased: Planned reads Not counted. */
  notCounted: boolean;
  notPriced: number;
  /** None of its costs is priced: Planned reads Not priced, never 0. */
  unpriced: boolean;
  figures: string;
  against: readonly Fact[];
}

export interface CategoryRow {
  category: string;
  name: string;
  /** `null`: all of it was staff pay since erased, so Planned reads Not counted. */
  planned: string | null;
  notPriced: number;
  unpriced: boolean;
  facts: readonly Fact[];
  vendorId: string | null;
  quotes: readonly QuoteRow[];
}

export interface PlanCost {
  id: string;
  name: string;
  line: string;
  budgetLine: BudgetLine;
}

export interface AcrossRow extends QuoteRow {
  categories: string;
  costs: readonly PlanCost[];
}

/** A planned line read as sc-84's line, so a cost's words are the Budget's own. */
export function asLine(line: AgainstPlanLine): BudgetLine {
  const { planned } = line;

  return { ...line, cost: planned == null ? null : { confirmed: planned, potential: planned } };
}

/** What stands under Planned: the costs still without a price, and that erased staff pay is left out. */
export function plannedSub(t: TFunction, plan: AgainstPlanFigures): string {
  return excludingStaffPay(
    t,
    plan.notPriced === 0 ? '' : t('budget.notPricedCount', { count: plan.notPriced }),
    plan.staffPayExcluded === true,
  );
}

/** The card's four, in whole units: planned, committed, paid and still to pay, each its own figure. */
export function planPairs(t: TFunction, plan: AgainstPlanComparison, locale: string): Pair[] {
  const money = (amount: string) => wholeMoney(amount, plan.currency, locale);

  return [
    {
      label: t('againstPlan.planned'),
      figure: plan.planned == null ? t('budget.notCounted') : money(plan.planned),
      sub: plannedSub(t, plan),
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
  plan: Pick<AgainstPlanComparison, 'planned' | 'staffPayExcluded' | 'currency'>,
  after: AgainstPlanAfter,
  locale: string,
): Pair[] {
  const money = (amount: string) => wholeMoney(amount, plan.currency, locale);
  const { perHead } = after;
  const excluded = plan.staffPayExcluded === true;
  const label = t('againstPlan.plannedPerHead');

  return [
    excluded && plan.planned == null
      ? { label, figure: t('budget.notCounted'), sub: t('budget.excludesStaffPay') }
      : perHead.planned == null
        ? { label, figure: t('budget.noFigure'), sub: t('budget.nobodyYes') }
        : {
            label,
            figure: money(perHead.planned),
            sub: excludingStaffPay(
              t,
              t('againstPlan.saidYes', { count: after.accepted }),
              excluded,
            ),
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
  if (quote.staffPayExcluded === true) return [{ words: t('budget.excludesStaffPay') }];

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

function quoteRow(
  t: TFunction,
  quote: AgainstPlanQuote,
  currency: string,
  locale: string,
): QuoteRow {
  return {
    id: quote.id,
    vendorId: quote.vendor.id,
    vendor: quote.vendor.name,
    planned: quote.coversNoCost ? null : quote.planned,
    notCounted: !quote.coversNoCost && quote.planned == null,
    notPriced: quote.notPriced,
    unpriced: quoteUnpriced(quote),
    figures: moneyFacts(t, quote, currency, locale).join(' · '),
    against: againstFacts(t, quote, currency, locale),
  };
}

/** One row per category in sc-82's order; it speaks for its quote only when that quote is the whole category. */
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
      notPriced: row.notPriced,
      unpriced: categoryUnpriced(row),
      quotes: [] as QuoteRow[],
    };
    const [quote, ...others] = row.quotes;

    if (quote == null)
      return {
        ...base,
        vendorId: null,
        facts: [
          { words: row.planned == null ? t('budget.staffPayErased') : t('againstPlan.noQuote') },
        ],
      };

    if (others.length > 0 || row.lines.length > 0)
      return {
        ...base,
        vendorId: null,
        facts: [{ words: t('againstPlan.quotesCount', { count: row.quotes.length }) }],
        quotes: [...row.quotes]
          .sort((a, b) => a.vendor.name.localeCompare(b.vendor.name, locale))
          .map((one) => quoteRow(t, one, plan.currency, locale)),
      };

    const against = againstFacts(t, quote, plan.currency, locale);
    const vendor = { words: quote.vendor.name };
    const facts: Fact[] =
      against[0]?.notKnown === true
        ? [vendor, ...against]
        : [
            vendor,
            ...moneyFacts(t, quote, plan.currency, locale).map((words) => ({ words })),
            ...against,
          ];

    return { ...base, vendorId: quote.vendor.id, facts };
  });
}

export function planCost(
  t: TFunction,
  line: AgainstPlanLine,
  locale: string,
  named = false,
): PlanCost {
  const budgetLine = asLine(line);
  const words = rowLine(budgetWords(t), budgetLine, locale);

  return {
    id: line.id,
    name: line.label,
    line: named ? `${t(`vendors.categories.${line.category}`)} · ${words}` : words,
    budgetLine,
  };
}

export function acrossRows(t: TFunction, plan: AgainstPlanComparison, locale: string): AcrossRow[] {
  return plan.across.map((quote) => ({
    ...quoteRow(t, quote, plan.currency, locale),
    categories:
      quote.categories.length === 0
        ? t('againstPlan.coversNoCost')
        : quote.categories.map((one) => t(`vendors.categories.${one}`)).join(' · '),
    costs: quote.lines.map((line) => planCost(t, line, locale, true)),
  }));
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
