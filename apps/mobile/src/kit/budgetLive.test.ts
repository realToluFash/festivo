import {
  type AgainstPlan,
  type BudgetCeiling,
  type BudgetLine,
  type DuePayment,
  type EventBudget,
  type EventQuotes,
  asEventPayers,
} from '@soirely/api-client';
import { liveWords } from '@soirely/domain';
import { createInstance } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import { movedOf } from './budgetLive.ts';
import type { BudgetFigures } from './budgetStore.ts';
import { budgetWords } from './budgetView.ts';

const i18n = createInstance();
const t = budgetWords(i18n.t.bind(i18n));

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

const budget = (over: Partial<EventBudget> = {}): EventBudget =>
  ({
    currency: 'GBP',
    confirmed: '6528.00',
    potential: '9656.00',
    perHead: {
      confirmed: { amount: '68.00', heads: 96 },
      potential: { amount: '68.00', heads: 142 },
    },
    notPriced: 0,
    lines: [line()],
    ceiling: { whole: null, categories: [] },
    ...over,
  }) as EventBudget;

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

const plan = (paid: string): AgainstPlan =>
  ({
    entitled: true,
    currency: 'GBP',
    planned: '19000.00',
    committed: '17500.00',
    paid,
    outstanding: '12800.00',
  }) as AgainstPlan;

const figures = (
  over: { budget?: EventBudget; paid?: string; due?: DuePayment[] } = {},
): BudgetFigures => ({
  budget: over.budget ?? budget(),
  plan: plan(over.paid ?? '0.00'),
  quotes: { currency: 'GBP', timeZone: 'Europe/London', due: over.due ?? [due()] } as EventQuotes,
  payers: asEventPayers({ currency: 'GBP' }),
  at: '2026-12-07T09:32:00Z',
});

describe('the live line (sc-93, Decided 7 Dec 2026): the web’s sentence, naming nobody', () => {
  it('says a rate changed and how the settled total moved, without “in another tab”', () => {
    const words = liveWords(
      t,
      budget(),
      budget({
        confirmed: '7008.00',
        lines: [line({ rate: '73.00', cost: { confirmed: '7008.00', potential: '10366.00' } })],
      }),
      'en-GB',
    );

    expect(words).toBe('Dinner was changed, so the settled total went up by £480.');
    expect(words).not.toContain('another tab');
  });

  it('says a cost was added, removed or priced', () => {
    const flowers = line({
      id: 'flowers',
      label: 'Flowers',
      basis: 'fixed',
      rate: null,
      amount: '900.00',
    });

    expect(liveWords(t, budget(), budget({ lines: [line(), flowers] }), 'en-GB')).toBe(
      'Flowers was added, so the total is the same.',
    );
    expect(liveWords(t, budget(), budget({ confirmed: '0.00', lines: [] }), 'en-GB')).toBe(
      'Dinner was removed, so the settled total went down by £6,528.',
    );
    expect(
      liveWords(t, budget({ lines: [line({ notPriced: true, rate: null })] }), budget(), 'en-GB'),
    ).toBe('Dinner was priced at £68.00 a head, so the total is the same.');
  });

  it('says a cost the web’s Undo put back was put back, never added (decided 19 Nov)', () => {
    const was = budget({ confirmed: '0.00', lines: [] });

    expect(liveWords(t, was, budget(), 'en-GB', new Set(['dinner']))).toBe(
      'Dinner was put back, so the settled total went up by £6,528.',
    );
  });

  it('says the guest counts moved', () => {
    const more = budget({
      confirmed: '6664.00',
      perHead: {
        confirmed: { amount: '68.00', heads: 98 },
        potential: { amount: '68.00', heads: 142 },
      },
    });

    expect(liveWords(t, budget(), more, 'en-GB')).toBe(
      '2 more guests said yes, so the settled total went up by £136.',
    );
  });

  it('names the upper figure when only it moved, up and down, and never by £0 (sc-160227)', () => {
    const invited = budget({ potential: '9736.00' });

    expect(liveWords(t, budget(), invited, 'en-GB')).toBe(
      'The guest counts changed, so the settled total is the same and the upper figure went up by £80.',
    );
    expect(liveWords(t, invited, budget(), 'en-GB')).toBe(
      'The guest counts changed, so the settled total is the same and the upper figure went down by £80.',
    );
    expect(liveWords(t, budget(), budget({ potential: '9656.40' }), 'en-GB')).toBe(
      'The guest counts changed, so the total is the same.',
    );
  });

  it('says nothing for a payment marked paid elsewhere, which only washes', () => {
    const was = figures();
    const now = figures({ paid: '840.00', due: [] });

    expect(liveWords(t, was.budget, now.budget, 'en-GB')).toBeNull();
    expect(movedOf(was, now)).toMatchObject({
      plan: true,
      due: true,
      perHead: false,
      range: false,
    });
  });
});

describe('what washes: only what moved', () => {
  it('washes the changed cost and the totals it moved, not the rest', () => {
    const was = figures({
      budget: budget({ lines: [line(), line({ id: 'cake', label: 'Cake' })] }),
    });
    const now = figures({
      budget: budget({
        confirmed: '7008.00',
        perHead: {
          confirmed: { amount: '73.00', heads: 96 },
          potential: { amount: '73.00', heads: 142 },
        },
        lines: [
          line({ rate: '73.00', cost: { confirmed: '7008.00', potential: '10366.00' } }),
          line({ id: 'cake', label: 'Cake' }),
        ],
      }),
    });
    const moved = movedOf(was, now);

    expect([...moved.lines]).toEqual(['dinner']);
    expect(moved).toMatchObject({ perHead: true, range: true, plan: false, due: false });
  });

  it('washes nothing when the figures came back as they were', () => {
    const moved = movedOf(figures(), figures());

    expect(moved.lines.size).toBe(0);
    expect(moved.categories.size).toBe(0);
    expect(moved).toMatchObject({
      perHead: false,
      plan: false,
      due: false,
      range: false,
      ceiling: false,
    });
  });
});

describe('what washes when a ceiling moves elsewhere (sc-90, Live): no sentence, the band and the category heads', () => {
  const held = (amount: string, state: 'within' | 'close' = 'within') => ({
    amount,
    state,
    confirmed: '6528.00',
    potential: '9656.00',
  });
  const holding = (ceiling: BudgetCeiling) => figures({ budget: budget({ ceiling }) });
  const none = holding({ whole: null, categories: [] });

  it('washes the band when the whole event’s ceiling is set, changed or its state flips', () => {
    const set = holding({ whole: held('22000.00'), categories: [] });
    const closer = holding({ whole: held('22000.00', 'close'), categories: [] });

    expect(movedOf(none, set).ceiling).toBe(true);
    expect(movedOf(set, closer).ceiling).toBe(true);
    expect(movedOf(set, none).ceiling).toBe(true);
    expect(movedOf(set, set).ceiling).toBe(false);
    expect(liveWords(t, none.budget, set.budget, 'en-GB')).toBeNull();
  });

  it('washes only the category heads whose ceiling or state moved, not the rest', () => {
    const was = holding({
      whole: null,
      categories: [
        { category: 'flowers', ...held('1000.00') },
        { category: 'venue', ...held('8000.00') },
      ],
    });
    const now = holding({
      whole: null,
      categories: [
        { category: 'flowers', ...held('1000.00', 'close') },
        { category: 'venue', ...held('8000.00') },
        { category: 'catering', ...held('7000.00') },
      ],
    });
    const moved = movedOf(was, now);

    expect([...moved.categories].sort()).toEqual(['catering', 'flowers']);
    expect(moved.ceiling).toBe(false);
    expect(moved.lines.size).toBe(0);
    expect([...movedOf(now, none).categories].sort()).toEqual(['catering', 'flowers', 'venue']);
  });
});
