import { expect, it } from 'vitest';

import { BOARD_STATES, BUDGET_PAGE_BOARDS } from './BudgetPageBoards.ts';
import { STATES } from './budgetPageRules.ts';

it('lists every state once over, each with a way to open it', () => {
  expect([...new Set(BOARD_STATES)].toSorted()).toEqual([...STATES].toSorted());
  expect(new Set(BUDGET_PAGE_BOARDS.map(({ href }) => href)).size).toBe(BUDGET_PAGE_BOARDS.length);
});
