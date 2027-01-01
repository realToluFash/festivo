import type { ComparedPlan, PlanDifference } from '@soirely/api-client';
import i18next from 'i18next';
import { describe, expect, it } from 'vitest';

import '../../../i18n/index.ts';
import { changeLines, priceLines, taxLine } from './planChange.ts';

const PRO = { email: 100_000, assistantDrafts: 100, storageBytes: 100_000_000_000, credits: 3000 };
const FREE = { email: 2500, assistantDrafts: 5, storageBytes: 2_000_000_000, credits: 50 };

function upgrade(monthly: PlanDifference['monthly']): PlanDifference {
  return {
    eventsOver: null,
    peopleOver: null,
    seatsOver: null,
    eventsFreed: null,
    peopleFreed: null,
    seatsFreed: null,
    monthly,
    monthlyWas: FREE,
    settingsOff: [],
    settingsBack: [],
    adds: [],
  };
}

function monthlyLine(monthly: PlanDifference['monthly'], locale: string): string {
  const lines = changeLines(upgrade(monthly), 'free', 'QA', i18next.getFixedT(locale), locale);

  return (lines[0] ?? '').replace(/\s/gu, ' ');
}

describe('Compare plans’ monthly amounts read as the demo’s (sc-3935)', () => {
  it('names each amount with its own plural, joined for the locale', () => {
    expect(monthlyLine(PRO, 'en')).toBe(
      'Each month includes 100,000 emails, 100 assistant requests, 100 GB of storage, and 3,000 credits, instead of 2,500, 5, 2 GB, and 50.',
    );
    expect(monthlyLine(PRO, 'fr')).toBe(
      'Chaque mois comprend 100 000 e-mails, 100 demandes à l’assistant, 100 Go de stockage et 3 000 crédits, au lieu de 2 500, 5, 2 Go et 50.',
    );
  });

  it('agrees with one, and words an amount with no limit', () => {
    expect(
      monthlyLine({ email: 1, assistantDrafts: null, storageBytes: null, credits: 1 }, 'en'),
    ).toBe(
      'Each month includes 1 email, unlimited assistant requests, unlimited storage, and 1 credit, instead of 2,500, 5, 2 GB, and 50.',
    );
  });
});

function selfServe(month: number, year: number): ComparedPlan {
  return {
    plan: 'enterprise',
    step: 'upgrade',
    sales: 'self_serve',
    listPricePublished: true,
    price: { month, year },
    basePrice: { month, year },
    limits: {
      liveEvents: null,
      peoplePerEvent: 10_000,
      teamSeats: null,
      ...PRO,
    },
    features: [],
    changes: null,
  };
}

describe('Compare plans’ lines name only features that work (sc-215001)', () => {
  const lines = (change: Partial<PlanDifference>, locale = 'en') =>
    changeLines(
      { ...upgrade(PRO), ...change },
      'solo',
      'QA',
      i18next.getFixedT(locale),
      locale,
    ).slice(1);

  it.each(['en', 'es', 'fr', 'pt'])(
    'drops a line that held only Branding and API in %s',
    (locale) => {
      const hidden = ['branding', 'api'];

      expect(lines({ adds: hidden, settingsOff: hidden, settingsBack: hidden }, locale)).toEqual(
        [],
      );
    },
  );

  it('keeps the other features in each line', () => {
    const some = ['branding', 'email_domains', 'api'];

    expect(
      lines({
        adds: ['branding', 'enquiries', 'margin'],
        settingsOff: some,
        settingsBack: some,
      }),
    ).toEqual([
      'These Enterprise settings switch off and keep their values: Email domains.',
      'These settings come back on with the values they kept: Email domains.',
      'Adds Margin and Enquiries.',
    ]);
  });
});

describe('Compare plans gives the event ceiling for people (sc-223959)', () => {
  const freed = (events: number, locale: string) =>
    changeLines(
      { ...upgrade(PRO), peopleFreed: { events, allowed: 100, most: 10_000 } },
      'free',
      'QA',
      i18next.getFixedT(locale),
      locale,
    )[0];

  it('counts the events over today’s limit, then gives the most any event can hold', () => {
    expect(freed(1, 'en')).toBe(
      '1 of your events has more than 100 people. Each event on this plan can have up to 10,000 people, including companion places.',
    );
    expect(freed(3, 'en')).toBe(
      '3 of your events have more than 100 people. Each event on this plan can have up to 10,000 people, including companion places.',
    );
  });

  it.each([
    ['en', '10,000'],
    ['es', '10.000'],
    ['fr', '10\u202f000'],
    ['pt', '10\u00a0000'],
  ])('groups the ceiling as %s writes numbers', (locale, grouped) => {
    expect(freed(1, locale)).toContain(grouped);
    expect(freed(2, locale)).toContain(grouped);
    expect(
      i18next.getFixedT(locale)('limitReached.lift.guests_per_event.allowed', {
        plan: 'Solo',
        count: 10_000,
      }),
    ).toContain(grouped);
  });
});

describe('Compare plans’ tax follows the buyer (sc-3940)', () => {
  const en = i18next.getFixedT('en');
  const before = { name: 'vat', shown: 'plus' } as const;
  const included = { name: 'vat', shown: 'included' } as const;

  it('writes a price of 0 with nothing after it, even where prices are before tax', () => {
    expect(priceLines(selfServe(0, 0), 'GBP', en, 'en-GB', before).main).toBe('£0 a month');
    expect(
      priceLines(selfServe(0, 0), 'USD', en, 'en-US', { name: 'sales_tax', shown: 'plus' }).main,
    ).toBe('$0 a month');
  });

  it('still writes plus the tax after a price above 0', () => {
    expect(priceLines(selfServe(1990, 19900), 'GBP', en, 'en-GB', before).main).toBe(
      '£19.90 plus VAT a month',
    );
  });

  it('says the prices include the tax only where they do', () => {
    expect(taxLine(included, en)).toBe('Prices include VAT.');
    expect(taxLine({ name: 'sales_tax', shown: 'included' }, en)).toBe('Prices include sales tax.');
    expect(taxLine(before, en)).toBeNull();
  });
});
