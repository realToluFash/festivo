import { type EventPayers, type Payer, asEventPayers } from '@soirely/api-client';
import { createInstance } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import type { BudgetFigures } from './budgetStore.ts';
import {
  coverLine,
  noCostsLine,
  outOfWords,
  pageAfter,
  pairWords,
  paidShown,
  payersNews,
  payersRowLine,
  payersShow,
  shareSentence,
  stillWords,
} from './payersView.ts';

const i18n = createInstance();
const t = i18n.t.bind(i18n);

beforeAll(async () => {
  await i18n.init({
    lng: 'en',
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  });
});

const mum = (over: Partial<Payer> = {}): Payer => ({
  id: 'mum',
  name: 'Mum',
  note: 'Covering the cars',
  share: { confirmed: '1200.50', potential: '1800.25' },
  notPriced: 0,
  paid: '400.00',
  stillToCome: { confirmed: '800.50', potential: '1400.25' },
  sending: null,
  covers: [
    {
      lineId: 'cars',
      label: 'Cars',
      notPriced: false,
      part: { confirmed: '600.00', potential: '600.00' },
      how: { mode: 'one' },
    },
    {
      lineId: 'dinner',
      label: 'Dinner',
      notPriced: false,
      part: { confirmed: '600.50', potential: '1200.25' },
      how: { mode: 'percent', percent: '50.00' },
    },
  ],
  ...over,
});

const payers = (over: Partial<EventPayers> = {}): EventPayers => ({
  ...asEventPayers({ currency: 'GBP' }),
  paidShown: true,
  total: { confirmed: '9000.00', potential: '12000.00' },
  hasPayer: { confirmed: '1200.50', potential: '1800.25' },
  noPayer: { confirmed: '7799.50', potential: '10199.75', costs: 3, paid: '0' },
  payers: [mum()],
  ...over,
});

const figures = (over: Partial<EventPayers> = {}, costs = 1): BudgetFigures =>
  ({
    budget: { lines: Array.from({ length: costs }, (_, index) => ({ id: `line-${index}` })) },
    payers: payers(over),
  }) as never;

describe('the Budget tab’s Who is paying row (sc-30200)', () => {
  it('says how many payers there are and No payer yet as sc-91’s home row does', () => {
    expect(payersRowLine(t, figures(), 'en')).toBe('1 payer · £7,800 to £10,200 has no payer yet');
  });

  it('says No payers yet with none, and still opens', () => {
    expect(payersRowLine(t, figures({ payers: [] }), 'en')).toBe('No payers yet');
  });

  it('with no cost lines, counts the payers with no figure', () => {
    expect(payersRowLine(t, figures({}, 0), 'en')).toBe('1 payer');
  });
});

describe('what Who is paying shows', () => {
  it('names each of the four states', () => {
    expect(payersShow(figures())).toBe('shown');
    expect(payersShow(figures({}, 0))).toBe('noCosts');
    expect(payersShow(figures({ payers: [] }))).toBe('noPayers');
    expect(payersShow(figures({ payers: [] }, 0))).toBe('neither');
  });

  it('rounds the card to whole units and keeps the minor unit on rows', () => {
    const share = mum().share;

    expect(pairWords(t, share, 'GBP', 'en', true)).toBe('£1,201 to £1,800');
    expect(pairWords(t, share, 'GBP', 'en')).toBe('£1,200.50 to £1,800.25');
    expect(pairWords(t, { confirmed: '400', potential: '400.00' }, 'GBP', 'en')).toBe('£400.00');
  });

  it('says what has a payer out of the whole, and what has none across how many costs', () => {
    expect(outOfWords(t, payers(), 'en')).toBe(
      'Has a payer, out of £9,000 to £12,000. £7,800 to £10,200 across 3 costs has no payer yet.',
    );
    expect(
      outOfWords(
        t,
        payers({ noPayer: { confirmed: '0', potential: '0', costs: 0, paid: '0' } }),
        'en',
      ),
    ).toBe('Has a payer, out of £9,000 to £12,000.');
  });
});

describe('a payer’s share', () => {
  it('says what a range’s two ends mean, and that replies do not change one figure', () => {
    expect(shareSentence(t, mum())).toBe(
      'The lower figure is settled; the upper is if everybody still to answer says yes.',
    );
    expect(shareSentence(t, mum({ share: { confirmed: '600.00', potential: '600' } }))).toBe(
      'Replies do not change this.',
    );
  });

  it('leaves out Paid and Still to come where sc-91 does', () => {
    expect(paidShown(payers(), mum())).toBe(true);
    expect(paidShown(payers({ paidShown: false }), mum())).toBe(false);
    expect(paidShown(payers(), mum({ paid: null, stillToCome: null }))).toBe(false);
  });

  it('says Nothing still to come rather than a zero', () => {
    expect(stillWords(t, payers(), mum(), 'en')).toBe('£800.50 to £1,400.25');
    expect(
      stillWords(t, payers(), mum({ stillToCome: { confirmed: '0', potential: '0.00' } }), 'en'),
    ).toBe('Nothing still to come');
  });
});

describe('Covers', () => {
  it('says each cost’s split in words, as the web does', () => {
    const [cars, dinner] = mum().covers;

    expect(cars && coverLine(t, payers(), cars, 'en')).toBe('all of it');
    expect(dinner && coverLine(t, payers(), dinner, 'en')).toBe('half');
  });

  it('says the rest after the fixed amounts, naming whose', () => {
    const rest = {
      ...mum().covers[0]!,
      how: { mode: 'rest' as const, after: [{ payerId: 'mum', amount: '400.00' }] },
    };

    expect(coverLine(t, payers(), rest, 'en')).toBe('what is left after Mum’s £400.00');
  });

  it('reads Needs new amounts on a cost flagged on the web, with nothing to change it', () => {
    const flagged = payers({
      lines: [
        {
          id: 'cars',
          label: 'Cars',
          category: 'transport',
          cost: { confirmed: '600.00', potential: '600.00' },
          notPriced: false,
          flagged: true,
          split: null,
        },
      ],
    });
    const [cars] = mum().covers;

    expect(cars && coverLine(t, flagged, cars, 'en')).toBe('Needs new amounts');
  });
});

describe('a change from the web on an open Who is paying', () => {
  it('says whose share moved and by how much, and washes it', () => {
    const now = payers({
      payers: [mum({ share: { confirmed: '1300.50', potential: '1900.25' } })],
    });
    const news = payersNews(t, payers(), now, 'en');

    expect(news.words).toBe('Mum’s share went up by £100.00.');
    expect([...news.ids]).toEqual(['mum']);
  });

  it('says nothing when no share moved, as a rename', () => {
    const news = payersNews(t, payers(), payers({ payers: [mum({ name: 'Mother' })] }), 'en');

    expect(news.words).toBeNull();
    expect(news.ids.size).toBe(0);
  });
});

describe('pageAfter', () => {
  const open = { kind: 'payer', id: 'mum', name: 'Mum' } as const;

  it("takes a removed payer's page back to the list, naming them", () => {
    expect(pageAfter(open, [mum({ id: 'dad', name: 'Dad' })])).toEqual({
      page: { kind: 'payers' },
      removed: 'Mum',
    });
  });

  it('follows a rename in place', () => {
    expect(pageAfter(open, [mum({ name: 'Mother' })])).toEqual({
      page: { kind: 'payer', id: 'mum', name: 'Mother' },
      removed: null,
    });
  });

  it('leaves the page as it is when the payer is unchanged, or the figures are not in', () => {
    expect(pageAfter(open, [mum()])).toBeNull();
    expect(pageAfter(open, null)).toBeNull();
    expect(pageAfter({ kind: 'payers' }, [])).toBeNull();
  });
});

describe('noCostsLine', () => {
  it("is sc-93's two lines as the tab words them", () => {
    expect(noCostsLine(t)).toBe(`${en.eventBudget.noCosts}. ${en.eventBudget.costsOnComputer}`);
  });
});

describe('a payer named on staff pay since erased (sc-206777)', () => {
  const erased = {
    lineId: 'staff',
    label: 'Staff',
    notPriced: false,
    erased: true,
    part: null,
    how: null,
  };
  const only = mum({ share: null, stillToCome: null, staffPayExcluded: true, covers: [erased] });

  it('says the pay was erased in place of how it was split, even where the split was flagged', () => {
    const flagged = payers({ lines: [{ id: 'staff', flagged: true }] as never });

    expect(coverLine(t, flagged, erased, 'en')).toBe('Staff pay was erased');
    expect(pairWords(t, erased.part, 'GBP', 'en')).toBe('Not counted');
  });

  it('counts neither the share nor what is still to come when that is all they covered', () => {
    expect(pairWords(t, only.share, 'GBP', 'en', true)).toBe('Not counted');
    expect(shareSentence(t, only)).toBeNull();
    expect(paidShown(payers(), only)).toBe(true);
    expect(stillWords(t, payers(), only, 'en')).toBe('Not counted');
  });

  it('keeps Nothing still to come for a share that is counted and covered', () => {
    const covered = mum({
      staffPayExcluded: true,
      stillToCome: { confirmed: '0', potential: '0' },
    });

    expect(stillWords(t, payers(), covered, 'en')).toBe('Nothing still to come');
  });

  it('has no total to be out of when staff pay was the only cost', () => {
    expect(outOfWords(t, payers({ total: null, hasPayer: null }), 'en')).toBeNull();
  });
});
