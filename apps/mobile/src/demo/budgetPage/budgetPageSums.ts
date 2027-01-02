import { type DueItem, dueItemOf as sampleItem } from '../budget/BudgetModel.ts';
import { CURRENCY, EVENT_NAME, TODAY } from '../budget/BudgetSample.ts';

export {
  type Ceilings,
  type DueItem,
  type Ledger,
  START_LEDGER,
  isOwed,
  owed,
  paidBy,
  unpaid,
} from '../budget/BudgetModel.ts';

const THIRD: DueItem = {
  id: 'savour-third',
  vendor: 'Savour Kitchen',
  what: 'Third instalment',
  amount: 300000,
  due: '2026-11-30',
  event: EVENT_NAME,
  currency: CURRENCY,
  gone: false,
};

/** Board 65's payment, equal to another of the same vendor's, is on no other state's schedule. */
export function dueItemOf(id: string): DueItem {
  return id === THIRD.id ? THIRD : sampleItem(id);
}

export const isLate = ({ due }: Pick<DueItem, 'due'>): boolean => due < TODAY;
