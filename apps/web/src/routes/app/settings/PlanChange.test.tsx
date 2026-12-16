import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setSessionState, type Session } from '../../../session.ts';
import { OWNER_PERMISSIONS, membership } from '../../../test-memberships.ts';
import { atWideWidth } from '../../../test-widths.ts';
import { routes } from '../../index.tsx';

vi.mock('../../../paddle.ts', () => ({ openHostedCheckout: vi.fn(async () => undefined) }));

function signedIn(permissions = OWNER_PERMISSIONS): void {
  const organisation = membership({ permissions });
  const session: Session = {
    name: 'Folake Adeyemi',
    email: 'folake@ire.events',
    verified: true,
    complete: true,
    awaiting: null,
    userId: 'u1',
    needsOrganisation: false,
    organisation,
    organisations: [organisation],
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

const MONTHLY = {
  plan: 'enterprise',
  status: 'active',
  invoiced: false,
  interval: 'month',
  price: { amount: 24900, currency: 'USD' },
  periodEnd: '2026-12-02T09:00:00+00:00',
  onContract: false,
  selfServe: true,
  scheduled: null,
};

const FREE = {
  ...MONTHLY,
  plan: 'free',
  interval: null,
  price: null,
  periodEnd: null,
  selfServe: false,
};

const AMOUNTS = { email: 2500, assistantDrafts: 5, storageBytes: 2_000_000_000, credits: 50 };

const COMPARISON = {
  current: 'free',
  currency: 'USD',
  tax: { name: 'sales_tax', shown: 'plus' },
  features: ['audit_log'],
  plans: [
    {
      plan: 'free',
      step: 'current',
      sales: 'self_serve',
      listPricePublished: true,
      price: { month: 0, year: 0 },
      limits: { liveEvents: 2, peoplePerEvent: 100, teamSeats: 3, ...AMOUNTS },
      features: [],
      changes: null,
    },
    {
      plan: 'enterprise',
      step: 'talk',
      sales: 'contract',
      listPricePublished: true,
      price: { month: 24900, year: 249000 },
      limits: { liveEvents: null, peoplePerEvent: null, teamSeats: null, ...AMOUNTS },
      features: ['audit_log'],
      changes: {
        eventsOver: null,
        peopleOver: null,
        seatsOver: null,
        eventsFreed: { have: 2, allowed: 2 },
        peopleFreed: null,
        seatsFreed: null,
        monthly: AMOUNTS,
        monthlyWas: AMOUNTS,
        settingsOff: [],
        settingsBack: [],
        adds: ['audit_log'],
      },
    },
  ],
};

function answering(plan: unknown, more: Record<string, () => Response> = {}) {
  const sent: string[] = [];

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const path = new URL(String(input)).pathname;
    const call = `${init?.method ?? 'GET'} ${path.split('/billing/')[1] ?? path}`;
    sent.push(call);
    const answer = more[call];
    if (answer != null) return answer();
    if (call === 'GET plan') return json(plan);
    if (call === 'GET plans') return json(COMPARISON);
    throw new TypeError('Failed to fetch');
  });

  return sent;
}

function open(search = '') {
  return render(
    <RouterProvider
      router={createMemoryRouter(routes, {
        initialEntries: [`/app/settings/plan-and-billing${search}`],
      })}
    />,
  );
}

const button = (name: string | RegExp) => screen.queryByRole('button', { name });

beforeEach(() => {
  atWideWidth();
  window.sessionStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Plan and billing › changing plan (sc-3935)', () => {
  it('offers Change plan, Switch to yearly and Cancel plan on a monthly self-serve plan', async () => {
    signedIn();
    answering(MONTHLY);
    open();

    expect(await screen.findByRole('button', { name: 'Change plan' })).toBeTruthy();
    expect(button('Switch to yearly')).toBeTruthy();
    expect(button('Cancel plan…')).toBeTruthy();
  });

  it('shows none of them without billing.manage', async () => {
    signedIn(OWNER_PERMISSIONS.filter((one) => one !== 'billing.manage'));
    const sent = answering(MONTHLY);
    open('?plans=compare');

    expect(await screen.findByText('$249 a month, renews Dec 2, 2026')).toBeTruthy();
    expect(button('Change plan')).toBeNull();
    expect(button('Switch to yearly')).toBeNull();
    expect(button('Cancel plan…')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(sent).not.toContain('GET plans');
  });

  it('opens Compare plans from a link, with the contract plan’s price and Talk to us', async () => {
    signedIn();
    answering(FREE);
    open('?plans=compare');

    const dialog = await screen.findByRole('dialog', { name: 'Compare plans' });
    expect(await within(dialog).findByText('From $249 plus sales tax a month')).toBeTruthy();
    expect(within(dialog).queryByText(/^Prices include/u)).toBeNull();
    expect(within(dialog).getByRole('button', { name: 'Talk to us' })).toBeTruthy();
    expect(within(dialog).queryByRole('button', { name: 'Upgrade' })).toBeNull();
  });

  it('names the tax under the table where the prices include it', async () => {
    signedIn();
    answering(FREE, {
      'GET plans': () => json({ ...COMPARISON, tax: { name: 'vat', shown: 'included' } }),
    });
    open('?plans=compare');

    const dialog = await screen.findByRole('dialog', { name: 'Compare plans' });
    const line = await within(dialog).findByText('Prices include VAT.');
    expect(within(dialog).getByRole('table').getAttribute('aria-describedby')).toBe(line.id);
  });

  it.each([
    ['live_events', 'Enterprise'],
    ['team_seats', 'Enterprise'],
  ])(
    'brings the roomier plan into view from the Ask an owner email’s %s link (sc-100169)',
    async (limit, name) => {
      const scrolled: (string | null)[] = [];
      Element.prototype.scrollIntoView = function scrollIntoView(this: Element) {
        scrolled.push(this.getAttribute('aria-label'));
      };
      signedIn();
      answering(FREE);
      open(`?organisation=org_1&plans=compare&limit=${limit}`);

      const dialog = await screen.findByRole('dialog', { name: 'Compare plans' });
      await within(dialog).findByRole('button', { name: 'Talk to us' });
      await waitFor(() => expect(scrolled).toEqual([expect.stringContaining(name)]));
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
    },
  );

  it('opens no dialog from that link for a contract, and refuses somebody no longer in the organisation (sc-100169)', async () => {
    signedIn();
    const sent = answering({ ...MONTHLY, invoiced: true, onContract: true, selfServe: false });
    const first = open('?organisation=org_1&plans=compare&limit=team_seats');

    expect(await screen.findByRole('button', { name: 'Talk to us' })).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(sent).not.toContain('GET plans');
    first.unmount();

    open('?organisation=org_gone&plans=compare&limit=team_seats');

    expect(await screen.findByRole('heading', { level: 1 })).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(button('Talk to us')).toBeNull();
  });

  it('offers only Keep while a cancel is scheduled, and a link does not open Compare plans', async () => {
    signedIn();
    const sent = answering({
      ...MONTHLY,
      scheduled: { plan: 'free', at: '2026-12-02T09:00:00+00:00' },
    });
    open('?plans=compare');

    expect(await screen.findByText('Moving to Free on Wednesday, Dec 2.')).toBeTruthy();
    expect(button('Keep Enterprise')).toBeTruthy();
    expect(button('Change plan')).toBeNull();
    expect(button('Switch to yearly')).toBeNull();
    expect(button('Cancel plan…')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(sent).not.toContain('GET plans');
  });

  it('sends a contract’s Talk to us and answers a repeat with the first one’s time', async () => {
    signedIn();
    const sent = answering(
      { ...MONTHLY, invoiced: true, onContract: true, selfServe: false, interval: null },
      { 'POST enquiry': () => json({ sent: false, sentAt: new Date().toISOString() }) },
    );
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Talk to us' }));

    expect(await screen.findByText(/^Already sent today at \d{2}:\d{2}/u)).toBeTruthy();
    expect(button('Change plan')).toBeNull();
    expect(sent.filter((call) => call === 'POST enquiry')).toHaveLength(1);
  });

  it('says nothing was charged when the provider refuses the year, and keeps it monthly', async () => {
    signedIn();
    answering(MONTHLY, {
      'GET yearly': () =>
        json({
          price: 249000,
          due: 224100,
          currency: 'USD',
          nextPaymentAt: '2027-12-01T09:00:00Z',
        }),
      'POST yearly': () =>
        json(
          { type: 'https://soirely.com/errors/payment_refused', title: 'Refused', status: 409 },
          409,
        ),
    });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Switch to yearly' }));
    const ask = await screen.findByRole('alertdialog');
    await within(ask).findByText(/\$2,241 due today/u);
    fireEvent.click(within(ask).getByRole('button', { name: 'Switch to yearly' }));

    expect(await screen.findByText(/Nothing was charged, and Ìrè Events stays on/u)).toBeTruthy();
    expect(button('Update payment method')).toBeTruthy();
    expect(button('Keep monthly')).toBeTruthy();
    expect(button('Update payment method')?.parentElement?.classList).toContain('is-fit');
  });

  it('keeps the tab’s waiting line across a reload, with no plan buttons', async () => {
    window.sessionStorage.setItem(
      'soirely.planPayment.org_1',
      JSON.stringify({ plan: 'enterprise', interval: 'year', paidAt: Date.now() - 121_000 }),
    );
    signedIn();
    answering(MONTHLY);
    open();

    expect(await screen.findByText('Your payment is being confirmed.')).toBeTruthy();
    expect(screen.getByText('We’ll email you once it is confirmed.')).toBeTruthy();
    expect(button('Change plan')).toBeNull();
    expect(button('Switch to yearly')).toBeNull();
  });
});

describe('moving to Agency', () => {
  it('starts on the billed interval, shows the provider quote and keeps Solo after a refusal', async () => {
    signedIn();
    const solo = {
      ...MONTHLY,
      plan: 'solo',
      interval: 'year',
      price: { amount: 49000, currency: 'USD' },
    };
    const comparison = {
      ...COMPARISON,
      current: 'solo',
      plans: [
        ...COMPARISON.plans,
        {
          ...COMPARISON.plans[1],
          plan: 'agency',
          step: 'move_up',
          sales: 'self_serve',
          price: { month: 12900, year: 129000 },
        },
      ],
    };
    const sent = answering(solo, {
      'GET plans': () => json(comparison),
      'POST agency-preview': () =>
        json({
          due: 4800,
          dueBeforeTax: 4000,
          next: 140610,
          nextBeforeTax: 129000,
          currency: 'USD',
          nextPaymentAt: MONTHLY.periodEnd,
        }),
      'POST agency': () =>
        json(
          { type: 'https://soirely.com/errors/payment_refused', title: 'Refused', status: 409 },
          409,
        ),
    });
    open('?plans=compare');

    const compare = await screen.findByRole('dialog', { name: 'Compare plans' });
    const monthly = await within(compare).findByRole('radio', { name: 'Monthly' });
    const yearly = within(compare).getByRole('radio', { name: 'Yearly' });
    expect(yearly).toBeChecked();
    fireEvent.click(monthly);
    expect(within(compare).queryByRole('button', { name: 'Move to Agency…' })).toBeNull();
    expect(within(compare).getByText(/Choose Yearly above/u)).toBeTruthy();

    fireEvent.click(yearly);
    fireEvent.click(within(compare).getByRole('button', { name: 'Move to Agency…' }));
    const ask = await screen.findByRole('alertdialog', { name: 'Move to Agency?' });
    expect(await within(ask).findByText('$40 plus sales tax')).toBeTruthy();
    expect(within(ask).getByText(/\$1,290 plus sales tax a year/u)).toBeTruthy();
    expect(sent).not.toContain('POST agency');
    fireEvent.click(within(ask).getByRole('button', { name: 'Move to Agency' }));
    expect(await within(ask).findByRole('alert')).toHaveTextContent(/stays on Solo/u);
    expect(within(ask).getByRole('button', { name: 'Update payment method' })).toBeTruthy();
  });
});
