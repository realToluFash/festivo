import { type AgainstPlan, type EventBudget } from '@soirely/api-client';
import { categoryUnpriced, quoteUnpriced } from '@soirely/domain';
import type { TFunction } from 'i18next';

import { type Pair, afterPairs } from './againstPlan.ts';
import { cardFigure, wholeMoney } from './budgetArea.ts';
import { againstPlanPath, vendorPagePath } from './quotesArea.ts';

/** One row of What it costs, each figure as Budget returned it: a missing one is never drawn as 0. */
export interface CostRow {
  key: string;
  name: string;
  line: string | null;
  /** `null`: the quote covers no budget line, so Planned reads Nothing planned. */
  planned: string | null;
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
  event: { planned: string; notPriced: number; committed: string; paid: string };
}

export interface CostsCard {
  range: { figure: string; line: string; notPriced: number; pairs: Pair[] };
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

  const money = (amount: string) => wholeMoney(amount, budget.currency, locale);
  const perHead = (label: string, figure: EventBudget['perHead']['confirmed']): Pair =>
    figure.amount == null
      ? { label, figure: t('budget.noFigure'), sub: t('budget.nobodyYes') }
      : { label, figure: money(figure.amount), sub: t('budget.coming', { count: figure.heads }) };
  const shown = cardFigure(t, budget, locale);

  return {
    range: {
      figure: shown.figure,
      line: shown.line,
      notPriced: budget.notPriced,
      pairs: [
        perHead(t('budget.perHeadSettled'), budget.perHead.confirmed),
        perHead(t('budget.perHeadIfAll'), budget.perHead.potential),
      ],
    },
    after:
      plan.entitled && plan.after != null
        ? {
            pairs: afterPairs(t, plan.after, plan.currency, locale),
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
            notPriced: quote.notPriced,
            unpriced: quoteUnpriced(quote),
            committed: quote.committed,
            paid: quote.paid,
            to: vendorPagePath(eventId, quote.vendor.id),
          })),
          event: {
            planned: plan.planned,
            notPriced: plan.notPriced,
            committed: plan.committed,
            paid: plan.paid,
          },
        }
      : null,
  };
}
