import { describe, expect, it } from 'vitest';

import { COST_LINES, totals } from './budget.ts';
import { headline, whatIf } from './decide.ts';
import {
  ADDED_MEANWHILE,
  PAST,
  RAW_COLD,
  RAW_MIXED,
  RAW_NOTHING,
  REASONS,
  TWO_COSTS,
  WEDDING_EVENT,
  acceptedOf,
  costLineWords,
  countedTotals,
  draftOf,
  everyDiscarded,
  changeOf,
  costAnswer,
  headlineOf,
  historyOf,
  lookedAtHistory,
  medianOf,
  movedWords,
  movesNothing,
  nameKey,
  pendingOf,
  proposalsOf,
  refusedStale,
  sourceWords,
  withFates,
} from './budgetDraft.ts';

const mixed = () => proposalsOf(RAW_MIXED, TWO_COSTS, WEDDING_EVENT, PAST);
const line = (name: string) => {
  const found = mixed().lines.find((one) => one.name === name);
  if (found == null) throw new Error(name);
  return found;
};

describe('which past events count', () => {
  it('counts concluded, readable events in this currency and of this type', () => {
    expect(historyOf(WEDDING_EVENT, PAST).map((one) => one.id)).toEqual([
      'bello',
      'okafor',
      'hart',
      'adeyemi',
    ]);
  });

  it('counts every type for an Other event', () => {
    expect(historyOf({ type: 'other', currency: 'GBP' }, PAST).map((one) => one.id)).toContain(
      'gala',
    );
  });

  it('matches a name with case, accents and surrounding spaces ignored', () => {
    expect(nameKey(' Canapés ')).toBe(nameKey('canapes'));
    expect(nameKey('Main Course')).toBe(nameKey('main course'));
  });
});

describe('the rate history gives', () => {
  it('takes the middle rate of 3', () => {
    expect(medianOf([5500, 4800, 5100])).toBe(5100);
  });

  it('takes the mean of the two middle rates of 4, rounded half up to the penny', () => {
    expect(medianOf([1200, 1800, 1400, 1500])).toBe(1450);
    expect(medianOf([1000, 1001, 2000, 3000])).toBe(1501);
  });

  it('replaces the model’s rate with the median of 3 or more events', () => {
    expect(line('Main course').rate).toBe(5100);
    expect(sourceWords(line('Main course'), 'GBP')).toEqual({
      source: 'From your 3 past weddings',
      detail: '£48 to £55 a head, £51 in the middle.',
    });
    expect(sourceWords(line('Canapés'), 'GBP').detail).toBe(
      '£12 to £18 a head, £14.50 in the middle.',
    );
  });

  it('takes the most recent rate over 1 or 2 events, and names that event', () => {
    expect(line('Centrepieces').rate).toBe(4500);
    expect(sourceWords(line('Centrepieces'), 'GBP')).toEqual({
      source: 'From the Bello wedding',
      detail: '1 event. Not a pattern yet.',
    });
  });

  it('keeps the model’s rate as a guess with no history, by the day too', () => {
    expect(line('Marquee hire')).toMatchObject({ rate: 120000, basis: 'perDay' });
    expect(sourceWords(line('Marquee hire'), 'GBP')).toEqual({ source: 'A guess', detail: null });
  });

  it('reads past events, not past weddings, on an Other event', () => {
    const other = proposalsOf(RAW_MIXED, TWO_COSTS, { type: 'other', currency: 'GBP' }, PAST);
    const main = other.lines.find((one) => one.name === 'Main course');
    expect(main?.rate).toBe(4950);
    expect(main == null ? null : sourceWords(main, 'GBP').source).toBe('From 4 past events');
  });

  it('makes every rate a guess with no history', () => {
    const cold = proposalsOf(RAW_COLD, [], WEDDING_EVENT, []);
    expect(cold.lines.every((one) => one.source.kind === 'guess')).toBe(true);
  });
});

describe('what the server leaves out', () => {
  it('leaves out a cost the budget has, a rate finer than a penny and staff hours, with their reasons', () => {
    expect(mixed().leftOut).toEqual([
      { name: 'Photographer', reason: REASONS.inBudget },
      { name: 'Late-night snacks', reason: REASONS.incomplete },
      { name: 'Bar staff', reason: REASONS.staffHours },
    ]);
  });

  it('leaves out a Per staff hour line before any other check, and keeps a Staffing cost on another basis', () => {
    const staff = { name: 'Bar staff', category: 'staffing', basis: 'perStaffHour' } as const;
    const found = proposalsOf([{ ...staff, rate: 0 }], [{ ...staff }], WEDDING_EVENT, PAST);
    expect(found.leftOut).toEqual([{ name: 'Bar staff', reason: REASONS.staffHours }]);
    expect(line('Security')).toMatchObject({ category: 'staffing', basis: 'fixed', rate: 45000 });
    expect(proposalsOf(RAW_COLD, [], WEDDING_EVENT, []).leftOut).toEqual([]);
  });

  it('proposes no Per staff hour line, and history has no staff-hour rate to give', () => {
    expect(mixed().lines.some((one) => one.basis === 'perStaffHour')).toBe(false);
    expect(PAST.flatMap((one) => one.costs).some((one) => one.basis === 'perStaffHour')).toBe(
      false,
    );
  });

  it('leaves out a rate of 0', () => {
    const found = proposalsOf(RAW_NOTHING, TWO_COSTS, WEDDING_EVENT, PAST);
    expect(found.lines).toEqual([]);
    expect(found.leftOut.map((one) => one.reason)).toEqual([REASONS.inBudget, REASONS.incomplete]);
  });

  it('names a left-out line as it names a kept one, trimmed', () => {
    const raws = RAW_NOTHING.map((one) => ({ ...one, name: `${one.name} ` }));
    const found = proposalsOf(raws, TWO_COSTS, WEDDING_EVENT, PAST);
    expect(found.leftOut.map((one) => one.name)).toEqual(['Room hire', 'Videographer']);
  });
});

describe('a draft', () => {
  it('counts no pending line in the totals', () => {
    const draft = draftOf(mixed());
    expect(countedTotals(TWO_COSTS, draft)).toEqual(countedTotals(TWO_COSTS, null));
  });

  it('counts an accepted line and stops counting it after Undo', () => {
    const draft = draftOf(mixed());
    const id = line('Main course').id;
    const accepted = withFates(draft, [id], 'accepted');
    expect(countedTotals(TWO_COSTS, accepted).ifAll - countedTotals(TWO_COSTS, null).ifAll).toBe(
      5100 * 133,
    );
    expect(pendingOf(withFates(accepted, [id], 'pending'))).toHaveLength(6);
  });

  it('refuses every pending line once stale, and keeps the accepted ones', () => {
    const draft = withFates(draftOf(mixed()), [line('Main course').id], 'accepted');
    const stale = refusedStale(draft);
    expect(stale.stale).toBe(true);
    expect(pendingOf(stale)).toEqual([]);
    expect(acceptedOf(stale).map((one) => one.name)).toEqual(['Main course']);
  });

  it('knows when everything was discarded', () => {
    const draft = draftOf(mixed());
    expect(
      everyDiscarded(
        withFates(
          draft,
          draft.lines.map((one) => one.id),
          'discarded',
        ),
      ),
    ).toBe(true);
  });

  it('a line someone else added is not a draft line', () => {
    expect(ADDED_MEANWHILE.id).not.toMatch(/^p\d/u);
  });
});

describe('the panel’s words', () => {
  it('prices a draft before it is asked for', () => {
    expect(costLineWords({ total: 100, included: 12, credits: 240 })).toBe(
      '12 of 100 included drafts left this month · questions are free',
    );
    expect(costLineWords({ total: 100, included: 0, credits: 240 })).toBe(
      'A draft costs 13 credits · 240 credits left · questions are free',
    );
  });

  it('labels the history read', () => {
    expect(lookedAtHistory(0)).toBe('no past budgets');
    expect(lookedAtHistory(1)).toBe('1 past budget');
    expect(lookedAtHistory(4)).toBe('4 past budgets');
  });
});

describe('a cost question', () => {
  it('moves each per-head cost by its rate and says how it was asked', () => {
    const cost = costAnswer('guests', 20, COST_LINES);
    expect(cost.askedAs).toBe('20 more guests invited, 142 to 162. Coming stays at 96.');
    expect(cost.answer.moved.map((one) => one.name)).toEqual(['Dinner', 'Drinks package']);
    expect(headlineOf(cost, 'GBP')).toBe('+£1,800');
    expect(movedWords(cost, cost.answer.moved[0]!, 'GBP')).toBe(
      '133 → 153 if all come · £68 a head',
    );
    expect(changeOf(cost.answer.moved[0]!, 'GBP')).toBe('+£1,360');
  });

  it('gives sc-86’s figures, not its own', () => {
    const lines = COST_LINES.map((one) => (one.id === 'dinner' ? { ...one, rate: 6850 } : one));
    const cost = costAnswer('guests', 19, lines);
    expect(cost.answer).toEqual(whatIf(19, lines));
    expect(headlineOf(cost, 'GBP')).toBe(`+${headline(cost.answer.delta)}`);
    expect(headlineOf(cost, 'GBP')).toBe('+£1,720');
  });

  it('says At least when a cost it moves has no price', () => {
    const lines = COST_LINES.map((one) => (one.id === 'drinks' ? { ...one, rate: null } : one));
    const cost = costAnswer('guests', 20, lines);
    expect(headlineOf(cost, 'GBP')).toBe('At least +£1,360, full cost not known');
    expect(cost.answer.unknown).toEqual(['Drinks package']);
  });

  it('costs a day by the day’s rate, on both figures', () => {
    const cost = costAnswer('days', 1, COST_LINES);
    expect(cost.askedAs).toBe('1 more day, 3 to 4.');
    expect(headlineOf(cost, 'GBP')).toBe('+£2,100');
    expect(cost.answer.settled - totals(COST_LINES).settled).toBe(cost.answer.delta);
  });

  it('reads No change when nothing moves', () => {
    const cost = costAnswer(
      'days',
      1,
      COST_LINES.filter((one) => one.basis !== 'perDay'),
    );
    expect(movesNothing(cost)).toBe(true);
    expect(headlineOf(cost, 'GBP')).toBe('No change');
    expect(headlineOf(costAnswer('guests', 0, COST_LINES), 'GBP')).toBe('No change');
  });

  it('prices in the event’s currency', () => {
    const cost = costAnswer('guests', 20, COST_LINES);
    expect(headlineOf(cost, 'EUR')).toBe('+€1,800');
    expect(sourceWords(line('Canapés'), 'EUR').detail).toBe(
      '€12 to €18 a head, €14.50 in the middle.',
    );
  });
});
