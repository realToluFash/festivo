import { describe, expect, it } from 'vitest';

import {
  LONG_BUDGET,
  LONG_COSTS,
  LONG_PAGES,
  LONG_PAYERS,
  LONG_QUOTE,
  longBudget,
  longQuote,
} from './longAmounts.ts';

describe('a long amount on a budget card (sc-215667)', () => {
  it('has the AC’s event: two coming, one still to reply', () => {
    expect(longBudget('nine')).toMatchObject({
      confirmed: '108639999.00',
      potential: '108734999.00',
      perHead: { confirmed: { heads: 2 }, potential: { heads: 3 } },
    });
    expect(longBudget('huge')).toMatchObject({
      confirmed: '999999999999.00',
      potential: '999999999999.00',
    });
    expect(longBudget('small').confirmed).toBe('1234.00');
    expect(longQuote('nine')).toBe('108639999.00');
  });

  it('links every state from the demo’s home', () => {
    const linked = LONG_PAGES.flatMap((page) => page.states.map(({ to }) => to.split('state=')[1]));

    expect(linked.sort()).toEqual(
      [LONG_PAYERS, LONG_BUDGET, LONG_COSTS, LONG_QUOTE].flatMap((one) => Object.keys(one)).sort(),
    );
  });
});
