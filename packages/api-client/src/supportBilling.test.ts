import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
  asSupportBillingAccount,
  asSupportCredits,
  asSupportHeld,
  asSupportInvoices,
  asSupportOrganisation,
  asSupportPaymentRail,
  asSupportSubscription,
  asSupportUsage,
} from './supportBilling.ts';

/** Every card as SupportBillingTest proves the API answers it. */
const cards = JSON.parse(
  readFileSync(
    new URL('../../../services/api/tests/Fixtures/SupportBilling/cards.json', import.meta.url),
    'utf8',
  ),
) as Record<string, unknown>;

describe('support billing (sc-3952)', () => {
  it('reads the organisation, the subscription and its history', () => {
    expect(asSupportOrganisation(cards.organisation)).toMatchObject({
      organisation: { name: 'Ìrè Events' },
      staff: 'Ana Lima',
    });
    const subscription = asSupportSubscription(cards.subscription);
    expect([subscription.plan, subscription.source, subscription.plansVersion.name]).toEqual([
      'enterprise',
      'paddle',
      '2026-10-19',
    ]);
    expect(subscription.history[0]).toMatchObject({
      kind: 'catalogue_version',
      from: '2026-09-01',
      agent: { name: 'Ada Okafor' },
    });
  });

  it.each(['free', 'solo', 'agency', 'enterprise'])('reads a subscription on %s', (plan) => {
    expect(asSupportSubscription({ ...(cards.subscription as object), plan }).plan).toBe(plan);
  });

  it('refuses a subscription on a plan it does not know', () => {
    expect(() =>
      asSupportSubscription({ ...(cards.subscription as object), plan: 'platinum' }),
    ).toThrow(/SupportBillingController/);
  });

  it('reads where the organisation stands on its Enterprise trial (sc-147457)', () => {
    expect(asSupportSubscription(cards.subscription).trial).toEqual({
      state: 'paid',
      endsAt: null,
      extendedDays: 0,
      canExtend: false,
      days: 30,
      extensionDays: 30,
    });
    const on = {
      ...(cards.subscription as object),
      trial: {
        state: 'on',
        endsAt: '2027-01-10T10:42:00+00:00',
        extendedDays: 14,
        canExtend: false,
        days: 30,
        extensionDays: 30,
      },
    };
    expect(asSupportSubscription(on).trial).toMatchObject({ state: 'on', extendedDays: 14 });
    expect(() =>
      asSupportSubscription({ ...(cards.subscription as object), trial: { state: 'soon' } }),
    ).toThrow();
  });

  it('reads the account, the rail and the invoices', () => {
    expect(asSupportBillingAccount(cards.account).organisations).toHaveLength(1);
    expect(asSupportPaymentRail(cards.rail).paddleUrl).toMatch(/sub_01jd8w5t/);
    expect(asSupportInvoices(cards.invoices).invoices[0]).toMatchObject({
      number: '2026-10-0291',
      total: { amount: 24900, currency: 'USD' },
      status: 'paid',
    });
  });

  it('reads each payment’s refund and the refunds awaiting approval', () => {
    const invoices = asSupportInvoices(cards.invoices);
    expect(invoices.invoices[1]).toMatchObject({
      refunded: 2500,
      refund: { status: 'requested', amount: 3500 },
    });
    expect(invoices.refundAtOnceUpTo).toEqual([{ currency: 'USD', amount: 10000 }]);
    expect(invoices.awaitingRefunds[0]).toMatchObject({
      number: '2026-10-0291',
      amount: 24900,
      usdCents: null,
      mine: true,
    });
  });

  it('reads the meter, the credits and the held messages', () => {
    expect(asSupportUsage(cards.usage).kinds[0]).toEqual({
      kind: 'storage_bytes',
      now: 18_400_000_000,
      nowLimit: 100_000_000_000,
      last: 17_100_000_000,
      lastLimit: 100_000_000_000,
    });
    expect(asSupportCredits(cards.credits)).toMatchObject({
      balance: 96,
      approvalAbove: 10_000,
      lines: [
        {
          kind: 'used',
          channel: 'whatsapp',
          units: 312,
          creditBack: { used: 624, returned: 100, left: 524 },
          corrects: null,
        },
        {
          kind: 'refunded',
          creditBack: null,
          corrects: { channel: 'whatsapp', date: '2026-12-09', units: 312 },
        },
      ],
      awaiting: [{ kind: 'credit_back', credits: 15_000, askedBy: 'Ada Okafor', mine: false }],
    });
    expect(asSupportHeld(cards.held)[0]).toMatchObject({ channel: 'whatsapp', count: 14 });
  });

  it('refuses a card in a shape it does not know', () => {
    expect(() => asSupportUsage({ kinds: [] })).toThrow(/SupportBillingController/);
  });
});
