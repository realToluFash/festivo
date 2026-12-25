import {
  type AgainstPlan,
  type BudgetCeiling,
  type BudgetLine,
  type CeilingHeld,
  type VendorCategory,
} from '@soirely/api-client';

import type { BudgetFigures } from './budgetStore.ts';

/** What an arriving change moved, so only that washes (sc-85, sc-93). */
export interface Moved {
  lines: ReadonlySet<string>;
  perHead: boolean;
  plan: boolean;
  due: boolean;
  range: boolean;
  ceiling: boolean;
  categories: ReadonlySet<VendorCategory>;
}

const sameLine = (a: BudgetLine, b: BudgetLine) =>
  a.rate === b.rate &&
  a.amount === b.amount &&
  a.label === b.label &&
  a.category === b.category &&
  a.basis === b.basis &&
  a.notPriced === b.notPriced &&
  a.erased === b.erased &&
  a.cost?.confirmed === b.cost?.confirmed &&
  a.quantity.count === b.quantity.count;

const planKey = (plan: AgainstPlan) =>
  plan.entitled ? [plan.planned, plan.committed, plan.paid, plan.outstanding].join() : '';

const heldKey = (held: CeilingHeld | null | undefined) =>
  held == null ? '' : `${held.amount}:${held.state}`;

function ceilingsMoved(was: BudgetCeiling, now: BudgetCeiling): Set<VendorCategory> {
  const before = new Map(was.categories.map((one) => [one.category, heldKey(one)]));
  const after = new Map(now.categories.map((one) => [one.category, heldKey(one)]));

  return new Set(
    [...new Set([...before.keys(), ...after.keys()])].filter(
      (category) => before.get(category) !== after.get(category),
    ),
  );
}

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
    ceiling: heldKey(was.budget.ceiling.whole) !== heldKey(now.budget.ceiling.whole),
    categories: ceilingsMoved(was.budget.ceiling, now.budget.ceiling),
  };
}
