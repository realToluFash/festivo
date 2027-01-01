import { type AgainstPlan, type EventBudget } from '@soirely/api-client';
import { categoryUnpriced, quoteUnpriced } from '@soirely/domain';
import type { TFunction } from 'i18next';

import { afterPairs } from './againstPlan.ts';
import { type Pair, cardFigure, perHeadPairs } from './budgetArea.ts';
import { againstPlanPath, vendorPagePath } from './quotesArea.ts';

/** One row of What it costs, each figure as Budget returned it: a missing one is never drawn as 0. */
export interface CostRow {
  key: string;
  name: string;
  line: string | null;
  /** `null`: the quote covers no budget line, so Planned reads Nothing planned. */
  planned: string | null;
  /** Its costs were only staff pay since erased: Planned reads Not counted. */
  notCounted: boolean;
  notPriced: number;
  unpriced: boolean;
  /** `null`: no quote in the category, so Committed and Paid read Planned only. */
  committed: string | null;
  paid: string | null;
  to: string;
}

export interface CostsTable {
  categories: CostRow[];
  quotes: CostRow[];
  event: {
    planned: string | null;
    excludes: boolean;
    notPriced: number;
    committed: string;
    paid: string;
  };
}

export interface CostsCard {
  range: { figure: string; lines: string[]; notPriced: number; pairs: Pair[] };
  after: { pairs: Pair[]; unrecorded: boolean } | null;
  table: CostsTable | null;
}

/** Reports' What it costs (sc-106): every figure is sc-84's or sc-89's as they returned it, formatted and never summed. */
export function costsCard(
  t: TFunction,
  eventId: string,
  budget: EventBudget,
  plan: AgainstPlan,
  locale: string,
): CostsCard | null {
  if (budget.lines.length === 0) return null;

  const shown = cardFigure(t, budget, locale);

  return {
    range: {
      figure: shown.figure,
      lines: shown.lines,
      notPriced: budget.notPriced,
      pairs: perHeadPairs(t, budget, locale),
    },
    after:
      plan.entitled && plan.after != null
        ? {
            pairs: afterPairs(t, plan, plan.after, locale),
            unrecorded: plan.after.perHead.attended == null,
          }
        : null,
    table: plan.entitled
      ? {
          categories: plan.categories.map((row) => ({
            key: row.category,
            name: t(`vendors.categories.${row.category}`),
            line: null,
            planned: row.planned,
            notCounted: row.planned == null,
            notPriced: row.notPriced,
            unpriced: categoryUnpriced(row),
            committed: row.quotes.length === 0 ? null : row.committed,
            paid: row.quotes.length === 0 ? null : row.paid,
            to: `${againstPlanPath(eventId)}?category=${encodeURIComponent(row.category)}`,
          })),
          quotes: plan.across.map((quote) => ({
            key: quote.id,
            name: quote.vendor.name,
            line:
              quote.categories.length === 0
                ? t('againstPlan.coversNoCost')
                : quote.categories.map((one) => t(`vendors.categories.${one}`)).join(' · '),
            planned: quote.coversNoCost ? null : quote.planned,
            notCounted: !quote.coversNoCost && quote.planned == null,
            notPriced: quote.notPriced,
            unpriced: quoteUnpriced(quote),
            committed: quote.committed,
            paid: quote.paid,
            to: vendorPagePath(eventId, quote.vendor.id),
          })),
          event: {
            planned: plan.planned,
            excludes: plan.staffPayExcluded === true,
            notPriced: plan.notPriced,
            committed: plan.committed,
            paid: plan.paid,
          },
        }
      : null,
  };
}

/** The characters a column of the costs table holds at a 1024 px window, currency included: 108.449.999 GBP. */
const COLUMN_HOLDS = 15;

/** Whether any figure in the table is longer than that, so the rows stay stacked until the columns are wider. */
export function isLongTable(table: CostsTable, money: (amount: string) => string): boolean {
  return [...table.categories, ...table.quotes, table.event]
    .flatMap((row) => [row.planned, row.committed, row.paid])
    .some((amount) => amount != null && money(amount).length > COLUMN_HOLDS);
}
