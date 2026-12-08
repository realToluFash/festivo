import { describe, expect, it } from 'vitest';

import {
  ceilingDifference,
  ceilingLiveWords,
  ceilingSentence,
  crossingWords,
} from './budgetCeiling.ts';

const words: Record<string, string> = {
  'ceiling.difference.less':
    'The category ceilings come to {{amount}}, {{difference}} less than the event’s ceiling.',
  'ceiling.difference.more':
    'The category ceilings come to {{amount}}, {{difference}} more than the event’s ceiling.',
  'ceiling.sentence.over': 'Settled, it is {{settled}} against {{ceiling}}.',
  'ceiling.sentence.overIfAll':
    'Settled, it is {{settled}}. If everyone comes, it would be {{ifAll}} against {{ceiling}}.',
  'ceiling.sentence.ifAll': 'If everyone comes, it would be {{ifAll}} against {{ceiling}}.',
  'ceiling.sentence.nothingYet': 'Nothing is costed here yet.',
  'ceiling.sentence.nothingAllowed': 'Nothing is costed here; one amount puts it over.',
  'ceiling.crossing.event': 'This would take the event over its ceiling.',
  'ceiling.crossing.category': 'This would take {{category}} over its ceiling.',
  'ceiling.figure.settled': 'Settled, it would be {{amount}} against {{ceiling}}.',
  'ceiling.figure.ifAll': 'If everyone comes, it would be {{amount}} against {{ceiling}}.',
  'ceiling.live.whole.set': 'The ceiling for the whole event was set in another tab at {{amount}}.',
  'ceiling.live.whole.changed':
    'The ceiling for the whole event was changed in another tab to {{amount}}.',
  'ceiling.live.whole.cleared': 'The ceiling for the whole event was cleared in another tab.',
  'ceiling.live.category.set': 'The ceiling for {{category}} was set in another tab at {{amount}}.',
  'ceiling.live.category.changed':
    'The ceiling for {{category}} was changed in another tab to {{amount}}.',
  'ceiling.live.category.cleared': 'The ceiling for {{category}} was cleared in another tab.',
  'ceiling.live.changed': 'The ceilings were changed in another tab.',
  'ceiling.live.cleared': 'The ceilings were cleared in another tab.',
};

const t = (key: string, values: Record<string, string | number> = {}) =>
  Object.entries(values).reduce(
    (said, [name, value]) => said.replace(`{{${name}}}`, String(value)),
    words[key] ?? key,
  );

describe('the difference line (sc-90, decided 8 Nov)', () => {
  it('says the category ceilings come to less, in whole units', () => {
    expect(ceilingDifference(t, 2200000, [1300000, 50000], 'GBP', 'en-GB')).toBe(
      'The category ceilings come to £13,500, £8,500 less than the event’s ceiling.',
    );
  });

  it('says nothing when they agree, with no Whole event, or with no category ceiling', () => {
    expect(ceilingDifference(t, 2200000, [2200000], 'GBP', 'en-GB')).toBeNull();
    expect(ceilingDifference(t, null, [100], 'GBP', 'en-GB')).toBeNull();
    expect(ceilingDifference(t, 2200000, [], 'GBP', 'en-GB')).toBeNull();
  });

  it('says more when they come to more, a 0 ceiling counting', () => {
    expect(ceilingDifference(t, 2200000, [2300000, 0], 'GBP', 'en-GB')).toBe(
      'The category ceilings come to £23,000, £1,000 more than the event’s ceiling.',
    );
  });

  it('shows the minor unit in both amounts when the gap is under one whole unit', () => {
    expect(ceilingDifference(t, 2200040, [2200000], 'GBP', 'en-GB')).toBe(
      'The category ceilings come to £22,000.00, £0.40 less than the event’s ceiling.',
    );
  });

  it('has no minor unit to show in yen', () => {
    expect(ceilingDifference(t, 22001, [22000], 'JPY', 'en-GB')).toBe(
      'The category ceilings come to ¥22,000, ¥1 less than the event’s ceiling.',
    );
  });
});

describe('a state’s sentence', () => {
  const held = (state: 'within' | 'close' | 'over_if_all_come' | 'over', c: string, p: string) => ({
    amount: '20000.00',
    state,
    confirmed: c,
    potential: p,
  });

  it('names the settled figure when over, and both when over only if all come', () => {
    expect(ceilingSentence(t, held('over', '20000.01', '20500'), 'GBP', 'en-GB')).toBe(
      'Settled, it is £20,000 against £20,000.',
    );
    expect(ceilingSentence(t, held('over_if_all_come', '19000', '20500'), 'GBP', 'en-GB')).toBe(
      'Settled, it is £19,000. If everyone comes, it would be £20,500 against £20,000.',
    );
    expect(ceilingSentence(t, held('close', '17000', '18000'), 'GBP', 'en-GB')).toBe(
      'If everyone comes, it would be £18,000 against £20,000.',
    );
  });

  it('says nothing is costed, and that one amount puts a 0 ceiling over', () => {
    expect(ceilingSentence(t, held('within', '0.00', '0.00'), 'GBP', 'en-GB')).toBe(
      'Nothing is costed here yet.',
    );
    expect(
      ceilingSentence(t, { ...held('close', '0.00', '0.00'), amount: '0.00' }, 'GBP', 'en-GB'),
    ).toBe('Nothing is costed here; one amount puts it over.');
  });
});

describe('sc-86’s answer’s line', () => {
  it('names the ceiling and the figure', () => {
    expect(
      crossingWords(
        t,
        { category: null, figure: 'if_all_come', total: '20788.00', ceiling: '20000.00' },
        'GBP',
        'en-GB',
      ),
    ).toEqual([
      'This would take the event over its ceiling.',
      'If everyone comes, it would be £20,788 against £20,000.',
    ]);
    expect(
      crossingWords(
        t,
        { category: 'Catering', figure: 'settled', total: '13100.00', ceiling: '13000.00' },
        'GBP',
        'en-GB',
      ),
    ).toEqual([
      'This would take Catering over its ceiling.',
      'Settled, it would be £13,100 against £13,000.',
    ]);
  });
});

describe('the live line for a ceiling (sc-90, decided 8 Dec)', () => {
  const none = { whole: null, categories: [] };
  const named = (category: string) => (category === 'venue' ? 'Venue' : category);
  const live = (was: Parameters<typeof ceilingLiveWords>[1], now: typeof was) =>
    ceilingLiveWords(t, was, now, named, 'GBP', 'en-GB');

  it('says the whole event’s ceiling was set, changed or cleared, naming no one', () => {
    expect(live(none, { whole: { amount: '22000.00' }, categories: [] })).toBe(
      'The ceiling for the whole event was set in another tab at £22,000.',
    );
    expect(
      live(
        { whole: { amount: '22000.00' }, categories: [] },
        { whole: { amount: '24000.00' }, categories: [] },
      ),
    ).toBe('The ceiling for the whole event was changed in another tab to £24,000.');
    expect(live({ whole: { amount: '22000.00' }, categories: [] }, none)).toBe(
      'The ceiling for the whole event was cleared in another tab.',
    );
  });

  it('names a category’s ceiling, with the minor unit only when the amount has one', () => {
    expect(
      live(none, { whole: null, categories: [{ category: 'venue', amount: '8000.50' }] }),
    ).toBe('The ceiling for Venue was set in another tab at £8,000.50.');
  });

  it('says the ceilings were changed, or cleared, when several moved in one save', () => {
    const both = {
      whole: { amount: '22000' },
      categories: [{ category: 'venue', amount: '8000' }],
    };
    expect(live(both, none)).toBe('The ceilings were cleared in another tab.');
    expect(
      live(both, {
        whole: { amount: '23000' },
        categories: [{ category: 'venue', amount: '9000' }],
      }),
    ).toBe('The ceilings were changed in another tab.');
    expect(
      live(
        {
          whole: { amount: '22000' },
          categories: [
            { category: 'venue', amount: '8000' },
            { category: 'flowers', amount: '1000' },
          ],
        },
        { whole: null, categories: [{ category: 'flowers', amount: '1000' }] },
      ),
    ).toBe('The ceilings were changed in another tab.');
  });

  it('says nothing when no ceiling moved', () => {
    expect(
      live(
        { whole: { amount: '22000.00' }, categories: [] },
        { whole: { amount: '22000' }, categories: [] },
      ),
    ).toBeNull();
    expect(live(none, none)).toBeNull();
  });
});
