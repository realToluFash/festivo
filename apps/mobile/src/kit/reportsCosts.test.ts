import type {
  AgainstPlan,
  AgainstPlanCategory,
  AgainstPlanLine,
  AgainstPlanQuote,
  BudgetLine,
  EventBudget,
} from '@soirely/api-client';
import { createInstance } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import { costsCard, reportsShowsCosts } from './reportsCosts.ts';

const i18n = createInstance();
const t = i18n.t.bind(i18n);

beforeAll(async () => {
  await i18n.init({
    lng: 'en',
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  });
});

const figures = (planned: string, committed: string, paid: string, notPriced = 0) => ({
  planned,
  committed,
  paid,
  outstanding: '0.00',
  notPriced,
  payments: { paid: 1, outstanding: 0 },
});

const planned = (id: string, category: string): AgainstPlanLine =>
  ({ id, label: id, category, planned: '0.00' }) as unknown as AgainstPlanLine;

const budget = (over: Partial<EventBudget> = {}): EventBudget =>
  ({
    currency: 'GBP',
    confirmed: '2500.00',
    potential: '2900.00',
    notPriced: 2,
    perHead: {
      confirmed: { amount: '250.00', heads: 10 },
      potential: { amount: '207.14', heads: 14 },
    },
    lines: [{ id: 'venue' } as BudgetLine],
    ...over,
  }) as EventBudget;

const venue: AgainstPlanCategory = {
  category: 'venue',
  ...figures('2000.00', '1900.00', '900.00'),
  quotes: [{ id: 'q_landmark', lines: [planned('venue', 'venue')] } as AgainstPlanQuote],
  lines: [],
};
const flowers: AgainstPlanCategory = {
  category: 'flowers',
  ...figures('0.00', '0.00', '0.00', 1),
  quotes: [],
  lines: [planned('arch', 'flowers')],
};
const glow: AgainstPlanQuote = {
  id: 'q_glow',
  vendor: { id: 'v_glow', name: 'Glow Lighting' },
  categories: [],
  coversNoCost: true,
  variance: null,
  lines: [],
  ...figures('0.00', '300.00', '300.00'),
};

const plan = (over: Record<string, unknown> = {}): AgainstPlan => ({
  entitled: true,
  currency: 'GBP',
  ...figures('9999.00', '8888.00', '7777.00', 5),
  categories: [venue, flowers],
  across: [glow],
  after: null,
  ...over,
});

describe('Reports’ What it costs in the app (sc-106)', () => {
  it('reads the range, its count and both per heads to the penny, as the app’s Budget does', () => {
    const card = costsCard(t, budget(), plan(), 'en-GB', 'Adaeze and Tunde');

    expect(card?.range).toEqual({
      figure: '£2,500 to £2,900',
      line: 'The lower figure is settled; the upper is if everybody still to answer says yes.',
      notPriced: '2 costs not priced yet',
    });
    expect(card?.perHead.map((one) => one.value)).toEqual(['£250.00', '£207.14']);
  });

  it('with both ends printing alike, even pennies apart, gives one figure and Budget’s fixed-share line', () => {
    const card = costsCard(
      t,
      budget({ confirmed: '2300.00', potential: '2300.40' }),
      plan(),
      'en-GB',
      'Adaeze and Tunde',
    );

    expect(card?.range).toEqual({
      figure: '£2,300',
      line: 'Replies do not change this.',
      notPriced: '2 costs not priced yet',
    });
  });

  it('says No figure yet and Nobody has said yes for a per head with nobody to divide by', () => {
    const card = costsCard(
      t,
      budget({
        perHead: {
          confirmed: { amount: null, heads: 0 },
          potential: { amount: '207.14', heads: 14 },
        },
      }),
      plan(),
      'en-GB',
      'Adaeze and Tunde',
    );

    expect(card?.perHead[0]).toMatchObject({ value: 'No figure yet', line: 'Nobody has said yes' });
    expect(card?.perHead[1]?.value).toBe('£207.14');
  });

  it('names the event’s row by the event and reads it from Against plan, never the rows’ sum', () => {
    const event = costsCard(t, budget(), plan(), 'en-GB', 'Adaeze and Tunde')?.table?.event;

    expect(event).toMatchObject({
      name: 'Adaeze and Tunde',
      planned: { text: '£9,999', count: '5 costs not priced yet' },
      committed: '£8,888',
      paid: '£7,777',
    });
  });

  it('reads Not priced and Planned only for a category with nothing priced and no quote, never £0', () => {
    const [shownVenue, shownFlowers] = costsCard(t, budget(), plan(), 'en-GB', 'A')?.table
      ?.categories ?? [null, null];

    expect(shownVenue).toMatchObject({ committed: '£1,900', paid: '£900' });
    expect(shownFlowers).toMatchObject({
      planned: { text: 'Not priced', unpriced: true, count: null },
      committed: null,
      paid: null,
    });
  });

  it('names a quote over no budget line and plans nothing against it', () => {
    const [shown] = costsCard(t, budget(), plan(), 'en-GB', 'A')?.table?.quotes ?? [];

    expect(shown).toMatchObject({
      name: 'Glow Lighting',
      line: 'Covers no budget line',
      planned: { text: 'Nothing planned' },
      committed: '£300',
    });
  });

  it('without vendors has no table and nothing from after the event', () => {
    const card = costsCard(t, budget(), { entitled: false } as AgainstPlan, 'en-GB', 'A');

    expect(card?.table).toBeNull();
    expect(card?.after).toBeNull();
    expect(card?.range.figure).toBe('£2,500 to £2,900');
  });

  it('with no costs has no card to draw', () => {
    expect(costsCard(t, budget({ lines: [] }), plan(), 'en-GB', 'A')).toBeNull();
  });

  it('after the event with nobody checked in, says so and gives no per head of those who came', () => {
    const after = {
      paid: '1200.00',
      attended: 0,
      accepted: 10,
      perHead: { attended: null, accepted: '120.00', planned: '250.00' },
    };
    const card = costsCard(t, budget(), plan({ after }), 'en-GB', 'A');

    expect(card?.after?.unrecorded).toBe(true);
    expect(card?.after?.pairs.map((one) => one.key)).toEqual(['planned', 'saidYes', 'paid']);
    expect(card?.after?.pairs[1]?.title).toBe('Per head of the 10 who said yes');
  });

  it('after the event with arrivals, gives per head of those who came', () => {
    const after = {
      paid: '1200.00',
      attended: 8,
      accepted: 10,
      perHead: { attended: '150.00', accepted: '120.00', planned: '250.00' },
    };
    const came = costsCard(t, budget(), plan({ after }), 'en-GB', 'A')?.after?.pairs[1];

    expect(came).toEqual({
      key: 'came',
      title: 'Paid to vendors, per head',
      line: 'for the 8 who came',
      value: '£150.00',
    });
  });
});

describe('reportsShowsCosts', () => {
  const reads = ['event.read', 'budget.read'];

  it('shows the costs on Reports, on tablet landscape, to a member who reads Budget', () => {
    expect(reportsShowsCosts('reports', 'tabletLandscape', reads)).toBe(true);
  });

  it('keeps the coming panel without budget.read', () => {
    expect(reportsShowsCosts('reports', 'tabletLandscape', ['event.read'])).toBe(false);
  });

  it('keeps the coming panel off tablet landscape', () => {
    expect(reportsShowsCosts('reports', 'tabletPortrait', reads)).toBe(false);
    expect(reportsShowsCosts('reports', 'phone', reads)).toBe(false);
  });

  it('draws nothing of it outside Reports', () => {
    expect(reportsShowsCosts('budget', 'tabletLandscape', reads)).toBe(false);
  });
});

it('says Not counted and what it excludes once erased staff pay is the only cost (sc-206777)', () => {
  const card = costsCard(
    t,
    budget({
      confirmed: null,
      potential: null,
      staffPayExcluded: true,
      perHead: {
        confirmed: { amount: null, heads: 10 },
        potential: { amount: null, heads: 14 },
      },
    }),
    { entitled: false } as unknown as AgainstPlan,
    'en-GB',
    'Ada and Tunde',
  );

  expect(card?.range).toMatchObject({ figure: 'Not counted', line: 'Excludes staff pay.' });
  expect(card?.perHead.map((one) => [one.value, one.line])).toEqual([
    ['Not counted', '10 coming'],
    ['Not counted', '14 coming'],
  ]);
});
