import { type AgainstPlan, type AgainstPlanAfter, type EventBudget } from '@soirely/api-client';
import { categoryUnpriced, minorMoney, quoteUnpriced, wholeMoney } from '@soirely/domain';
import type { TFunction } from 'i18next';

import type { LayoutKind } from '../layout/classify.ts';
import { excludesStaffPay, figureLine, perHeadWords, rangeWords } from './budgetView.ts';
import type { EventPlace } from './eventNav.ts';

/** Reports draws What it costs only on tablet landscape and only for a member who may read Budget; everyone else keeps the coming panel (sc-106). */
export function reportsShowsCosts(
  area: EventPlace,
  kind: LayoutKind,
  permissions: readonly string[],
): boolean {
  return area === 'reports' && kind === 'tabletLandscape' && permissions.includes('budget.read');
}

export interface CostPair {
  key: string;
  title: string;
  line: string;
  value: string;
}

/** One row of What it costs, its figures as Budget returned them and formatted: none is ever drawn as 0 in place of a missing one. */
export interface CostRow {
  key: string;
  name: string;
  line: string | null;
  /** Not priced, Nothing planned or the figure, with its count of costs not priced yet when it has one. */
  planned: { text: string; unpriced: boolean; count: string | null };
  /** `null`: no quote in the category, so Committed and Paid read Planned only. */
  committed: string | null;
  paid: string | null;
}

export interface CostsCard {
  range: { figure: string; line: string; notPriced: string | null };
  perHead: CostPair[];
  after: { pairs: CostPair[]; unrecorded: boolean } | null;
  table: { categories: CostRow[]; quotes: CostRow[]; event: CostRow } | null;
}

/** Reports' What it costs in the app (sc-106): sc-84's and sc-89's figures as they returned them, formatted as the app's Budget formats them, never summed. */
export function costsCard(
  t: TFunction,
  budget: EventBudget,
  plan: AgainstPlan,
  locale: string,
  eventName: string,
): CostsCard | null {
  if (budget.lines.length === 0) return null;

  const whole = (amount: string) => wholeMoney(amount, budget.currency, locale);
  const penny = (amount: string) => minorMoney(amount, budget.currency, locale);
  const count = (notPriced: number) =>
    notPriced > 0 ? t('eventBudget.notPricedCount', { count: notPriced }) : null;
  const excludes = excludesStaffPay(t, budget) ?? null;
  const withExcludes = (words: string | null) =>
    [words, excludes].filter((one) => one != null).join(' ');
  const perHead = (key: 'confirmed' | 'potential', title: string): CostPair => {
    const head = budget.perHead[key];

    return head.amount == null && (budget[key] != null || head.heads === 0)
      ? { key, title, line: t('eventBudget.nobodyYes'), value: t('eventBudget.noFigure') }
      : {
          key,
          title,
          line: t('eventBudget.coming', { count: head.heads }),
          value: perHeadWords(t, budget, key, locale),
        };
  };
  const planned = (
    amount: string | null,
    unpriced: boolean,
    notPriced: number,
    of: { staffPayExcluded?: boolean },
  ) =>
    unpriced
      ? { text: t('eventBudget.notPriced'), unpriced: true, count: null }
      : amount == null
        ? {
            text: t(
              of.staffPayExcluded === true
                ? 'eventBudget.notCounted'
                : 'eventBudget.plan.nothingPlannedShort',
            ),
            unpriced: false,
            count: null,
          }
        : { text: whole(amount), unpriced: false, count: count(notPriced) };

  return {
    range: {
      figure: rangeWords(t, budget, locale),
      line: withExcludes(figureLine(t, budget, locale)),
      notPriced: count(budget.notPriced),
    },
    perHead: [
      perHead('confirmed', t('eventBudget.perHeadSettled')),
      perHead('potential', t('eventBudget.perHeadIfAll')),
    ],
    after: plan.entitled && plan.after != null ? afterOf(t, plan, plan.after, penny, whole) : null,
    table: plan.entitled
      ? {
          categories: plan.categories.map((row) => ({
            key: row.category,
            name: t(`eventBudget.category.${row.category}`),
            line: null,
            planned: planned(row.planned, categoryUnpriced(row), row.notPriced, row),
            committed: row.quotes.length === 0 ? null : whole(row.committed),
            paid: row.quotes.length === 0 ? null : whole(row.paid),
          })),
          quotes: plan.across.map((quote) => ({
            key: quote.id,
            name: quote.vendor.name,
            line:
              quote.categories.length === 0
                ? t('eventBudget.plan.coversNoCost')
                : quote.categories.map((one) => t(`eventBudget.category.${one}`)).join(' · '),
            planned: planned(
              quote.coversNoCost ? null : quote.planned,
              quoteUnpriced(quote),
              quote.notPriced,
              quote,
            ),
            committed: whole(quote.committed),
            paid: whole(quote.paid),
          })),
          event: {
            key: 'event',
            name: eventName,
            line: null,
            planned: planned(plan.planned, false, plan.notPriced, plan),
            committed: whole(plan.committed),
            paid: whole(plan.paid),
          },
        }
      : null,
  };
}

/** After the event: a per head with nobody to divide by is left out, never 0, as Against plan leaves it (pm, #25367). */
function afterOf(
  t: TFunction,
  plan: { planned: string | null },
  after: AgainstPlanAfter,
  penny: (amount: string) => string,
  whole: (amount: string) => string,
): { pairs: CostPair[]; unrecorded: boolean } {
  const { perHead } = after;

  return {
    unrecorded: perHead.attended == null,
    pairs: [
      perHead.planned == null && (plan.planned != null || after.accepted === 0)
        ? {
            key: 'planned',
            title: t('eventBudget.plan.plannedPerHead'),
            line: t('eventBudget.nobodyYes'),
            value: t('eventBudget.noFigure'),
          }
        : {
            key: 'planned',
            title: t('eventBudget.plan.plannedPerHead'),
            line: t('eventBudget.plan.saidYes', { count: after.accepted }),
            value: perHead.planned == null ? t('eventBudget.notCounted') : penny(perHead.planned),
          },
      ...(perHead.attended == null
        ? []
        : [
            {
              key: 'came',
              title: t('eventBudget.plan.paidPerHead'),
              line: t('eventBudget.plan.came', { count: after.attended }),
              value: penny(perHead.attended),
            },
          ]),
      ...(perHead.accepted == null
        ? []
        : [
            {
              key: 'saidYes',
              title: t('eventBudget.plan.perHeadSaidYes', { count: after.accepted }),
              line: t('eventBudget.plan.paidToVendorsLower'),
              value: penny(perHead.accepted),
            },
          ]),
      {
        key: 'paid',
        title: t('eventBudget.plan.paidToVendors'),
        line: t('eventBudget.plan.noVendorLeftOut'),
        value: whole(after.paid),
      },
    ],
  };
}
