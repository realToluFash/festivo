import i18next from 'i18next';
import {
  type BudgetLine,
  type MovedLine,
  type WhatIf,
  askedAsWords,
  costCardOf,
  costRefusalWords,
  headlineWords,
  movedWords,
  rateFigure,
} from '@soirely/api-client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import '../../../i18n/index.ts';
import {
  addedAtWords,
  budgetCardOf,
  budgetResources,
  draftOfferOf,
  pendingOf,
  refusedStale,
  settledBudgetOutcome,
  sourceWords,
  staleWords,
  undone,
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

  it('hands an undone line back as pending, or refused once the draft is stale', () => {
    const accepted = withFates(card, [first ?? ''], (line) => ({
      ...line,
      fate: 'accepted',
      lineId: 'l1',
    }));
    expect(undone(accepted, [first ?? '']).lines[0]).toMatchObject({
      fate: 'pending',
      lineId: null,
    });

    const stale = refusedStale(accepted, [
      { lineId: 'b9', label: 'Band', at: '2026-12-13T14:05:00Z' },
    ]);
    expect(undone(stale, [first ?? '']).lines.map((one) => one.fate)).toEqual([
      'refused',
      'refused',
    ]);
    expect(pendingOf(undone(stale, [first ?? '']))).toEqual([]);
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
      'I could not cost that change. The event has 2 days now, so that would take it below 0.',
    ],
    [
      { costed: false, reason: 'below_zero', change: 'tables', count: 1 },
      'I could not cost that change. The event has 1 table now, so that would take it below 0.',
    ],
    [{ costed: false, reason: 'refused' }, 'I could not cost that change.'],
  ])('reads %o with no figure', (result, said) => {
    expect(costRefusalWords(t, costCardOf(result))).toBe(said);
  });
});

const moved = (delta: string) => ({ from: '0.00', to: delta, delta });

const whatIf = (settled: string, ifAll: string, over: Partial<WhatIf> = {}): WhatIf => ({
  currency: 'GBP',
  confirmed: moved(settled),
  potential: moved(ifAll),
  fullCostKnown: true,
  lines: [movedLine({})],
  ceiling: null,
  ...over,
});

function movedLine(over: Partial<MovedLine>): MovedLine {
  return {
    id: 'dinner',
    label: 'Dinner',
    category: 'catering',
    basis: 'per_head',
    quantity: { confirmed: { from: 96, to: 96 }, potential: { from: 133, to: 153 }, reason: null },
    known: true,
    cost: { confirmed: moved('0.00'), potential: moved('1360.00') },
    ...over,
  };
}

const rate = (over: Partial<BudgetLine>) =>
  ({ rate: '68.00', amount: null, ...over }) as BudgetLine;

describe('the figure a cost answer lands on', () => {
  it.each([
    ['guests added move only If all come', whatIf('0.00', '1800.00'), '+£1,800', 'If all come'],
    ['a day moves both', whatIf('2100.00', '2100.00'), '+£2,100', 'Settled and if all come'],
    [
      'a cost with no price says At least',
      whatIf('0.00', '1360.00', { fullCostKnown: false }),
      'At least +£1,360, full cost not known',
      'If all come',
    ],
    [
      'two figures moved apart are both given',
      whatIf('900.00', '2260.00'),
      '+£900 settled · +£2,260 if all come',
      null,
    ],
    ['a change that moves no line', whatIf('0.00', '0.00', { lines: [] }), 'No change', null],
  ])('%s', (_, answer, figure, lands) => {
    const said = headlineWords(t, answer, 'en-GB');
    expect(said.figure).toBe(figure);
    expect(said.lands).toBe(lands);
  });

  it('says which way a fall goes', () => {
    expect(headlineWords(t, whatIf('-450.00', '-450.00'), 'en-GB')).toEqual({
      figure: '-£450',
      lands: 'Settled and if all come',
      up: false,
    });
  });
});

describe('how a cost question was asked', () => {
  const costed = (changes: Partial<Record<string, number>>) =>
    costCardOf({
      costed: true,
      ...whatIf('0.00', '1800.00'),
      asked: { changes, now: { guests: 142, tables: 12, staff_hours: 40, days: 3, coming: 96 } },
    });

  it('gives guests added from the invited list, with coming unchanged', () => {
    const card = costed({ guests: 20 });
    expect(card.kind).toBe('costed');
    if (card.kind !== 'costed') return;
    expect(askedAsWords(t, card)).toBe('20 more guests invited, 142 to 162. Coming stays at 96.');
  });

  it('gives fewer days from the event’s count', () => {
    const card = costed({ days: -1 });
    if (card.kind !== 'costed') throw new Error('not costed');
    expect(askedAsWords(t, card)).toBe('1 fewer day, 3 to 2.');
  });
});

describe('a line a cost question moved', () => {
  it('counts a per-head line at heads if all come, with its rate', () => {
    expect(movedWords(t, movedLine({}), rate({}), 'GBP', 'en-GB')).toEqual({
      counts: '133 → 153 if all come · £68 a head',
      change: '+£1,360',
    });
  });

  it('counts a per-table line on the settled figure when that moved', () => {
    const line = movedLine({
      basis: 'per_table',
      quantity: { confirmed: { from: 8, to: 10 }, potential: { from: 12, to: 14 }, reason: null },
      cost: { confirmed: moved('900.00'), potential: moved('900.00') },
    });
    expect(movedWords(t, line, rate({ rate: '450.00' }), 'GBP', 'en-GB')).toEqual({
      counts: '8 → 10 tables · £450 a table',
      change: '+£900',
    });
  });

  it('gives both changes when the line moved its figures apart', () => {
    const line = movedLine({
      basis: 'per_day',
      quantity: { confirmed: { from: 3, to: 4 }, potential: { from: 3, to: 4 }, reason: null },
      cost: { confirmed: moved('900.00'), potential: moved('2260.00') },
    });
    expect(movedWords(t, line, null, 'GBP', 'en-GB')).toEqual({
      counts: '3 → 4 days',
      change: '+£900 settled · +£2,260 if all come',
    });
  });

  it('reads no change in money for a line with no price', () => {
    expect(movedWords(t, movedLine({ known: false, cost: null }), null, 'GBP', 'en-GB')).toEqual({
      counts: '133 → 153 if all come',
      change: null,
    });
  });
});

describe('the costs a stale draft names', () => {
  afterEach(() => vi.useRealTimers());

  it('shows only the time for a cost added today in the event’s zone', () => {
    const now = new Date('2026-12-13T10:00:00Z');
    expect(addedAtWords('2026-12-12T23:30:00Z', 'Africa/Lagos', 'en-GB', now)).toBe('00:30');
    expect(addedAtWords('2026-12-12T23:30:00Z', 'Europe/London', 'en-GB', now)).toBe(
      '12 Dec, 23:30',
    );
  });

  it('names one cost, counts many, and names none when nothing was added', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-13T15:00:00Z'));
    const venue = { lineId: 'l1', label: 'Venue hire', at: '2026-12-13T14:05:00Z' };
    const flowers = { lineId: 'l2', label: 'Flowers', at: '2026-12-13T14:20:00Z' };

    expect(staleWords(t, [venue], 'Europe/London', 'en-GB')).toBe(
      'The budget changed after this was drafted. Venue hire was added at 14:05.',
    );
    expect(staleWords(t, [venue, flowers], 'Europe/London', 'en-GB')).toBe(
      'The budget changed after this was drafted. 2 costs were added, the last at 14:20.',
    );
    expect(staleWords(t, [], 'Europe/London', 'en-GB')).toBe(
      'The budget changed after this was drafted.',
    );
  });
});
