import i18next from 'i18next';
import { describe, expect, it } from 'vitest';

import '../../../i18n/index.ts';
import {
  budgetCardOf,
  budgetResources,
  costCardOf,
  costRefusalWords,
  draftOfferOf,
  pendingOf,
  rateFigure,
  refusedStale,
  settledBudgetOutcome,
  sourceWords,
  withFates,
} from './budgetAssist.ts';

const t = i18next.getFixedT('en');

const part = (over: Record<string, unknown> = {}) => ({
  name: 'Canapés',
  category: 'catering',
  basis: 'per_head',
  rate: '13.00',
  source: 'history',
  events: 4,
  fromEvent: '',
  low: '12.00',
  high: '14.00',
  ...over,
});

const cardOf = (parts: unknown[], leftOut: unknown[] = []) =>
  budgetCardOf({ interactionId: 'i1' }, 'c1', { parts, leftOut }, 'GBP');

describe('budgetCardOf', () => {
  it('keeps each part as a pending line and drops a part it cannot read', () => {
    const card = cardOf(
      [part(), part({ basis: 'per_staff_hour' }), part({ name: 'Venue hire', basis: 'fixed' })],
      [{ part: { name: ' Staff ' }, reason: 'staff hours are costed from Staff rates' }],
    );

    expect(card.lines.map((one) => [one.name, one.basis, one.fate])).toEqual([
      ['Canapés', 'per_head', 'pending'],
      ['Venue hire', 'fixed', 'pending'],
    ]);
    expect(card.leftOut).toEqual([
      { name: 'Staff', reason: 'staff hours are costed from Staff rates' },
    ]);
  });
});

describe('the outcome a draft records', () => {
  const card = cardOf([part(), part({ name: 'Centrepieces', basis: 'per_table' })]);
  const [first, second] = card.lines.map((one) => one.key);

  it('records nothing while a line is pending', () => {
    expect(settledBudgetOutcome(card)).toBeNull();
  });

  it.each([
    [['accepted', 'accepted'], 'accepted'],
    [['accepted', 'discarded'], 'partly_accepted'],
    [['discarded', 'discarded'], 'discarded'],
  ] as const)('reads %o as %s', ([one, two], outcome) => {
    const settled = withFates(
      withFates(card, [first ?? ''], (line) => ({ ...line, fate: one })),
      [second ?? ''],
      (line) => ({ ...line, fate: two }),
    );

    expect(settledBudgetOutcome(settled)).toBe(outcome);
  });

  it('leaves a stale refusal to the server, and refuses every pending line with it', () => {
    const accepted = withFates(card, [first ?? ''], (line) => ({ ...line, fate: 'accepted' }));
    const stale = refusedStale(accepted, [
      { lineId: 'b9', label: 'Band', at: '2026-12-13T14:05:00Z' },
    ]);

    expect(stale.lines.map((one) => one.fate)).toEqual(['accepted', 'refused']);
    expect(pendingOf(stale)).toEqual([]);
    expect(settledBudgetOutcome(stale)).toBeNull();
  });
});

describe('draftOfferOf', () => {
  const tools = (on: boolean, names = ['cost_change', 'propose_budget_lines']) => ({
    tools: names,
    drafting: {
      on,
      backOn: null,
      includedLeft: 3,
      includedTotal: 5,
      creditsPerDraft: 13,
      creditsLeft: 0,
    },
  });

  it('offers no draft to a reader who cannot manage the budget', () => {
    expect(draftOfferOf({ manage: false, tools: tools(true) as never, card: null })).toBeNull();
  });

  it('takes the chip away while a draft is pending, and disables it out of credits', () => {
    expect(draftOfferOf({ manage: true, tools: tools(true) as never, card: null })).toBe('chip');
    expect(
      draftOfferOf({ manage: true, tools: tools(true) as never, card: cardOf([part()]) }),
    ).toBe('pending');
    expect(draftOfferOf({ manage: true, tools: tools(false) as never, card: null })).toBe('out');
  });
});

describe('budgetResources', () => {
  it('sends past rates only with a draft', () => {
    expect(budgetResources('e1', false)).toEqual([
      'soirely://events/e1',
      'soirely://events/e1/budget',
    ]);
    expect(budgetResources('e1', true)).toContain('soirely://events/e1/budget/history');
  });
});

describe('where a rate came from', () => {
  const line = (over: Record<string, unknown>) => cardOf([part(over)]).lines[0]!;

  it('names a pattern by the event type, with its range and middle', () => {
    expect(sourceWords(t, line({}), 'wedding', 'GBP', 'en-GB')).toEqual({
      source: 'From your 4 past weddings',
      detail: '£12 to £14 a head, £13 in the middle.',
    });
  });

  it('names the one event a rate came from when there are too few', () => {
    expect(
      sourceWords(
        t,
        line({ events: 1, fromEvent: 'the Bello wedding' }),
        'wedding',
        'GBP',
        'en-GB',
      ),
    ).toEqual({ source: 'From the Bello wedding', detail: '1 event. Not a pattern yet.' });
  });

  it('calls a rate with no history a guess', () => {
    expect(sourceWords(t, line({ source: 'guess' }), 'wedding', 'GBP', 'en-GB')).toEqual({
      source: 'A guess',
      detail: null,
    });
  });

  it('drops the pence only from a whole amount', () => {
    expect(rateFigure('48.00', 'GBP', 'en-GB')).toBe('£48');
    expect(rateFigure('12.50', 'GBP', 'en-GB')).toBe('£12.50');
  });
});

describe('a cost question sc-86 did not cost', () => {
  it.each([
    [
      { costed: false, reason: 'unmatched' },
      'I can cost guests added, tables, staff hours or days. That change is not one of them.',
    ],
    [
      { costed: false, reason: 'too_large', change: 'guests', most: 100000 },
      'I could not cost that change. A change can be 100,000 at most, either way.',
    ],
    [
      { costed: false, reason: 'below_zero', change: 'days', count: 2 },
      'I could not cost that change. There are 2 days.',
    ],
    [{ costed: false, reason: 'refused' }, 'I could not cost that change.'],
  ])('reads %o with no figure', (result, said) => {
    expect(costRefusalWords(t, costCardOf(result))).toBe(said);
  });
});
