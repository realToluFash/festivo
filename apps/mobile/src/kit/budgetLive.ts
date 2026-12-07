import { type AgainstPlan, type BudgetLine } from '@soirely/api-client';

import type { BudgetFigures } from './budgetStore.ts';

/** What an arriving change moved, so only that washes (sc-85, sc-93). */
export interface Moved {
  lines: ReadonlySet<string>;
  perHead: boolean;
  plan: boolean;
  due: boolean;
  range: boolean;
}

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
