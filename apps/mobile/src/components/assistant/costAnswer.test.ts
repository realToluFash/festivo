import { readFileSync } from 'node:fs';

import type { BudgetLine } from '@soirely/api-client';
import type { Translate } from '@soirely/domain';
import { describe, expect, it } from 'vitest';

import { budgetResources, costTurnOf, costTurnWords } from './costAnswer.ts';

const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');
const state = read('./EventAssistant.tsx');
const parts = read('./AssistantParts.tsx');
const screen = read('../EventScreen.tsx');
const en = JSON.parse(read('../../i18n/locales/en.json')) as {
  budgetAssist: Record<string, unknown>;
};

const said: Translate = ((key: string, values?: Record<string, unknown>) =>
  values == null ? key : `${key}${JSON.stringify(values)}`) as Translate;

const moved = (delta: string) => ({ from: '0.00', to: delta, delta });

const costed = {
  costed: true,
  currency: 'GBP',
  confirmed: moved('0.00'),
  potential: moved('1360.00'),
  fullCostKnown: true,
  ceiling: null,
  lines: [
    {
      id: 'dinner',
      label: 'Dinner',
      category: 'catering',
      basis: 'per_head',
      quantity: {
        confirmed: { from: 96, to: 96 },
        potential: { from: 133, to: 153 },
        reason: null,
      },
      known: true,
      cost: { confirmed: moved('0.00'), potential: moved('1360.00') },
    },
  ],
  asked: {
    changes: { guests: 20 },
    now: { guests: 142, tables: 12, staff_hours: 0, days: 1, coming: 96 },
  },
};

const line = (id: string, rate: string) => ({ id, rate, amount: null }) as BudgetLine;

describe('a cost answer in the app (sc-108)', () => {
  it('reads the budget alone, never its past rates, since the app drafts nothing', () => {
    expect(budgetResources('e1')).toEqual(['soirely://events/e1', 'soirely://events/e1/budget']);
  });

  it('keeps the rate of each line the answer moved, and no other', () => {
    const turn = costTurnOf(costed, [line('dinner', '68.00'), line('flowers', '400.00')]);

    expect(turn.card.kind).toBe('costed');
    expect(turn.rates).toEqual({ dinner: { rate: '68.00', amount: null } });
  });

  it('says the refusal and no figure for a change sc-86 cannot take', () => {
    const turn = costTurnOf({ costed: false, reason: 'unmatched' }, []);

    expect(turn.card).toEqual({ kind: 'unmatched' });
    expect(costTurnWords(said, turn, 'en-GB')).toBe('budgetAssist.unmatched');
  });

  it('reads the sentence, then the headline and the figure it lands on', () => {
    const words = costTurnWords(said, costTurnOf(costed, []), 'en-GB');

    expect(words.startsWith('budgetAssist.figuresOurs +£1,360, budgetAssist.ifAllCome.')).toBe(
      true,
    );
  });

  it('asks in Budget’s own context, and costs a question in every area', () => {
    expect(state).toMatch(/inBudget\s*\?\s*BUDGET_CONTEXT/u);
    expect(state).toMatch(/call\?\.name === COST_TOOL/u);
    expect(state).toMatch(/costChips: on && inBudget/u);
    expect(parts).toMatch(/assistant\.costChips &&/u);
    expect(screen).toMatch(
      /readsBudget=\{event\?\.permissions\.includes\('budget\.read'\) === true\}/u,
    );
  });

  it('has every string the card reads', () => {
    expect(Object.keys(en.budgetAssist)).toEqual(
      expect.arrayContaining(['figuresOurs', 'askedAs', 'whatItUsed', 'notKnown', 'costChip']),
    );
  });
});
