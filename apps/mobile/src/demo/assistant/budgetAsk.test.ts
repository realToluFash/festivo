import { describe, expect, it } from 'vitest';

import { startOf } from './assistantModel.ts';
import {
  BA,
  NOT_KNOWN_LINES,
  NO_DAY_LINES,
  Q_HUGE,
  Q_REMOVE,
  budgetReplyOf,
  changeOf,
  costCard,
  headlineOf,
  movedWords,
  spokenCard,
} from './budgetAsk.ts';

describe('sc-108 in the app', () => {
  it('answers a draft with the web, proposing nothing, having looked at the budget it was sent', () => {
    expect(budgetReplyOf(BA.draftAsked, true)).toEqual({
      words: [BA.onComputer],
      cost: null,
      lookedAt: ['the budget'],
    });
    expect(budgetReplyOf(BA.draftAsked, false)?.lookedAt).toEqual([]);
  });

  it('prices 20 more guests on If all come only, from sc-86’s heads if all come', () => {
    const card = costCard('guests', 20);

    expect(headlineOf(card)).toBe('+£1,800');
    expect(card.lands).toBe('If all come');
    expect(card.askedAs).toBe('20 more guests invited, 142 to 162. Coming stays at 96.');
    expect(card.moved.map((one) => [one.name, movedWords(card, one), changeOf(one)])).toEqual([
      ['Dinner', '133 → 153 if all come · £68 a head', '+£1,360'],
      ['Drinks package', '133 → 153 if all come · £22 a head', '+£440'],
    ]);
  });

  it('prices one more day on both figures', () => {
    const card = costCard('days', 1);

    expect(headlineOf(card)).toBe('+£2,100');
    expect(card.lands).toBe('Settled and if all come');
    expect(movedWords(card, card.moved[0]!)).toBe('3 → 4 days · £2,100 a day');
  });

  it('says No change when nothing is counted per day', () => {
    expect(headlineOf(costCard('days', 1, NO_DAY_LINES))).toBe('No change');
  });

  it('says At least when a cost it moves has no price', () => {
    const card = costCard('guests', 20, NOT_KNOWN_LINES);

    expect(headlineOf(card)).toBe('At least +£1,360, full cost not known');
    expect(card.unknown).toEqual(['Drinks package']);
  });

  it('reads the headline aloud as drawn, with Up by only on a plain rise', () => {
    expect(spokenCard(costCard('guests', 20))).toMatch(/^Up by \+£1,800, If all come\./u);
    expect(spokenCard(costCard('guests', 20, NOT_KNOWN_LINES))).toMatch(
      /^At least \+£1,360, full cost not known, If all come\./u,
    );
  });

  it('answers a cost question typed by hand, without its question mark or case', () => {
    expect(budgetReplyOf('  what would 20 more guests cost ', true)).toEqual(
      budgetReplyOf(BA.costChips[0], true),
    );
    expect(budgetReplyOf('What would one more day cost', true)?.cost?.kind).toBe('days');
  });

  it('gives no figure for a change sc-86 cannot take or refuses', () => {
    expect(budgetReplyOf(Q_REMOVE, true)?.words).toEqual([BA.unmatched]);
    expect(budgetReplyOf(Q_REMOVE, true)?.lookedAt).toEqual(['the budget']);
    expect(budgetReplyOf(Q_HUGE, true)?.words).toEqual([BA.couldNotCost, BA.overLimit]);
    expect(budgetReplyOf(Q_REMOVE, true)?.cost).toBeNull();
    expect(budgetReplyOf(Q_HUGE, true)?.cost).toBeNull();
  });

  it('cannot see the budget without budget.read, and Looked at lists nothing', () => {
    expect(budgetReplyOf(BA.costChips[0], false)).toEqual({
      words: [BA.cannotSee],
      cost: null,
      lookedAt: [],
    });
  });

  it('opens each state in its area, with the chips only where the budget can be read', () => {
    expect(startOf('costAnswered').area).toBe('budget');
    expect(startOf('costNoRead').area).toBe('guests');
    expect(startOf('costNoRead').budget?.seesBudget).toBe(false);
    expect(startOf('answered').budget).toBeNull();
    expect(startOf('onComputer').turns[0]?.cost).toBeNull();
    expect(startOf('costDays').turns[0]?.cost?.kind).toBe('days');
  });

  it('leaves another question to sc-3983’s answers', () => {
    expect(budgetReplyOf('Who hasn’t replied yet?', true)).toBeNull();
  });
});
