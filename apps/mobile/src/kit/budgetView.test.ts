import type {
  AgainstPlan,
  BudgetLine,
  DuePayment,
  EventBudget,
  EventQuote,
  EventQuotes,
} from '@soirely/api-client';
import { lineState, minorMoney, rowLine, wholeMoney } from '@soirely/domain';
import { createInstance } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import {
  cardPayment,
  cardSentence,
  budgetWords,
  dueSoonestFirst,
  figureLine,
  notScheduled,
  planRows,
  staleOf,
  rangeWords,
  vendorsGate,
} from './budgetView.ts';

const i18n = createInstance();
const t = i18n.t.bind(i18n);

beforeAll(async () => {
  await i18n.init({
    lng: 'en',
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  });
});

const line = (over: Partial<BudgetLine> = {}): BudgetLine => ({
  id: 'dinner',
  label: 'Dinner',
  category: 'catering',
  basis: 'per_head',
  rate: '68.00',
  amount: null,
  currency: 'GBP',
  note: null,
  notPriced: false,
  quantity: { count: 96, source: 'accepted', reason: null },
  cost: { confirmed: '6528.00', potential: '9656.00' },
  ...over,
});

const due = (over: Partial<DuePayment> = {}): DuePayment => ({
  id: 'p1',
  quoteId: 'q1',
  vendor: 'Bloom & Wild',
  description: 'Deposit',
  amount: '840.00',
  dueOn: '2026-12-10',
  overdue: false,
  ...over,
});

const quote = (difference: string, payments = 1): EventQuote =>
  ({
    id: `q${difference}`,
    difference,
    payments: Array.from({ length: payments }, (_, i) => ({ id: `pay${i}` })),
  }) as unknown as EventQuote;

const quotes = (over: Partial<EventQuotes> = {}): EventQuotes => ({
  currency: 'GBP',
  timeZone: 'Europe/London',
  entitled: true,
  quotes: [],
  due: [],
  totals: { paid: '0', owed: '0', overdue: '0', overdueCount: 0 },
  ...over,
});

const comparison: AgainstPlan = {
  entitled: true,
  currency: 'GBP',
  planned: '19000.00',
  committed: '17500.00',
  paid: '3200.00',
  outstanding: '12800.00',
  notPriced: 2,
  payments: { paid: 1, outstanding: 4 },
  categories: [],
  across: [],
  after: null,
};

const planning = { entitled: false } as unknown as AgainstPlan;

describe('a cost line (sc-85, 31 Oct, sc-75696)', () => {
  it('reads Not priced where the API counts it as waiting for a price', () => {
    const one = line({ rate: null, notPriced: true, cost: { confirmed: '0', potential: '0' } });

    expect(lineState(one)).toBe('notPriced');
    expect(rowLine(budgetWords(t), one, 'en-GB')).toBe('No price yet');
  });

  it('reads its amount for a fee at 0 the API counts as priced', () => {
    expect(lineState(line({ rate: '0.00', basis: 'fixed', notPriced: false }))).toBe('priced');
  });

  it('reads Nothing yet and the reason for a priced line counting 0, never Not priced', () => {
    const one = line({
      quantity: { count: 0, source: 'accepted', reason: 'none_accepted' },
      cost: { confirmed: '0', potential: '0' },
    });

    expect(lineState(one)).toBe('nothingYet');
    expect(rowLine(budgetWords(t), one, 'en-GB')).toBe(
      '£68.00 a head · Nothing yet · Nobody has said yes yet',
    );
  });

  it('says its rate, quantity and where the quantity comes from', () => {
    expect(rowLine(budgetWords(t), line(), 'en-GB')).toBe(
      '£68.00 a head × 96 · said yes, from the guest list',
    );
  });
});

describe('money', () => {
  it('rounds to whole units on the card only, and keeps the minor unit on every row', () => {
    expect(wholeMoney('19432.50', 'GBP', 'en-GB')).toBe('£19,433');
    expect(minorMoney('19432.5', 'GBP', 'en-GB')).toBe('£19,432.50');
    expect(minorMoney('5000', 'JPY', 'en-GB')).toMatch(/¥5,000$/u);
  });

  it('says one figure when both ends of the range agree', () => {
    const budget = { currency: 'GBP', confirmed: '100', potential: '100' } as EventBudget;

    expect(rangeWords(t, budget, 'en-GB')).toBe('£100');
    expect(rangeWords(t, { ...budget, potential: '250' }, 'en-GB')).toBe('£100 to £250');
  });

  it('says replies do not change one figure, and which end is which of two (sc-149071)', () => {
    const budget = { currency: 'GBP', confirmed: '2300', potential: '2300' } as EventBudget;
    const range =
      'The lower figure is settled; the upper is if everybody still to answer says yes.';

    expect(figureLine(t, budget, 'en-GB')).toBe('Replies do not change this.');
    expect(figureLine(t, { ...budget, potential: '2300.40' }, 'en-GB')).toBe(
      'Replies do not change this.',
    );
    expect(figureLine(t, { ...budget, confirmed: '1800' }, 'en-GB')).toBe(range);
  });
});

describe('what is due', () => {
  it('lists soonest first', () => {
    const later = due({ id: 'later', dueOn: '2026-12-20' });
    const sooner = due({ id: 'sooner', dueOn: '2026-12-01', overdue: true });

    expect(dueSoonestFirst([later, sooner]).map((one) => one.id)).toEqual(['sooner', 'later']);
  });

  it('puts the first overdue payment on the card, else the soonest', () => {
    const overdue = due({ id: 'overdue', dueOn: '2026-12-05', overdue: true });
    const soon = due({ id: 'soon', dueOn: '2026-12-03' });

    expect(cardPayment([soon, overdue])?.id).toBe('overdue');
    expect(cardPayment([due({ id: 'a', dueOn: '2026-12-09' }), soon])?.id).toBe('soon');
    expect(cardPayment([])).toBeNull();
  });

  it('says overdue, due tomorrow or due on its day', () => {
    const today = '2026-12-07';

    expect(
      cardSentence(t, due({ overdue: true, dueOn: '2026-12-01' }), 'GBP', 'en-GB', today),
    ).toBe('Bloom & Wild’s Deposit, £840, was due Tue 1 Dec.');
    expect(cardSentence(t, due({ dueOn: '2026-12-08' }), 'GBP', 'en-GB', today)).toBe(
      'Bloom & Wild’s Deposit, £840, is due tomorrow, Tue 8 Dec.',
    );
    expect(cardSentence(t, due({ dueOn: '2026-12-10' }), 'GBP', 'en-GB', today)).toBe(
      'Bloom & Wild’s Deposit, £840, is due Thu 10 Dec.',
    );
  });
});

describe('Against plan (sc-89, Decided 11 Nov 2026)', () => {
  it('sums what the quotes have not scheduled, leaving a schedule over its quote at 0', () => {
    expect(
      notScheduled(quotes({ quotes: [quote('-1500.00'), quote('200.00'), quote('-0.50')] })),
    ).toBe(1500.5);
  });

  it('says the four figures, the count not priced and what is not scheduled', () => {
    const rows = planRows(t, comparison, quotes({ quotes: [quote('-1500.00')] }), 'en-GB');

    expect(rows).toEqual([
      { key: 'planned', value: '£19,000.00', line: '2 costs not priced yet' },
      { key: 'committed', value: '£17,500.00', line: 'What the vendors quoted' },
      { key: 'paid', value: '£3,200.00', line: '1 payment marked paid' },
      {
        key: 'stillToPay',
        value: '£12,800.00',
        line: '4 payments scheduled',
        more: '£1,500.00 of the quotes is not scheduled yet',
      },
    ]);
  });

  it('leaves the count and the not-scheduled line out at 0', () => {
    const rows = planRows(t, { ...comparison, notPriced: 0 }, quotes(), 'en-GB');

    expect(rows[0]?.line).toBeUndefined();
    expect(rows[3]?.more).toBeUndefined();
  });
});

describe('the vendors gate (sc-93, proven here rather than on a device, Decided 7 Dec 2026)', () => {
  it('is on with vendors on the plan', () => {
    expect(vendorsGate(comparison, quotes())).toBe('on');
  });

  it('without vendors from the start, shows no Due next, no Paid and no Mark paid: Against plan has no rows', () => {
    const without = quotes({ entitled: false });

    expect(vendorsGate(planning, without)).toBe('without');
    expect(planRows(t, planning, without, 'en-GB')).toEqual([]);
  });

  it('after losing vendors, keeps the payments readable and read only', () => {
    expect(vendorsGate(planning, quotes({ entitled: false, quotes: [quote('0.00')] }))).toBe(
      'readOnly',
    );
  });

  it('says the overdue payment is no longer chased once vendors is lost', () => {
    expect(t('eventBudget.noLongerChased')).toBe('No longer chased.');
  });
});

describe('figures that did not update after a server error (sc-93 #136337)', () => {
  it('shows no strip while live', () => {
    expect(staleOf({ live: true, getting: false, failed: false })).toBeNull();
  });

  it('says no connection, with no Try again, when the connection is lost', () => {
    expect(staleOf({ live: false, getting: false })).toEqual({
      notUpdated: false,
      tryAgain: false,
      getting: false,
    });
    expect(staleOf({ live: false, getting: true })?.tryAgain).toBe(false);
  });

  it('says did not update, with Try again until it is tapped', () => {
    expect(staleOf({ live: false, getting: false, failed: true })).toEqual({
      notUpdated: true,
      tryAgain: true,
      getting: false,
    });
    expect(staleOf({ live: false, getting: true, failed: true })).toEqual({
      notUpdated: true,
      tryAgain: false,
      getting: true,
    });
  });

  it('keeps the age in the words, on the Budget and on Due now', () => {
    const at = { time: '09:32', age: '4 minutes ago' };
    expect(t('eventBudget.notUpdated', at)).toBe(
      'The budget did not update. Figures as of 09:32, 4 minutes ago.',
    );
    expect(t('eventBudget.dueNow.notUpdated', at)).toBe(
      'The payments did not update. Payments as of 09:32, 4 minutes ago.',
    );
    expect(t('eventBudget.markingWhenCurrent')).toBe(
      'Marking paid comes back once the figures are up to date.',
    );
    expect(t('eventBudget.dueNow.whenCurrent')).toBe(
      'Marking paid comes back once these payments are up to date.',
    );
  });
});
