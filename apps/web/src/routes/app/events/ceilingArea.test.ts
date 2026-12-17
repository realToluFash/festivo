import { type BudgetLine, type EventBudget, asBudgetMenu } from '@soirely/api-client';
import i18next from 'i18next';
import { describe, expect, it } from 'vitest';

import '../../../i18n/index.ts';

import {
  ceilingProblem,
  ceilingProblemWords,
  rateCrossing,
  sentCeiling,
  startCeilings,
} from './ceilingArea.ts';

const t = i18next.getFixedT('en');
const EN = 'en-GB';

const dinner: BudgetLine = {
  id: 'dinner',
  label: 'Dinner',
  category: 'catering',
  basis: 'per_head',
  rate: '50.00',
  amount: null,
  currency: 'GBP',
  note: null,
  notPriced: false,
  quantity: { count: 100, source: 'accepted', reason: null },
  cost: { confirmed: '5000.00', potential: '6000.00' },
};

function budget(ceiling: EventBudget['ceiling']): EventBudget {
  return {
    currency: 'GBP',
    confirmed: '19000.00',
    potential: '20000.00',
    perHead: {
      confirmed: { amount: '190.00', heads: 100 },
      potential: { amount: '166.67', heads: 120 },
    },
    notPriced: 0,
    quantities: {
      per_head: { count: 100, source: 'accepted', reason: null },
      per_table: { count: 0, source: 'seating_tables', reason: 'no_seating_plan' },
      per_staff_hour: { count: 0, source: 'staff_hours', reason: 'no_staff_hours' },
      per_day: { count: 1, source: 'event_days', reason: null },
      fixed: { count: 1, source: 'fixed', reason: null },
      from_menu: { count: 0, source: 'accepted', reason: 'no_menu' },
    },
    lines: [dinner],
    staff: { total: '0', countedMinutes: 0, scheduledMinutes: 0, unrated: [] },
    ceiling,
    menu: asBudgetMenu({}),
  };
}

describe('the ceiling form’s checks (sc-90, Form checks)', () => {
  it('lets an empty field and 0 through, and reads the event’s own sign and grouping', () => {
    expect(ceilingProblem('', 'en', 'GBP', EN)).toBeNull();
    expect(ceilingProblem('0', 'en', 'GBP', EN)).toBeNull();
    expect(ceilingProblem('£22,000.40', 'en', 'GBP', EN)).toBeNull();
    expect(sentCeiling('£22,000.40', 'en', 'GBP', EN)).toBe('22000.40');
    expect(sentCeiling(' ', 'en', 'GBP', EN)).toBe('');
  });

  it('names each refusal, below 0 and another currency before decimals and not a number', () => {
    expect(ceilingProblem('−50', 'en', 'GBP', EN)).toBe('negative');
    expect(ceilingProblem('€640', 'en', 'GBP', EN)).toBe('wrongCurrency');
    expect(ceilingProblem('640 EUR', 'en', 'GBP', EN)).toBe('wrongCurrency');
    expect(ceilingProblem('640.505', 'en', 'GBP', EN)).toBe('decimals');
    expect(ceilingProblem('640.5', 'en', 'JPY', EN)).toBe('decimals');
    expect(ceilingProblem('six hundred', 'en', 'GBP', EN)).toBe('number');
  });

  it('gives the example at the currency’s minor unit', () => {
    expect(ceilingProblemWords(t, 'decimals', 'en', 'GBP')).toBe(
      'That has too many decimal places for this event’s currency. Enter the ceiling like 20,000.50.',
    );
    expect(ceilingProblemWords(t, 'number', 'en', 'KWD')).toBe(
      'Enter the ceiling as a number, like 20,000.500.',
    );
    expect(ceilingProblemWords(t, 'wrongCurrency', 'en', 'GBP')).toBe(
      'Enter the ceiling in GBP, the currency this event uses.',
    );
  });

  it('opens with each saved ceiling at the minor unit', () => {
    const values = startCeilings(
      budget({
        whole: { amount: '22000.00', state: 'close', confirmed: '0', potential: '0' },
        categories: [
          { category: 'hire', amount: '0.00', state: 'close', confirmed: '0', potential: '0' },
        ],
      }),
      'en',
    );

    expect([values.whole, values.hire, values.catering]).toEqual(['22,000.00', '0.00', '']);
  });
});

describe('the rate-edit warning (sc-90, decided 18 Oct)', () => {
  const held = (amount: string) => ({
    amount,
    state: 'within' as const,
    confirmed: '19000.00',
    potential: '20000.00',
  });

  it('names the event’s ceiling and the settled figure when a rise takes settled over', () => {
    expect(
      rateCrossing(budget({ whole: held('19500.00'), categories: [] }), dinner, '58.00'),
    ).toEqual({
      category: null,
      settled: true,
      total: '19800.00',
      ceiling: '19500.00',
    });
  });

  it('names if everyone comes when only the upper figure goes over', () => {
    expect(
      rateCrossing(budget({ whole: held('20500.00'), categories: [] }), dinner, '58.00'),
    ).toEqual({
      category: null,
      settled: false,
      total: '20960.00',
      ceiling: '20500.00',
    });
  });

  it('names the line’s category when only its ceiling is crossed', () => {
    const catering = {
      category: 'catering' as const,
      amount: '6000.00',
      state: 'close' as const,
      confirmed: '5000.00',
      potential: '6000.00',
    };

    expect(
      rateCrossing(budget({ whole: held('50000.00'), categories: [catering] }), dinner, '51.00'),
    ).toEqual({ category: 'catering', settled: false, total: '6120.00', ceiling: '6000.00' });
  });

  describe('a first price (decided 8 Dec)', () => {
    const flowers: BudgetLine = {
      id: 'flowers',
      label: 'Flowers',
      category: 'flowers',
      basis: 'fixed',
      rate: null,
      amount: null,
      currency: 'GBP',
      note: null,
      notPriced: true,
      quantity: { count: 1, source: 'fixed', reason: null },
      cost: { confirmed: '0.00', potential: '0.00' },
    };
    const flowersHeld = (amount: string) => ({
      category: 'flowers' as const,
      amount,
      state: 'within' as const,
      confirmed: '0.00',
      potential: '0.00',
    });

    it('warns when it takes the line’s category over its ceiling', () => {
      expect(
        rateCrossing(
          budget({ whole: null, categories: [flowersHeld('4000.00')] }),
          flowers,
          '5000.00',
        ),
      ).toEqual({ category: 'flowers', settled: true, total: '5000.00', ceiling: '4000.00' });
    });

    it('says nothing when it stays inside every ceiling', () => {
      expect(
        rateCrossing(
          budget({ whole: held('50000.00'), categories: [flowersHeld('6000.00')] }),
          flowers,
          '5000.00',
        ),
      ).toBeNull();
    });
  });

  it('says nothing for a downward edit, even while over', () => {
    expect(
      rateCrossing(budget({ whole: held('100.00'), categories: [] }), dinner, '40.00'),
    ).toBeNull();
  });
});
