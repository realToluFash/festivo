import i18next from 'i18next';
import { describe, expect, it } from 'vitest';

import { wholeMoney } from '../routes/app/events/budgetArea.ts';
import { isLongTable } from '../routes/app/events/reportsCosts.ts';
import { CURRENCY } from './budget.ts';
import { LONG_TABLE, TABLE_PAGES, longTable } from './longAmounts.ts';
import { costsViewOf, tableOf } from './whatItCosts.ts';

const money = (locale: string) => (amount: string) => wholeMoney(amount, CURRENCY, locale);
const LOCALES = ['en-GB', 'es-ES', 'fr-FR', 'pt-PT'];

describe('the costs table’s long amounts (sc-220651)', () => {
  it('has the AC’s event: the venue quoted and paid in full, catering for the two coming', () => {
    const table = longTable(i18next.t, 'nine');

    expect(table.categories.map((row) => [row.key, row.planned, row.committed, row.paid])).toEqual([
      ['venue', '108449999.00', '108449999.00', '108449999.00'],
      ['catering', '190000.00', null, null],
    ]);
    expect(table.event).toMatchObject({
      planned: '108639999.00',
      committed: '108449999.00',
      paid: '108449999.00',
    });
  });

  it('keeps its columns for nine figures in every language, and stacks longer for more', () => {
    for (const locale of LOCALES) {
      expect(isLongTable(longTable(i18next.t, 'nine'), money(locale)), locale).toBe(false);
      expect(isLongTable(tableOf(costsViewOf('costs')), money(locale)), locale).toBe(false);
    }
    expect(isLongTable(longTable(i18next.t, 'huge'), money('es-ES'))).toBe(true);
    expect(isLongTable(longTable(i18next.t, 'break'), money('es-ES'))).toBe(true);
  });

  it('links every state from the demo’s home', () => {
    const linked = TABLE_PAGES.flatMap((page) =>
      page.states.map(({ to }) => to.split('state=')[1]),
    );

    expect(linked.sort()).toEqual(Object.keys(LONG_TABLE).sort());
  });
});
