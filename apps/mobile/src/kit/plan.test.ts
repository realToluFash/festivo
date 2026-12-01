import { ApiError } from '@soirely/api-client';
import { createInstance, type TFunction } from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import en from '../i18n/locales/en.json';
import fr from '../i18n/locales/fr.json';
import { planListed } from './appNav.ts';
import { planReaderLine, planRefused, planRows, planStatus, type PlanRead } from './plan.ts';

let t: TFunction;
let tFr: TFunction;

beforeAll(async () => {
  const english = createInstance();
  await english.init({
    lng: 'en',
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  });
  t = english.t;
  const french = createInstance();
  await french.init({
    lng: 'fr',
    resources: { fr: { translation: fr } },
    interpolation: { escapeValue: false },
  });
  tFr = french.t;
});

const FREE: PlanRead['usage'] = {
  liveEvents: { used: 1, allowed: 2 },
  teamSeats: { used: 3, allowed: 3 },
  peoplePerEvent: { largest: null, allowed: 100, plan: true },
};

const ENTERPRISE: PlanRead['usage'] = {
  liveEvents: { used: 3, allowed: null },
  teamSeats: { used: 7, allowed: null },
  peoplePerEvent: { largest: null, allowed: 10_000, plan: false },
};

const figures = (usage: PlanRead['usage'], with_: TFunction = t) =>
  planRows(with_, usage).map((row) => row.figure);

describe('Plan’s rows (sc-3948)', () => {
  it('reads Free’s counts against its allowances, in the AC’s order', () => {
    expect(planRows(t, FREE).map((row) => row.label)).toEqual([
      'Live events',
      'Team seats',
      'People per event',
    ]);
    expect(figures(FREE)).toEqual([
      '1 of 2 live events',
      '3 of 3 team seats',
      'Up to 100 people per event',
    ]);
  });

  it('reads Enterprise as unlimited and its people per event as the ceiling, never Unlimited', () => {
    expect(figures(ENTERPRISE)).toEqual([
      '3 live events · Unlimited',
      '7 team seats · Unlimited',
      'Up to 10,000 people per event',
    ]);
    expect(planRows(t, ENTERPRISE)[2]?.source).toBe('The most any event can hold, on every plan.');
  });

  it('shows a count over its allowance as it is', () => {
    expect(figures({ ...FREE, liveEvents: { used: 3, allowed: 2 } })[0]).toBe('3 of 2 live events');
  });

  it('agrees each noun with the number before it', () => {
    expect(figures({ ...FREE, liveEvents: { used: 1, allowed: 1 } })[0]).toBe('1 of 1 live event');
    expect(figures({ ...ENTERPRISE, liveEvents: { used: 1, allowed: null } })[0]).toBe(
      '1 live event · Unlimited',
    );
    expect(figures({ ...ENTERPRISE, liveEvents: { used: 0, allowed: null } })[0]).toBe(
      '0 live events · Unlimited',
    );
  });

  it('counts 0 as one in French, by CLDR', () => {
    const zero = { ...ENTERPRISE, liveEvents: { used: 0, allowed: null } };
    expect(figures(zero, tFr)[0]).toBe(tFr('plan.liveEventsUnlimited_one', { count: 0 }));
  });

  it('shows no credits, messages, AI or storage', () => {
    expect(planRows(t, FREE).map((row) => row.key)).toEqual([
      'liveEvents',
      'seats',
      'peoplePerEvent',
    ]);
  });
});

describe('Plan’s status', () => {
  it('shows nothing for an active subscription', () => {
    expect(planStatus(t, { status: 'active', invoiced: false })).toBeNull();
  });

  it('names past due by how it is paid, with no sentence', () => {
    expect(planStatus(t, { status: 'past_due', invoiced: false })).toEqual({
      word: 'Payment failed',
      shape: 'alert',
      line: null,
    });
    expect(planStatus(t, { status: 'past_due', invoiced: true })?.word).toBe('Payment overdue');
  });

  it('follows Read-only with sc-3937’s line', () => {
    expect(planStatus(t, { status: 'read_only', invoiced: false })).toEqual({
      word: 'Read-only',
      shape: 'lock',
      line: 'Read-only until the payment is made. Live events are running normally.',
    });
  });
});

describe('Plan’s reader line and who sees Plan', () => {
  it('gives each reader one line, naming no place', () => {
    expect(planReaderLine(t, true)).toBe('The plan cannot be changed in the app.');
    expect(planReaderLine(t, false)).toBe('Ask someone who manages billing to change the plan.');
  });

  it('says nothing of the web, upgrading or buying, in any locale', async () => {
    for (const locale of ['en', 'es', 'fr', 'pt'] as const) {
      const catalogue = (await import(`../i18n/locales/${locale}.json`)) as {
        default: { plan: unknown; settings: { plan: string; planLine: string } };
      };
      const words = JSON.stringify([
        catalogue.default.plan,
        catalogue.default.settings.plan,
        catalogue.default.settings.planLine,
      ]);
      expect(words, locale).not.toMatch(/\bweb\b|website|online|upgrade|\bbuy\b/iu);
    }
  });

  it('lists Plan for billing.read alone', () => {
    expect(planListed({ permissions: ['billing.read'] })).toBe(true);
    expect(planListed({ permissions: ['members.read', 'organisation.manage'] })).toBe(false);
    expect(planListed(null)).toBe(false);
  });

  it('treats a 403 as a refusal, not a load failure', () => {
    expect(
      planRefused(new ApiError({ type: 'about:blank', title: 'Forbidden', status: 403 })),
    ).toBe(true);
    expect(
      planRefused(new ApiError({ type: 'about:blank', title: 'Server error', status: 500 })),
    ).toBe(false);
    expect(planRefused(new TypeError('Network request failed'))).toBe(false);
  });
});
