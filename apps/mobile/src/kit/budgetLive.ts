import {
  type AgainstPlan,
  type BudgetLine,
  type EventBudget,
  linePrice,
} from '@soirely/api-client';
import { minorDigits } from '@soirely/domain';
import type { TFunction } from 'i18next';

import type { BudgetFigures } from './budgetStore.ts';
import { lineState, minorMoney, wholeMoney } from './budgetView.ts';

/** What an arriving change moved, so only that washes (sc-85, sc-93). */
export interface Moved {
  lines: ReadonlySet<string>;
  perHead: boolean;
  plan: boolean;
  due: boolean;
  range: boolean;
}

const minorOf = (amount: string, currency: string) =>
  Math.round(Number(amount) * 10 ** minorDigits(currency));

const sameLine = (a: BudgetLine, b: BudgetLine) =>
  a.rate === b.rate &&
  a.amount === b.amount &&
  a.label === b.label &&
  a.category === b.category &&
  a.basis === b.basis &&
  a.notPriced === b.notPriced &&
  a.cost.confirmed === b.cost.confirmed &&
  a.quantity.count === b.quantity.count;

const planKey = (plan: AgainstPlan) =>
  plan.entitled ? [plan.planned, plan.committed, plan.paid, plan.outstanding].join() : '';

export function movedOf(was: BudgetFigures, now: BudgetFigures): Moved {
  const before = new Map(was.budget.lines.map((line) => [line.id, line]));
  const lines = new Set(
    now.budget.lines
      .filter((line) => {
        const old = before.get(line.id);
        return old == null || !sameLine(old, line);
      })
      .map((line) => line.id),
  );
  const head = (key: 'confirmed' | 'potential') =>
    was.budget.perHead[key].amount !== now.budget.perHead[key].amount ||
    was.budget.perHead[key].heads !== now.budget.perHead[key].heads;
  const plan = planKey(was.plan) !== planKey(now.plan);
  const due =
    was.quotes.due.map((one) => `${one.id}:${one.amount}:${one.dueOn}`).join() !==
    now.quotes.due.map((one) => `${one.id}:${one.amount}:${one.dueOn}`).join();

  return {
    lines,
    perHead: head('confirmed') || head('potential'),
    plan,
    due,
    range:
      was.budget.confirmed !== now.budget.confirmed ||
      was.budget.potential !== now.budget.potential,
  };
}

function rateWords(t: TFunction, line: BudgetLine, locale: string): string {
  const price = linePrice(line);
  if (price == null) return '';
  const money = minorMoney(price, line.currency, locale);

  return line.basis === 'fixed' ? money : t(`eventBudget.unit.${line.basis}`, { rate: money });
}

/** The web's live sentence for the same change (sc-85), naming nobody: the budget topic does not say who made it (Decided, 7 Dec 2026). Null for a change to neither the costs nor the guest counts, a payment marked paid elsewhere among them. */
export function liveWords(
  t: TFunction,
  was: EventBudget,
  now: EventBudget,
  locale: string,
): string | null {
  const before = new Map(was.lines.map((line) => [line.id, line]));
  const after = new Map(now.lines.map((line) => [line.id, line]));
  const added = now.lines.filter((line) => !before.has(line.id));
  const removed = was.lines.filter((line) => !after.has(line.id));
  const changed = now.lines.filter((line) => {
    const old = before.get(line.id);

    return (
      old != null &&
      (old.rate !== line.rate ||
        old.amount !== line.amount ||
        old.label !== line.label ||
        old.category !== line.category ||
        old.basis !== line.basis ||
        old.notPriced !== line.notPriced)
    );
  });
  const moved = minorOf(now.confirmed, now.currency) - minorOf(was.confirmed, was.currency);
  const digits = minorDigits(now.currency);
  const by = wholeMoney((Math.abs(moved) / 10 ** digits).toFixed(digits), now.currency, locale);
  const total =
    moved === 0
      ? t('eventBudget.liveNews.same')
      : moved > 0
        ? t('eventBudget.liveNews.up', { amount: by })
        : t('eventBudget.liveNews.down', { amount: by });
  const count =
    now.notPriced !== was.notPriced && now.notPriced > 0
      ? ` ${t('eventBudget.notPricedCount', { count: now.notPriced })}.`
      : '';
  const one = added[0] ?? removed[0] ?? changed[0];
  const lines = added.length + removed.length + changed.length;

  if (lines === 1 && one != null) {
    const key =
      added.length === 1
        ? lineState(one) === 'notPriced'
          ? 'eventBudget.liveNews.addedNoPrice'
          : 'eventBudget.liveNews.added'
        : removed.length === 1
          ? 'eventBudget.liveNews.removed'
          : lineState(one) !== 'notPriced' && lineState(before.get(one.id) ?? one) === 'notPriced'
            ? 'eventBudget.liveNews.priced'
            : 'eventBudget.liveNews.changed';

    return `${t(key, { name: one.label, rate: rateWords(t, one, locale), change: total })}${count}`;
  }
  if (lines > 1)
    return `${t('eventBudget.liveNews.several', { count: lines, change: total })}${count}`;

  const heads = now.perHead.confirmed.heads - was.perHead.confirmed.heads;
  if (heads > 0) return t('eventBudget.liveNews.moreHeads', { count: heads, change: total });
  if (heads < 0) return t('eventBudget.liveNews.fewerHeads', { count: -heads, change: total });
  if (moved !== 0 || now.potential !== was.potential)
    return t('eventBudget.liveNews.counts', { change: total });

  return null;
}
