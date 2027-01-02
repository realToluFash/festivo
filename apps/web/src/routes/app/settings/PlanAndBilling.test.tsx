import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import i18next from 'i18next';
import { RouterProvider, createMemoryRouter } from 'react-router';

import type { CreditLine } from '@soirely/api-client';
import { lineWords } from './creditLines.ts';
import { openHostedCheckout } from '../../../paddle.ts';
import { __setSessionState, type Session } from '../../../session.ts';
import { membership } from '../../../test-memberships.ts';
import { atWideWidth } from '../../../test-widths.ts';
import { routes } from '../../index.tsx';

vi.mock('../../../paddle.ts', () => ({ openHostedCheckout: vi.fn(async () => undefined) }));

const GB = 1_000_000_000;

function signedIn(organisation = membership(), others: Session['organisations'] = []): void {
  const session: Session = {
    name: 'Folake Adeyemi',
    email: 'folake@ire.events',
    verified: true,
    complete: true,
    awaiting: null,
    userId: 'u1',
    needsOrganisation: false,
    organisation,
    organisations: [organisation, ...others],
    organisationCountry: null,
    timezone: 'Africa/Lagos',
    waitingFor: null,
    hasPassword: true,
    providers: [],
  };

  __setSessionState({ status: 'signedIn', session });
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const PLAN = {
  plan: 'enterprise',
  status: 'active',
  invoiced: false,
  interval: 'month',
  price: { amount: 24900, currency: 'USD' },
  periodEnd: '2026-12-02T09:00:00+00:00',
};

const metered = (used: number, included: number | null, fromCredits = 0) => ({
  used,
  included,
  fromCredits,
});

const paid = (used: number, included: number | null, sent = 0) => ({ used, included, sent });

const USAGE = {
  periodStart: '2026-11-02T09:00:00+00:00',
  periodEnd: '2026-12-02T09:00:00+00:00',
  timeZone: 'Africa/Lagos',
  liveEvents: { used: 3, allowed: null },
  teamSeats: { used: 7, allowed: null },
  peoplePerEvent: { largest: { name: 'Board dinner', people: 1 }, allowed: 10_000, plan: false },
  email: metered(1840, null),
  sms: { ...paid(126, 0, 126), lines: [] },
  whatsapp: { ...paid(318, 0, 318), lines: [] },
  assistantDrafts: metered(63, 100),
  storageBytes: metered(18.4 * GB, 100 * GB),
};

const FREE_FULL = {
  ...USAGE,
  liveEvents: { used: 2, allowed: 2 },
  teamSeats: { used: 3, allowed: 3 },
  peoplePerEvent: { largest: { name: 'Wedding', people: 100 }, allowed: 100, plan: true },
  assistantDrafts: metered(7, 5),
  storageBytes: metered(1.99 * GB, 2 * GB),
};

const CREDITS = {
  balance: 2140,
  includedEachPeriod: 3000,
  rise: null,
  currency: 'USD',
  packs: [
    { credits: 1000, price: 1000 },
    { credits: 5000, price: 4500 },
  ],
};

const rate = (
  credits: number | null,
  changes: { from: string; credits: number | null }[] = [],
) => ({
  credits,
  changes,
});

const RATES = {
  country: 'NG',
  timeZone: 'Africa/Lagos',
  providerMicroDollarsPerCredit: 6300,
  rates: {
    NG: { sms: rate(62), utility: rate(2), marketing: rate(10) },
    AU: {
      sms: rate(null),
      utility: rate(2),
      marketing: rate(14, [
        { from: '2026-12-12T23:00:00+00:00', credits: 16 },
        { from: '2026-12-31T23:00:00+00:00', credits: 14 },
      ]),
    },
    DE: {
      sms: rate(18, [{ from: '2026-12-15T00:00:00+00:00', credits: null }]),
      utility: rate(9),
      marketing: rate(22),
    },
  },
  whatsAppRise: '2026-12-12T23:00:00+00:00',
};

const ACCOUNT = {
  contactEmail: 'folake@ire.events',
  currency: 'USD',
  countryCode: 'NG',
  taxId: null,
  creditBalance: 2140,
  paymentMethod: { type: 'card', brand: 'visa', last4: '5556', expiryMonth: 3, expiryYear: 2030 },
};

type Answers = Partial<
  Record<
    | 'plan'
    | 'usage'
    | 'credits'
    | 'billing-account'
    | 'payment-method'
    | 'tax-id'
    | 'invoices'
    | 'contract'
    | 'pdf'
    | 'credit-packs'
    | 'credit-pack'
    | 'message-rates'
    | 'plans'
    | 'checkout'
    | 'enquiry'
    | 'account/organisations',
    () => Response | Promise<Response>
  >
>;

function answering(answers: Answers = {}) {
  const sent: string[] = [];
  const all: Required<Answers> = {
    plan: () => json(PLAN),
    plans: () => json({}),
    checkout: () => json({ checkout: { transactionId: 'txn_agency' } }, 201),
    usage: () => json(USAGE),
    credits: () => json(CREDITS),
    'billing-account': () => json(ACCOUNT),
    'payment-method': () => json({ checkout: { transactionId: 'txn_01' } }, 201),
    'tax-id': () => json({ taxId: null, accountCountryCode: 'GB', countries: [] }),
    invoices: () => json({ invoices: [], more: false, any: false }),
    contract: () => {
      throw new TypeError('Failed to fetch');
    },
    pdf: () => json({ url: 'https://paddle.example/invoice.pdf' }),
    'credit-packs': () => json({ checkout: { transactionId: 'txn_02' } }, 201),
    'credit-pack': () => json({ transactionId: 'txn_02', credits: 1000, status: 'waiting' }),
    'message-rates': () => json(RATES),
    enquiry: () => {
      throw new TypeError('Failed to fetch');
    },
    'account/organisations': () =>
      json({
        currency: 'USD',
        timeZone: 'UTC',
        add: 'none',
        organisations: [
          {
            id: 'o1',
            name: 'Ìrè Events',
            plan: 'enterprise',
            here: true,
            line: null,
            action: null,
          },
        ],
      }),
    ...answers,
  };

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const path = new URL(String(input)).pathname;
    sent.push(path);
    const card = path.includes('/billing/credit-packs/')
      ? 'credit-pack'
      : (Object.keys(all) as (keyof Answers)[]).find(
          (key) => path.endsWith(`/billing/${key}`) || path.endsWith(`/${key}`),
        );
    if (card == null) throw new TypeError('Failed to fetch');

    return all[card]();
  });

  return sent;
}

function open(at = '/app/settings/plan-and-billing') {
  return render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [at] })} />);
}

beforeEach(() => {
  atWideWidth();
});

afterEach(() => {
  window.sessionStorage.clear();
  vi.restoreAllMocks();
  vi.mocked(openHostedCheckout).mockClear();
});

describe('Plan and billing (sc-3934)', () => {
  it('reads the plan, its usage in the catalogue order, credits and the card', async () => {
    signedIn();
    answering();
    open();

    expect(await screen.findByText('$249 a month, renews Dec 2, 2026')).toBeTruthy();
    const rows = within(screen.getByRole('region', { name: 'Usage this period' }))
      .getAllByRole('listitem')
      .map((row) => row.textContent);
    expect(rows).toEqual([
      'Live events3 live events · UnlimitedNo new ones once full',
      'Team seats7 team seats · UnlimitedNo new ones once full',
      'People per eventLargest event: 1 person · Up to 10,000 people per eventNo new ones once full',
      'EmailIncluded · 1,840 sent',
      'SMSNone included · 126 sent from creditsWaits when credits run out',
      'WhatsAppNone included · 318 sent from creditsWaits when credits run out',
      'Assistant drafts63 of 100 assistant draftsWarns you, then uses credits',
      'Storage18.4 GB of 100 GB storageWarns you; never charged',
    ]);
    expect(screen.getByText(/^November 2\s–\sDecember 1$/u)).toBeTruthy();
    expect(screen.getByText('2,140 credits')).toBeTruthy();
    expect(screen.getByText('3,000 credits included each period')).toBeTruthy();
    expect(screen.getByText('Visa ending 5556 · Expires 03/2030')).toBeTruthy();
  });

  it('scrolls a link to the invoice list only once On this account has its rows (sc-222725)', async () => {
    const scrolled = vi.spyOn(Element.prototype, 'scrollIntoView');
    let land = (_: Response): void => undefined;
    signedIn();
    answering({
      'account/organisations': () =>
        new Promise<Response>((done) => {
          land = done;
        }),
    });
    open('/app/settings/plan-and-billing#invoices-and-payments');
    const list = await screen.findByRole('heading', { name: 'Invoices and payments' });
    await screen.findByText('Visa ending 5556 · Expires 03/2030');
    expect(scrolled.mock.contexts).not.toContain(list);

    await act(async () =>
      land(json({ currency: 'USD', timeZone: 'UTC', add: 'none', organisations: [] })),
    );
    await waitFor(() => expect(document.activeElement).toBe(list));
    expect(scrolled.mock.contexts).toContain(list);
  });

  it('says the credits and the payment method are the account’s, shared by its organisations (sc-3944)', async () => {
    signedIn();
    answering({
      credits: () => json({ ...CREDITS, organisations: 3 }),
      'billing-account': () => json({ ...ACCOUNT, organisations: 3 }),
      'account/organisations': () =>
        json({
          currency: 'USD',
          timeZone: 'UTC',
          add: 'none',
          organisations: [
            {
              id: 'o1',
              name: 'Ìrè Events',
              plan: 'enterprise',
              here: true,
              line: null,
              action: null,
            },
            {
              id: 'o2',
              name: 'Acme Events',
              plan: 'enterprise',
              here: false,
              line: null,
              action: null,
            },
            {
              id: 'o3',
              name: 'Lagos Supper Club',
              plan: 'free',
              here: false,
              line: null,
              action: null,
            },
          ],
        }),
    });
    open();

    const credits = await screen.findByRole('region', { name: 'Credits' });
    expect(
      await within(credits).findByText('This account’s, shared by the 3 organisations on it'),
    ).toBeTruthy();
    expect(
      within(credits).getByText(`${membership().name} includes 3,000 credits each month`),
    ).toBeTruthy();
    const method = screen.getByRole('region', { name: 'Payment method' });
    expect(
      within(method).getByText('This account’s, shared by the 3 organisations on it'),
    ).toBeTruthy();
    expect(
      await screen.findByText(
        '3 organisations share this account’s payment method and credits, all in USD.',
      ),
    ).toBeTruthy();
  });

  it('buys Agency at the selected yearly price and waits for payment confirmation', async () => {
    signedIn();
    answering({
      plan: () => json({ ...PLAN, plan: 'free', interval: null, price: null, periodEnd: null }),
      'billing-account': () => json({ ...ACCOUNT, countryCode: 'US' }),
      plans: () =>
        json({
          current: 'free',
          billingCountry: 'US',
          country: 'US',
          sold: true,
          currency: 'USD',
          tax: { name: 'sales_tax', shown: 'plus' },
          features: [],
          plans: [
            {
              plan: 'agency',
              sales: 'self_serve',
              step: 'buy',
              listPricePublished: true,
              basePrice: { month: 12900, year: 129000 },
              price: { month: 12900, year: 129000 },
              limits: {},
              features: [],
              changes: null,
            },
          ],
        }),
    });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Change plan' }));
    const dialogue = await screen.findByRole('dialog', { name: 'Compare plans' });
    fireEvent.click(await within(dialogue).findByRole('radio', { name: 'Yearly' }));
    expect(within(dialogue).getByText('$1,290 plus sales tax a year')).toBeTruthy();
    fireEvent.click(within(dialogue).getByRole('button', { name: 'Buy Agency' }));

    await vi.waitFor(() =>
      expect(openHostedCheckout).toHaveBeenCalledWith(
        'txn_agency',
        expect.any(Function),
        expect.any(Function),
      ),
    );
    const checkout = vi
      .mocked(fetch)
      .mock.calls.find(([input]) => String(input).endsWith('/billing/checkout'));
    expect(JSON.parse(String(checkout?.[1]?.body))).toEqual({ plan: 'agency', interval: 'year' });

    const paid = vi.mocked(openHostedCheckout).mock.lastCall?.[2];
    expect(paid).toBeDefined();
    act(() => paid?.());
    expect(await screen.findByText('Confirming your payment…')).toBeTruthy();
  });

  it('where plans are not sold, says so, offers Talk to us for Change plan and needs no payment method (sc-3940)', async () => {
    signedIn();
    answering({
      plan: () =>
        json({ ...PLAN, plan: 'free', interval: null, price: null, periodEnd: null, sold: false }),
    });
    open();

    expect(await screen.findByText('Plans are not available in your country yet.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Talk to us' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Change plan' })).toBeNull();
    expect(await screen.findByText('The Free plan does not need a payment method.')).toBeTruthy();
    expect(screen.queryByText('Visa ending 5556 · Expires 03/2030')).toBeNull();
  });

  it('shows a staff-given trial with its end, Talk to us to keep Enterprise, and no self-serve change (sc-147457)', async () => {
    signedIn();
    const sent = answering({
      plan: () =>
        json({
          ...PLAN,
          interval: null,
          price: null,
          periodEnd: '2027-01-10T10:42:00+00:00',
          onContract: true,
          selfServe: false,
          trial: true,
        }),
      'billing-account': () => json({ ...ACCOUNT, paymentMethod: null }),
      enquiry: () => json({ sent: true, sentAt: new Date().toISOString() }),
    });
    open();

    expect(await screen.findByText('Your Enterprise trial ends on Jan 10, 2027')).toBeTruthy();
    expect(screen.getByText('Trial', { selector: '.pb-status' })).toBeTruthy();
    expect(
      screen.getByText('Then the organisation returns to Free. Nothing is deleted.'),
    ).toBeTruthy();
    expect(screen.getByText('To keep Enterprise after the trial, talk to us.')).toBeTruthy();
    expect(screen.queryByText(/Your contract runs until/u)).toBeNull();
    for (const name of ['Change plan', 'Switch to yearly', 'Cancel plan'])
      expect(screen.queryByRole('button', { name })).toBeNull();
    expect(await screen.findByText('The trial does not need a payment method.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Talk to us' }));
    expect(await screen.findByText('Thanks. We’ll reply within one working day.')).toBeTruthy();
    expect(sent.filter((path) => path.endsWith('/billing/enquiry'))).toHaveLength(1);
  });

  it('shows a trial to billing.read without Talk to us (sc-147457)', async () => {
    signedIn(membership({ permissions: ['billing.read'] }));
    answering({
      plan: () =>
        json({
          ...PLAN,
          interval: null,
          price: null,
          periodEnd: '2027-01-10T10:42:00+00:00',
          onContract: true,
          trial: true,
        }),
    });
    open();

    expect(await screen.findByText('Your Enterprise trial ends on Jan 10, 2027')).toBeTruthy();
    expect(screen.queryByText('To keep Enterprise after the trial, talk to us.')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Talk to us' })).toBeNull();
  });

  it('between a contract set up during a trial and its first day, shows Enterprise paid by invoice with no trial, no end date and no self-serve change (sc-147457)', async () => {
    signedIn();
    answering({
      plan: () =>
        json({
          ...PLAN,
          interval: null,
          price: null,
          periodEnd: '2027-01-15T00:00:00+00:00',
          onContract: true,
          selfServe: false,
          trial: false,
          awaitsTerm: true,
        }),
    });
    open();

    expect(await screen.findByText('Paid by invoice under your contract.')).toBeTruthy();
    expect(screen.getByText('Enterprise')).toBeTruthy();
    expect(screen.queryByText('Trial', { selector: '.pb-status' })).toBeNull();
    expect(screen.queryByText(/trial/iu)).toBeNull();
    expect(screen.queryByText(/Jan 15, 2027/u)).toBeNull();
    expect(screen.queryByText('Visa ending 5556 · Expires 03/2030')).toBeNull();
    for (const name of ['Change plan', 'Switch to yearly', 'Cancel plan', 'Update payment method'])
      expect(screen.queryByRole('button', { name })).toBeNull();
  });

  it('says nothing was deleted once a downgrade or cancellation has moved the plan to Free', async () => {
    signedIn();
    answering({
      plan: () =>
        json({
          ...PLAN,
          plan: 'free',
          status: 'cancelled',
          interval: null,
          price: null,
          periodEnd: null,
        }),
    });
    open();

    expect(
      await screen.findByText(
        'Nothing was deleted. Everything over Free’s limits is kept and reads as it did.',
      ),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Change plan' })).toBeTruthy();
  });

  it('adds no line to a Free plan that was never paid for', async () => {
    signedIn();
    answering({
      plan: () => json({ ...PLAN, plan: 'free', interval: null, price: null, periodEnd: null }),
    });
    open();

    expect(await screen.findByRole('button', { name: 'Change plan' })).toBeTruthy();
    expect(screen.queryByText(/Nothing was deleted/u)).toBeNull();
  });

  it('says Full on a hard limit and All used on an allowance, from the exact count', async () => {
    signedIn();
    answering({
      usage: () => json(FREE_FULL),
      plan: () => json({ ...PLAN, plan: 'free', interval: null, price: null, periodEnd: null }),
    });
    open();

    const usage = await screen.findByRole('region', { name: 'Usage this period' });
    expect(await within(usage).findAllByText('Full')).toHaveLength(3);
    expect(within(usage).getAllByText('All used')).toHaveLength(1);
    expect(within(usage).getByText('1.9 GB of 2 GB storage')).toBeTruthy();
    expect(within(usage).getByText('Largest event: 100 of 100 people · Wedding')).toBeTruthy();
  });

  it('splits SMS and WhatsApp by what the credits paid for, in order, leaving out a line at 0 and a row at 0 (sc-134121)', async () => {
    const lines = (counts: Record<string, number>) =>
      ['guests', 'reminders', 'cues', 'staff_link', 'briefing', 'other'].map((line) => ({
        line,
        sent: counts[line] ?? 0,
      }));
    signedIn();
    answering({
      usage: () =>
        json({
          ...USAGE,
          sms: {
            ...paid(1520, 0, 12_460),
            lines: lines({ guests: 10_000, staff_link: 1_860, briefing: 400, other: 200 }),
          },
          whatsapp: { ...paid(0, 0, 0), lines: lines({}) },
        }),
    });
    open();

    const usage = await screen.findByRole('region', { name: 'Usage this period' });
    const sms = (
      await within(usage).findByText('None included · 12,460 sent from credits')
    ).closest('li');
    if (sms == null) throw new Error('no SMS row');
    const parts = within(sms)
      .getAllByRole('listitem')
      .map((part) => [...part.children].map((one) => one.textContent));
    expect(parts).toEqual([
      ['Messages to guests', '10,000'],
      ['Staff link', '1,860'],
      ['Staff briefing', '400'],
      ['Other', '200'],
    ]);
    const whatsapp = within(usage).getByText('None included · 0 sent from credits').closest('li');
    expect(whatsapp?.querySelector('ul')).toBeNull();
  });

  it('names a past-due card plan Payment failed and a contract Payment overdue, paid by invoice', async () => {
    signedIn();
    answering({
      plan: () =>
        json({ ...PLAN, status: 'past_due', invoiced: true, interval: null, price: null }),
    });
    open();

    expect(await screen.findByText('Payment overdue')).toBeTruthy();
    expect(screen.getByText('Your contract runs until Dec 2, 2026')).toBeTruthy();
    expect(screen.getByText('Paid by invoice under your contract.')).toBeTruthy();
    expect(
      screen.getByText(
        'Each invoice comes from our payment provider and is listed below, with its PDF.',
      ),
    ).toBeTruthy();
    expect(screen.getByText('To change or renew the contract, talk to us.')).toBeTruthy();
  });

  it('gives the page no gutter of its own inside Settings, which has one', async () => {
    signedIn();
    answering();
    open();

    await screen.findByText('$249 a month, renews Dec 2, 2026');
    expect(document.querySelector('.settings-desk-page .desk > .desk-page > .pb')).not.toBeNull();
  });

  it('keeps the cards that loaded when one fails, and Try again loads that card alone', async () => {
    signedIn();
    let credits = () => json({}, 503);
    const sent = answering({ credits: () => credits() });
    open();

    expect(await screen.findByText('Credits did not load.')).toBeTruthy();
    expect(screen.getByText('Visa ending 5556 · Expires 03/2030')).toBeTruthy();

    await vi.waitFor(() =>
      expect(sent).toEqual(
        expect.arrayContaining([
          '/api/orgs/org_1/billing/account/organisations',
          '/api/orgs/org_1/billing/tax-id',
          '/api/orgs/org_1/billing/invoices',
        ]),
      ),
    );
    credits = () => json(CREDITS);
    const before = sent.length;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('2,140 credits')).toBeTruthy();
    expect(sent.slice(before)).toEqual(['/api/orgs/org_1/billing/credits']);
  });

  it('shows one card for the page when nothing loads', async () => {
    signedIn();
    const failing = () => json({}, 503);
    answering({ plan: failing, usage: failing, credits: failing, 'billing-account': failing });
    open();

    expect(await screen.findByText('Plan and billing did not load.')).toBeTruthy();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });

  it('gives a member without billing.read the forbidden page asking an owner', async () => {
    signedIn(membership({ permissions: ['events.read'] }));
    answering();
    open();

    expect(await screen.findByText('You do not have access to this')).toBeTruthy();
    expect(screen.getByText('Ask an owner about the plan.')).toBeTruthy();
    expect(screen.queryByText(/ask an admin of this organisation/)).toBeNull();
  });
  it('switches to the organisation a usage warning names, with the usual notice, at Usage this period', async () => {
    const casa = membership({ id: 'org_2', name: 'Casa Lumen Eventos' });
    signedIn(membership(), [casa]);
    const sent = answering();
    open('/app/settings/plan-and-billing?organisation=org_2#usage-this-period');

    expect(await screen.findByText('Now working in Casa Lumen Eventos.')).toBeTruthy();
    expect(await screen.findByText(/^November 2\s–\sDecember 1$/u)).toBeTruthy();
    expect(
      sent.every((path) => path.startsWith('/api/orgs/org_2/') || !path.includes('/billing')),
    ).toBe(true);
  });

  it('gives somebody no longer in the organisation a warning names the 403, never the current figures', async () => {
    signedIn();
    const sent = answering();
    open('/app/settings/plan-and-billing?organisation=org_gone#usage-this-period');

    expect(await screen.findByText('Ask an owner about the plan.')).toBeTruthy();
    expect(sent.filter((path) => path.includes('/billing'))).toEqual([]);
  });

  it("opens the provider's hosted page from Update, and closing it returns focus to Update", async () => {
    signedIn();
    const sent = answering();
    open();

    const update = await screen.findByRole('button', { name: 'Update the payment method' });
    expect(update.textContent).toBe('Update');
    fireEvent.click(update);

    await vi.waitFor(() => expect(openHostedCheckout).toHaveBeenCalled());
    expect(sent.filter((path) => path.endsWith('/billing/payment-method'))).toHaveLength(1);
    const [transactionId, closed] = vi.mocked(openHostedCheckout).mock.calls[0]!;
    expect(transactionId).toBe('txn_01');

    const reads = sent.filter((path) => path.endsWith('/billing-account')).length;
    update.blur();
    closed();
    expect(document.activeElement).toBe(update);
    await vi.waitFor(() =>
      expect(sent.filter((path) => path.endsWith('/billing-account')).length).toBe(reads + 1),
    );
  });

  it('says in the card when the payment page did not open, for a 503, no answer or the script, and clears it on the next press', async () => {
    signedIn();
    let checkout: () => Response = () => json({}, 503);
    answering({ 'payment-method': () => checkout() });
    open();

    const update = await screen.findByRole('button', { name: 'Update the payment method' });
    expect(await screen.findByText('Visa ending 5556 · Expires 03/2030')).toBeTruthy();

    const failsWith = async (answer: typeof checkout) => {
      checkout = answer;
      fireEvent.click(update);
      expect(screen.queryByRole('alert')).toBeNull();
      const alert = await screen.findByRole('alert');
      expect(alert.textContent).toContain('The payment page did not open.');
      expect(alert.textContent).toContain(
        'Try again in a few minutes. Your payment method has not changed.',
      );
      expect(document.activeElement).toBe(update);
      expect(screen.getByText('Visa ending 5556 · Expires 03/2030')).toBeTruthy();
      expect(screen.queryByText('Payment method did not load.')).toBeNull();
    };

    await failsWith(() => json({}, 503));
    await failsWith(() => {
      throw new TypeError('Failed to fetch');
    });
    vi.mocked(openHostedCheckout).mockRejectedValueOnce(new Error('Paddle.js did not load.'));
    await failsWith(() => json({ checkout: { transactionId: 'txn_01' } }, 201));

    checkout = () => json({ checkout: { transactionId: 'txn_02' } }, 201);
    fireEvent.click(update);
    expect(screen.queryByRole('alert')).toBeNull();
    await vi.waitFor(() =>
      expect(vi.mocked(openHostedCheckout).mock.calls.at(-1)?.[0]).toBe('txn_02'),
    );
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('sells packs under Add credits, waits in this tab after paying, and says when they are bought (sc-3932)', async () => {
    signedIn();
    let status = 'waiting';
    const sent = answering({
      'credit-pack': () => json({ transactionId: 'txn_02', credits: 1000, status }),
      credits: () => json({ ...CREDITS, balance: status === 'bought' ? 3140 : CREDITS.balance }),
    });
    open();

    const add = await screen.findByRole('button', { name: 'Add credits' });
    expect(add.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(add);
    expect(add.getAttribute('aria-expanded')).toBe('true');

    const pack = screen.getByRole('button', { name: /1,000 credits/ });
    expect(pack.textContent).toBe('1,000 credits$10');
    fireEvent.click(pack);

    await vi.waitFor(() => expect(openHostedCheckout).toHaveBeenCalled());
    const [transactionId, , completed] = vi.mocked(openHostedCheckout).mock.calls[0]!;
    expect(transactionId).toBe('txn_02');
    expect(sent.filter((path) => path.endsWith('/billing/credit-packs'))).toHaveLength(1);

    completed?.();
    expect(await screen.findByText('Buying 1,000 credits…')).toBeTruthy();
    expect(window.sessionStorage.getItem('soirely.packPurchases.org_1')).toContain('txn_02');

    status = 'bought';
    await vi.waitFor(() => expect(screen.queryByText('Buying 1,000 credits…')).toBeNull(), {
      timeout: 5000,
    });
    expect(await screen.findByText('Credits bought +1,000. 3,140 credits.')).toBeTruthy();
    expect(window.sessionStorage.getItem('soirely.packPurchases.org_1')).toBeNull();
  });

  it('says Credits not added when the payment page closes unpaid, with the packs still open (sc-3932)', async () => {
    signedIn();
    answering();
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Add credits' }));
    fireEvent.click(screen.getByRole('button', { name: /5,000 credits/ }));
    await vi.waitFor(() => expect(openHostedCheckout).toHaveBeenCalled());
    const [, closed] = vi.mocked(openHostedCheckout).mock.calls[0]!;

    closed();
    expect(await screen.findByText('Credits not added. Nothing was charged.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add credits' }).getAttribute('aria-expanded')).toBe(
      'true',
    );
  });

  it('shows Update to billing.manage alone, with a method, off a contract, on a card that loaded', async () => {
    signedIn(membership({ permissions: ['billing.read'] }));
    answering();
    const reader = open();
    expect(await screen.findByText('Visa ending 5556 · Expires 03/2030')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Update the payment method' })).toBeNull();
    reader.unmount();
    vi.restoreAllMocks();

    signedIn();
    answering({ 'billing-account': () => json({ ...ACCOUNT, paymentMethod: null }) });
    const free = open();
    expect(await screen.findByText('Payment method')).toBeTruthy();
    await vi.waitFor(() => expect(screen.queryByText(/No payment method/)).toBeTruthy());
    expect(screen.queryByRole('button', { name: 'Update the payment method' })).toBeNull();
    free.unmount();
    vi.restoreAllMocks();

    answering({ plan: () => json({ ...PLAN, invoiced: true, interval: null, price: null }) });
    open();
    expect(await screen.findByText('Paid by invoice under your contract.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Update the payment method' })).toBeNull();
  });

  it('shows no Update while the payment method did not load', async () => {
    signedIn();
    answering({ 'billing-account': () => json({}, 503) });
    open();

    expect(await screen.findByText('Payment method did not load.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Update the payment method' })).toBeNull();
  });
});

const CONTRACT = {
  today: '2027-11-16',
  contract: {
    startsOn: '2026-10-01',
    endsOn: '2027-09-30',
    price: 2_160_000,
    currency: 'USD',
    paymentTerms: 'net_30',
    purchaseOrder: 'PO-2026-0412',
    billingContacts: ['finance@ire.events', 'folake@ire.events'],
  },
};

describe('Recent credit entries on the Credits card (sc-99054)', () => {
  const line = (key: string, at: string, credits: number, rest: object = { kind: 'bought' }) => ({
    key,
    at,
    credits,
    channel: null,
    units: null,
    ...rest,
  });
  const LINES = [
    line('u1', '2026-11-26T14:00:00+00:00', -6, { kind: 'used', channel: 'whatsapp', units: 2 }),
    line('b1', '2026-11-26T11:00:00+00:00', 5000),
    line('u2', '2026-11-25T10:00:00+00:00', -54, { kind: 'used', channel: 'sms', units: 1 }),
    line('u3', '2026-11-25T09:00:00+00:00', -4, { kind: 'used', channel: 'ai_request', units: 2 }),
    line('r1', '2026-11-18T13:00:00+00:00', 18, { kind: 'refunded' }),
    line('r2', '2026-11-12T09:00:00+00:00', -1000, { kind: 'refunded' }),
    line('g1', '2026-11-10T09:00:00+00:00', 200, { kind: 'granted' }),
    line('l1', '2026-10-31T22:59:00+00:00', -12, { kind: 'lapsed' }),
    line('i1', '2026-10-31T23:30:00+00:00', 50, { kind: 'included' }),
  ];

  it('lists the lines newest first under their heading, dated in the organisation’s zone, with All credit entries only when there are more', async () => {
    signedIn();
    answering({
      credits: () => json({ ...CREDITS, timeZone: 'Africa/Lagos', lines: LINES, more: true }),
    });
    open();

    const card = await screen.findByRole('region', { name: 'Credits' });
    expect(within(card).getByRole('heading', { name: 'Recent credit entries' })).toBeTruthy();
    expect(
      within(card)
        .getAllByRole('listitem')
        .map((row) => row.textContent),
    ).toEqual([
      'Nov 26, 2026WhatsApp · 2 messages−6',
      'Nov 26, 2026Credits bought+5,000',
      'Nov 25, 2026SMS · 1 part−54',
      'Nov 25, 2026Assistant · 2 drafts−4',
      'Nov 18, 2026Credits returned for failed messages+18',
      'Nov 12, 2026Credit pack refunded−1,000',
      'Nov 10, 2026Added by Soirely support+200',
      'Oct 31, 2026Included credits not carried over−12',
      'Nov 1, 2026Included credits+50',
    ]);
    expect(
      within(card).getByRole('link', { name: 'All credit entries' }).getAttribute('href'),
    ).toBe('/app/settings/plan-and-billing/credits');
  });

  it.each([
    ['en', 'Credit pack payment reversed', 'Credit pack payment restored', 'Credit pack refunded'],
    [
      'es',
      'Pago del paquete de créditos anulado',
      'Pago del paquete de créditos restablecido',
      'Paquete de créditos reembolsado',
    ],
    [
      'fr',
      'Paiement du pack de crédits annulé',
      'Paiement du pack de crédits rétabli',
      'Pack de crédits remboursé',
    ],
    [
      'pt',
      'Pagamento do pacote de créditos anulado',
      'Pagamento do pacote de créditos restabelecido',
      'Pacote de créditos reembolsado',
    ],
  ])('tells a pack’s payment reversed and restored from a refund, in %s', (locale, ...words) => {
    const t = i18next.getFixedT(locale);
    const lines: CreditLine[] = [
      { key: 'v1', at: '2026-12-20T09:00:00+00:00', credits: -1000, kind: 'reversed' },
      { key: 'v2', at: '2026-12-21T09:00:00+00:00', credits: 750, kind: 'restored' },
      { key: 'v3', at: '2026-12-22T09:00:00+00:00', credits: -250, kind: 'refunded' },
    ];

    expect(lines.map((one) => lineWords(one, t))).toEqual(words);
  });

  it('lists a reversed pack with a minus and its restoration with a plus', async () => {
    signedIn();
    answering({
      credits: () =>
        json({
          ...CREDITS,
          timeZone: 'UTC',
          lines: [
            line('v2', '2026-12-21T09:00:00+00:00', 750, { kind: 'restored' }),
            line('v1', '2026-12-20T09:00:00+00:00', -1000, { kind: 'reversed' }),
          ],
          more: false,
        }),
    });
    open();

    const card = await screen.findByRole('region', { name: 'Credits' });
    expect(
      within(card)
        .getAllByRole('listitem')
        .map((row) => row.textContent),
    ).toEqual([
      'Dec 21, 2026Credit pack payment restored+750',
      'Dec 20, 2026Credit pack payment reversed−1,000',
    ]);
  });

  it('says credits moved in with a plus and moved out with a minus, each entry its own line', async () => {
    signedIn();
    answering({
      credits: () =>
        json({
          ...CREDITS,
          timeZone: 'UTC',
          lines: [
            line('m1', '2026-11-20T09:00:01+00:00', 40, { kind: 'moved' }),
            line('m2', '2026-11-20T09:00:00+00:00', 300, { kind: 'moved' }),
            line('m3', '2026-11-02T09:00:00+00:00', -25, { kind: 'moved' }),
          ],
          more: false,
        }),
    });
    open();

    const card = await screen.findByRole('region', { name: 'Credits' });
    expect(
      within(card)
        .getAllByRole('listitem')
        .map((row) => row.textContent),
    ).toEqual([
      'Nov 20, 2026Credits moved from another billing account+40',
      'Nov 20, 2026Credits moved from another billing account+300',
      'Nov 2, 2026Credits moved to another billing account−25',
    ]);
  });

  it('shows no heading, list or link with no entry, and no link with 10 lines or fewer', async () => {
    signedIn();
    let lines: unknown[] = [];
    answering({ credits: () => json({ ...CREDITS, timeZone: 'UTC', lines, more: false }) });
    const { unmount } = open();

    expect(await screen.findByText('2,140 credits')).toBeTruthy();
    expect(screen.queryByText('Recent credit entries')).toBeNull();
    unmount();

    lines = LINES;
    open();
    expect(await screen.findByText('Recent credit entries')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'All credit entries' })).toBeNull();
  });

  it('fails the whole card when a re-read fails, and Try again says Refreshing… and focuses its heading', async () => {
    signedIn();
    let credits = () => json({ ...CREDITS, timeZone: 'UTC', lines: LINES, more: false });
    answering({ credits: () => credits() });
    open();

    expect(await screen.findByText('Recent credit entries')).toBeTruthy();
    credits = () => json({}, 503);
    window.dispatchEvent(new Event('online'));

    expect(await screen.findByText('Credits did not load.')).toBeTruthy();
    expect(screen.queryByText('2,140 credits')).toBeNull();
    expect(screen.queryByText('Recent credit entries')).toBeNull();

    credits = () => json({ ...CREDITS, timeZone: 'UTC', lines: LINES, more: false });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByText('Refreshing…')).toBeTruthy();
    await vi.waitFor(() => expect(document.activeElement?.id).toBe('pb-credits'));
    expect(await screen.findByText('Recent credit entries')).toBeTruthy();
  });
});

describe('Plan and billing on a contract (sc-613)', () => {
  const invoiced = () => json({ ...PLAN, invoiced: true, interval: null, price: null });

  it('shows the term as agreed, with no discount, and no invoice list of its own', async () => {
    signedIn();
    answering({ plan: invoiced, contract: () => json(CONTRACT) });
    open();

    expect(await screen.findByText('· On a contract')).toBeTruthy();
    expect(screen.getByText('Oct 1, 2026 to Sep 30, 2027')).toBeTruthy();
    expect(screen.getByText('$21,600 for the term')).toBeTruthy();
    expect(screen.getByText('Net 30')).toBeTruthy();
    expect(screen.getByText('PO-2026-0412')).toBeTruthy();
    expect(screen.getByText('finance@ire.events, folake@ire.events')).toBeTruthy();
    expect(screen.queryByText(/discount/iu)).toBeNull();
    // Its invoices are in Tax and invoices' one list (sc-3940).
    expect(screen.queryByRole('region', { name: 'Invoices' })).toBeNull();
  });

  it('counts the days left in the term’s last 30, and says the organisation moves to Free after it', async () => {
    signedIn();
    answering({
      plan: invoiced,
      contract: () => json({ ...CONTRACT, today: '2027-09-28' }),
    });
    open();

    expect(await screen.findByText('Ends in 2 days')).toBeTruthy();
    expect(
      screen.getByText('On Oct 1, 2027, Ìrè Events moves to the free plan. Nothing is deleted.'),
    ).toBeTruthy();
  });

  it('says Ends tomorrow on the day before the term’s last, not Ends in 1 day', async () => {
    signedIn();
    answering({
      plan: invoiced,
      contract: () => json({ ...CONTRACT, today: '2027-09-29' }),
    });
    open();

    expect(await screen.findByText('Ends tomorrow')).toBeTruthy();
    expect(screen.queryByText('Ends in 1 day')).toBeNull();
    expect(
      screen.getByText('On Oct 1, 2027, Ìrè Events moves to the free plan. Nothing is deleted.'),
    ).toBeTruthy();
  });
});

describe('Your plan period end (sc-191502)', () => {
  const periodEnd = '2026-12-13T11:15:00Z';
  const enterprise = { ...PLAN, periodEnd, timeZone: 'Europe/London' };
  const agency = { ...enterprise, plan: 'agency', price: { amount: 12900, currency: 'USD' } };

  function mockBrowserZone(zone: string | null): void {
    const options = Intl.DateTimeFormat().resolvedOptions();
    if (zone == null) Reflect.deleteProperty(options, 'timeZone');
    else options.timeZone = zone;
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue(options);
  }

  describe.each([
    { zone: 'Pacific/Auckland', organisationZone: 'Europe/London', day: 14 },
    { zone: 'Europe/London', organisationZone: 'Europe/London', day: 13 },
    { zone: null, organisationZone: 'Europe/London', day: 13 },
    { zone: null, organisationZone: 'Pacific/Auckland', day: 13 },
  ])(
    'with browser zone $zone and organisation zone $organisationZone',
    ({ zone, organisationZone, day }) => {
      beforeEach(() => {
        vi.spyOn(navigator, 'language', 'get').mockReturnValue('en-GB');
        mockBrowserZone(zone);
      });

      it('shows the Agency renewal without a move', async () => {
        signedIn();
        answering({ plan: () => json({ ...agency, timeZone: organisationZone }) });
        open();

        expect(await screen.findByText(`$129 a month, renews ${day} Dec 2026`)).toBeTruthy();
      });

      it('shows an Admin the same short date for renewal and the long date for the move', async () => {
        signedIn(
          membership({
            role: { id: 'admin', seededAs: 'admin', name: null },
            permissions: ['billing.read'],
          }),
        );
        answering({
          plan: () =>
            json({
              ...agency,
              timeZone: organisationZone,
              scheduled: { plan: 'solo', at: periodEnd },
            }),
        });
        open();

        expect(await screen.findByText(`$129 a month, renews ${day} Dec 2026`)).toBeTruthy();
        expect(screen.getByText(`Moving to Solo on ${day} December 2026.`)).toBeTruthy();
        expect(
          screen.queryByRole('button', {
            name: /Change plan|Switch to yearly|Cancel plan|Keep Agency/u,
          }),
        ).toBeNull();
      });

      it.each([
        ['Your contract runs until', { invoiced: true, interval: null, price: null }],
        ['Your Enterprise trial ends on', { trial: true, interval: null, price: null }],
      ])('uses the local date in “%s”', async (line, plan) => {
        signedIn();
        answering({ plan: () => json({ ...enterprise, timeZone: organisationZone, ...plan }) });
        open();

        expect(await screen.findByText(`${line} ${day} Dec 2026`)).toBeTruthy();
      });
    },
  );

  it.each([
    ['es-ES', /al mes, se renueva el 14 dic 2026$/u],
    ['fr-FR', /par mois, renouvellement le 14 déc\. 2026$/u],
    ['pt-BR', /por mês, renova-se a 14 de dez\. de 2026$/u],
  ])('shows the Auckland Agency renewal in %s', async (locale, renewal) => {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue(locale);
    mockBrowserZone('Pacific/Auckland');
    await i18next.changeLanguage(locale);

    try {
      signedIn();
      answering({ plan: () => json(agency) });
      open();

      expect(await screen.findByText(renewal)).toBeTruthy();
    } finally {
      await act(() => i18next.changeLanguage('en'));
    }
  });
});

describe('Message rates (sc-149077)', () => {
  const rows = () =>
    within(screen.getByRole('dialog', { name: 'Message rates' }))
      .getAllByRole('listitem')
      .filter((item) => item.classList.contains('mr-rate'))
      .map((item) => item.textContent);

  it('opens from the Credits card on the organisation’s country, with the rule and the providers’ pages', async () => {
    signedIn();
    const sent = answering({ credits: () => json({ ...CREDITS, whatsAppRise: null }) });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Message rates' }));

    expect(await screen.findByText('SMS, Nigeria, per part')).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Country' })).toHaveProperty('value', 'Nigeria');
    expect(rows()).toEqual([
      'SMS, Nigeria, per part62 credits',
      'WhatsApp, Nigeria, per message2 credits',
      'WhatsApp, Nigeria, per marketing message10 credits',
    ]);
    expect(
      screen.getByText(
        /the price ÷ 0\.0063, rounded up to whole credits\. For example, USD\s0\.0842 is 14 credits\./u,
      ),
    ).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'Twilio’s SMS prices (opens in a new tab)' }),
    ).toHaveProperty('href', 'https://www.twilio.com/en-us/sms/pricing/us');
    expect(
      screen.getByRole('link', { name: 'Meta’s WhatsApp prices (opens in a new tab)' }),
    ).toHaveProperty(
      'href',
      'https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing',
    );
    expect(sent.filter((path) => path.endsWith('/billing/message-rates'))).toHaveLength(1);
    expect(screen.queryByText(/WhatsApp rates for some countries change/u)).toBeNull();
  });

  it('shows the rule for a cell with no figure and each coming change, earliest first', async () => {
    signedIn();
    answering();
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Message rates' }));
    await screen.findByText('SMS, Nigeria, per part');

    const picker = screen.getByRole('combobox', { name: 'Country' });
    fireEvent.change(picker, { target: { value: 'australia' } });
    fireEvent.keyDown(picker, { key: 'Enter' });

    expect(rows()).toEqual([
      'SMS, Australia, per partPriced by the rule below',
      'WhatsApp, Australia, per message2 credits',
      'WhatsApp, Australia, per marketing message14 creditsFrom December 13, 2026: 16 creditsFrom January 1, 2027: 14 credits',
    ]);

    fireEvent.change(picker, { target: { value: 'germany' } });
    fireEvent.keyDown(picker, { key: 'Enter' });

    expect(rows()[0]).toBe(
      'SMS, Germany, per part18 creditsFrom December 15, 2026: priced by the rule below.',
    );
  });

  it('warns of a coming WhatsApp rise on the Credits card, beside Message rates', async () => {
    signedIn();
    answering({
      credits: () =>
        json({ ...CREDITS, timeZone: 'Africa/Lagos', whatsAppRise: '2026-12-12T23:00:00+00:00' }),
    });
    open();

    expect(
      await screen.findByText('WhatsApp rates for some countries change on December 13, 2026.'),
    ).toBeTruthy();
  });

  it('says the rates did not load, and Try again reads them', async () => {
    signedIn();
    let fails = true;
    answering({
      'message-rates': () => {
        if (fails) throw new TypeError('Failed to fetch');

        return json(RATES);
      },
    });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Message rates' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Message rates did not load.');
    expect(alert.textContent).toContain(
      'Check your connection and try again. Nothing about your plan has changed.',
    );
    fails = false;
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('SMS, Nigeria, per part')).toBeTruthy();
  });

  it('ends the packs’ note with the country sentence and Message rates', async () => {
    signedIn();
    answering();
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Add credits' }));
    expect(screen.getByText(/ What a message costs depends on the country\.$/u)).toBeTruthy();
    const buttons = screen.getAllByRole('button', { name: 'Message rates' });
    fireEvent.click(buttons[buttons.length - 1] as HTMLElement);

    expect(await screen.findByText('SMS, Nigeria, per part')).toBeTruthy();
  });
});
