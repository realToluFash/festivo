import { createHmac } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import {
  declinedFrom,
  packTransactionEvent,
  paddleStubPort,
  paddleStubScript,
  paddleEvent,
  paddleSignature,
  paddleSubscriptionId,
  parsePaddle,
  parsePlans,
  plansSoldAs,
  selfServePlans,
} from './qa-env.mjs';

const ORG = '0192f1d2-3c4b-7a5e-9f00-123456789abc';

describe('selfServePlans', () => {
  it('sells each contract plan self-serve and leaves the rest as published', () => {
    const terms = {
      free: { sales: 'self_serve', prices: { USD: { month: 0, year: 0 } } },
      enterprise: { sales: 'contract', prices: { USD: { month: 49000, year: 490000 } } },
    };

    expect(selfServePlans(terms)).toEqual({
      free: terms.free,
      enterprise: { sales: 'self_serve', prices: { USD: { month: 49000, year: 490000 } } },
    });
    expect(terms.enterprise.sales).toBe('contract');
  });

  it('publishes nothing when every plan is already self-serve', () => {
    expect(
      selfServePlans({ free: { sales: 'self_serve' }, enterprise: { sales: 'self_serve' } }),
    ).toBeNull();
  });
});

describe('parsePlans', () => {
  it('takes each plan and how it is sold', () => {
    expect(parsePlans(['enterprise=contract', 'pro=self_serve'])).toEqual({
      enterprise: 'contract',
      pro: 'self_serve',
    });
  });

  it('refuses no plan, or a way of selling it that is not one', () => {
    expect(() => parsePlans([])).toThrow('plans <plan>=<contract|self_serve>');
    expect(() => parsePlans(['enterprise=invoice'])).toThrow('"enterprise=invoice"');
  });
});

describe('plansSoldAs', () => {
  const terms = {
    free: { sales: 'self_serve', prices: { USD: { month: 0, year: 0 } } },
    enterprise: { sales: 'self_serve', prices: { USD: { month: 49000, year: 490000 } } },
  };

  it('sells the named plan as asked and leaves the rest as published', () => {
    expect(plansSoldAs(terms, { enterprise: 'contract' })).toEqual({
      free: terms.free,
      enterprise: { sales: 'contract', prices: terms.enterprise.prices },
    });
    expect(terms.enterprise.sales).toBe('self_serve');
  });

  it('publishes nothing when the plans are already sold so', () => {
    expect(plansSoldAs(terms, { enterprise: 'self_serve' })).toBeNull();
  });

  it('refuses a plan the catalogue does not have', () => {
    expect(() => plansSoldAs(terms, { gold: 'contract' })).toThrow('no plan gold');
  });
});

describe('parsePaddle', () => {
  it('takes an event and the organisation, a monthly Enterprise charge by default', () => {
    expect(parsePaddle(['subscription.created', 'ORG=QA Organisation'])).toEqual({
      event: 'subscription.created',
      organisation: 'QA Organisation',
      plan: 'enterprise',
      interval: 'month',
      declined: null,
      amount: null,
      currency: null,
    });
  });

  it('takes the interval, a declined card, an amount and a currency', () => {
    expect(
      parsePaddle([
        'transaction.completed',
        `ORG=${ORG}`,
        'INTERVAL=year',
        'DECLINED=true',
        'AMOUNT=4900',
        'CURRENCY=EUR',
      ]),
    ).toMatchObject({ interval: 'year', declined: true, amount: '4900', currency: 'EUR' });
  });

  it('refuses an event the API is not sent, a missing organisation and a bad amount', () => {
    expect(() => parsePaddle(['subscription.paused', `ORG=${ORG}`])).toThrow(
      /one of subscription.created/,
    );
    expect(() => parsePaddle(['subscription.created'])).toThrow(/ORG=/);
    expect(() => parsePaddle(['subscription.created', `ORG=${ORG}`, 'AMOUNT=49.00'])).toThrow(
      /minor units/,
    );
    expect(() => parsePaddle(['subscription.created', `ORG=${ORG}`, 'INTERVAL=week'])).toThrow(
      /month or year/,
    );
  });
});

describe('paddleSubscriptionId', () => {
  it('is the same for every event about one organisation, and marks a declined one for the mock', () => {
    expect(paddleSubscriptionId(ORG)).toBe('sub_qa_0192f1d23c4b7a5e9f00123456789abc');
    expect(paddleSubscriptionId(ORG, true)).toBe(
      'sub_qa_declined_0192f1d23c4b7a5e9f00123456789abc',
    );
  });
});

describe('paddleSignature', () => {
  it('is the HMAC-SHA256 of the timestamp and body that PaddleWebhookController checks', () => {
    const body = '{"event_id":"evt_1"}';
    const expected = createHmac('sha256', 'test-paddle-webhook-secret')
      .update(`1764700000:${body}`)
      .digest('hex');

    expect(paddleSignature('test-paddle-webhook-secret', body, 1764700000)).toBe(
      `ts=1764700000;h1=${expected}`,
    );
  });
});

describe('paddleEvent', () => {
  const now = new Date('2026-12-02T10:00:00.000Z');
  const asked = {
    organisationId: ORG,
    plan: 'enterprise',
    interval: 'month',
    declined: false,
    amount: '49000',
    currency: 'USD',
  };

  it('starts a subscription for the organisation, its period a month from now', () => {
    const event = paddleEvent({ ...asked, event: 'subscription.created' }, now, 'evt_qa_1');

    expect(event).toMatchObject({
      event_id: 'evt_qa_1',
      event_type: 'subscription.created',
      occurred_at: '2026-12-02T10:00:00Z',
      data: {
        id: paddleSubscriptionId(ORG),
        status: 'active',
        custom_data: { organisation_id: ORG, plan: 'enterprise' },
        billing_cycle: { interval: 'month', frequency: 1 },
        current_billing_period: {
          starts_at: '2026-12-02T10:00:00Z',
          ends_at: '2027-01-02T10:00:00Z',
        },
        scheduled_change: null,
      },
    });
  });

  it('runs a yearly period a year', () => {
    const event = paddleEvent({ ...asked, interval: 'year', event: 'subscription.updated' }, now);

    expect(event.data.current_billing_period.ends_at).toBe('2027-12-02T10:00:00Z');
    expect(event.event_id).toMatch(/^evt_qa_[0-9a-f]{24}$/);
  });

  it('ends a canceled subscription with no period', () => {
    const event = paddleEvent({ ...asked, event: 'subscription.canceled' }, now);

    expect(event.data).toMatchObject({ status: 'canceled', current_billing_period: null });
  });

  it('completes a transaction as an issued, paid invoice with the card it was paid with', () => {
    const { data } = paddleEvent({ ...asked, declined: true, event: 'transaction.completed' }, now);

    expect(data).toMatchObject({
      status: 'completed',
      subscription_id: paddleSubscriptionId(ORG, true),
      currency_code: 'USD',
      billed_at: '2026-12-02T10:00:00Z',
      updated_at: '2026-12-02T10:00:00Z',
      details: { totals: { grand_total: '49000' } },
      payments: [
        {
          status: 'captured',
          amount: '49000',
          captured_at: '2026-12-02T10:00:00Z',
          method_details: { type: 'card', card: { last4: '4242', expiry_year: 2029 } },
        },
      ],
    });
    expect(data.invoice_number).toMatch(/^QA-\d+$/);
  });
});

describe('declinedFrom', () => {
  const org = '0192f1d2-3c4b-7a5e-9f00-123456789abc';

  it('reads a declined subscription from its id, so a later event keeps it', () => {
    expect(declinedFrom(paddleSubscriptionId(org, true), org)).toBe(true);
    expect(declinedFrom(paddleSubscriptionId(org), org)).toBe(false);
    expect(declinedFrom('', org)).toBe(false);
  });

  it("does not take another organisation's declined subscription for this one", () => {
    expect(
      declinedFrom(paddleSubscriptionId('0192f1d2-0000-7a5e-9f00-123456789abc', true), org),
    ).toBe(false);
  });
});

describe('the Paddle.js stub (sc-135113)', () => {
  it('finishes a checkout through the stub and never carries a secret', () => {
    const script = paddleStubScript('http://127.0.0.1:8097');
    expect(script).toContain('"http://127.0.0.1:8097" + \'/complete\'');
    expect(script).toContain("event('checkout.completed')");
    expect(script).not.toMatch(/secret|whsec/i);
  });

  it('is a paid transaction that names its credits and organisation', () => {
    const event = packTransactionEvent('txn_abc', ORG, 1000, new Date('2027-01-31T09:00:00Z'));
    expect(event.event_type).toBe('transaction.completed');
    expect(event.data).toEqual({
      id: 'txn_abc',
      status: 'completed',
      custom_data: { organisation_id: ORG, credits: 1000 },
    });
  });

  it('takes a port beside the gateway', () => {
    expect(paddleStubPort({ AGENT_GATEWAY_PORT: 8095 })).toBe(8097);
  });
});
