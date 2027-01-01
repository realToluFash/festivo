import type { CostsTable } from '../routes/app/events/reportsCosts.ts';

/** The characters a column of the costs table holds at a 1024 px window, currency included: 108.449.999 GBP. */
export const COLUMN_HOLDS = 15;

/** Whether any figure in the table is longer than that, so the rows stay stacked until the columns are wider. */
export function isLongTable(table: CostsTable, money: (amount: string) => string): boolean {
  return [...table.categories, ...table.quotes, table.event]
    .flatMap((row) => [row.planned, row.committed, row.paid])
    .some((amount) => amount != null && money(amount).length > COLUMN_HOLDS);
}
