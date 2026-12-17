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
  billingCountry: 'US',
  country: 'US',
  sold: true,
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
      basePrice: { month: 0, year: 0 },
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
      basePrice: { month: 24900, year: 249000 },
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

function answering(
  plan: unknown,
  more: Record<string, (url: URL, init?: RequestInit) => Response> = {},
) {
  const sent: string[] = [];

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    const path = url.pathname;
    const call = `${init?.method ?? 'GET'} ${path.split('/billing/')[1] ?? path}`;
    sent.push(call);
    const answer = more[call];
    if (answer != null) return answer(url, init);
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
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-28T09:00:00Z'));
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

  it('uses the demo feature order for table rows and plan additions', async () => {
    signedIn();
    const features = ['audit_log', 'guest_data_deletion', 'margin', 'enquiries'];
    const [free, enterprise] = COMPARISON.plans;
    answering(FREE, {
      'GET plans': () =>
        json({
          ...COMPARISON,
          features,
          plans: [
            free,
            { ...enterprise, features, changes: { ...enterprise?.changes, adds: features } },
          ],
        }),
    });
    open('?plans=compare');

    const dialog = within(await screen.findByRole('dialog', { name: 'Compare plans' }));
    expect(
      await dialog.findByText('Adds Guest data deletion, Margin, Enquiries, and Audit log.'),
    ).toBeTruthy();
    expect(
      dialog
        .getAllByRole('rowheader')
        .slice(-4)
        .map((row) => row.textContent),
    ).toEqual(['Guest data deletion', 'Margin', 'Enquiries', 'Audit log']);
  });

  it.each([
    { name: 'Kenya', country: 'KE', currency: 'USD', sold: true, month: 2500, confirms: false },
    {
      name: 'United Kingdom',
      country: 'GB',
      currency: 'GBP',
      sold: true,
      month: 3900,
      confirms: true,
    },
    { name: 'Russia', country: 'RU', currency: 'USD', sold: false, month: null, confirms: true },
  ])('handles Buy Solo when the picker is on $name', async (choice) => {
    signedIn();
    const solo = {
      ...COMPARISON.plans[0],
      plan: 'solo',
      step: 'buy',
      basePrice: { month: 2500, year: 25000 },
      price: { month: 2688, year: 26875 },
    };
    const sent = answering(FREE, {
      'GET plans': (url) => {
        const billing = url.searchParams.get('country') == null;
        const basePrice =
          choice.month == null ? null : { month: choice.month, year: choice.month * 10 };
        return json({
          ...COMPARISON,
          billingCountry: 'NG',
          country: billing ? 'NG' : choice.country,
          currency: billing ? 'USD' : choice.currency,
          sold: billing || choice.sold,
          tax: { name: 'vat', shown: 'included' },
          plans: [...COMPARISON.plans, billing ? solo : { ...solo, price: basePrice, basePrice }],
        });
      },
      'POST checkout': () => json({ checkout: { transactionId: 'txn_solo' } }, 201),
    });
    open('?plans=compare');

    const picker = await screen.findByRole('combobox', { name: 'Country' });
    expect(picker).toHaveProperty('value', 'Nigeria');
    fireEvent.change(picker, { target: { value: choice.name } });
    fireEvent.click(await screen.findByRole('option', { name: choice.name }));
    fireEvent.click(await screen.findByRole('button', { name: 'Buy Solo' }));

    if (choice.confirms) {
      const ask = await screen.findByRole('alertdialog', {
        name: 'The price for your billing address',
      });
      expect(within(ask).getByText('$26.88 a month')).toBeTruthy();
      expect(sent).not.toContain('POST checkout');
      fireEvent.click(within(ask).getByRole('button', { name: 'Continue to payment' }));
    }

    await waitFor(() => expect(sent).toContain('POST checkout'));
  });

  it('keeps the comparison visible when a country lookup fails and retries that country', async () => {
    signedIn();
    const solo = {
      ...COMPARISON.plans[0],
      plan: 'solo',
      step: 'buy',
      basePrice: { month: 3400, year: 34000 },
      price: { month: 3400, year: 34000 },
    };
    const billing = { ...COMPARISON, plans: [...COMPARISON.plans, solo] };
    const lookup = vi
      .fn()
      .mockImplementationOnce(() => new Response(null, { status: 503 }))
      .mockImplementationOnce(() => json({ ...billing, country: 'BR' }));
    answering(FREE, {
      'GET plans': (url) => (url.searchParams.get('country') === 'BR' ? lookup() : json(billing)),
    });
    open('?plans=compare');

    const picker = await screen.findByRole('combobox', { name: 'Country' });
    expect(button('Buy Solo')).not.toBeNull();
    fireEvent.change(picker, { target: { value: 'Brazil' } });
    fireEvent.click(await screen.findByRole('option', { name: 'Brazil' }));

    expect(screen.getByText('Loading the prices for Brazil…')).toBeTruthy();
    expect(
      await screen.findByText(
        'The prices for Brazil did not load. Try again, or choose another country.',
      ),
    ).toBeTruthy();
    expect(screen.getByRole('table')).toBeTruthy();
    expect(screen.getByRole('heading', { name: /^What changes/u })).toBeTruthy();
    expect(button('Buy Solo')).toBeNull();
    const dialog = screen.getByRole('dialog', { name: 'Compare plans' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('button', { name: 'Buy Solo' })).toBeTruthy();
    expect(lookup).toHaveBeenCalledTimes(2);
  });

  it('hides Buy when the billing country has no price for the plan', async () => {
    signedIn();
    const solo = {
      ...COMPARISON.plans[0],
      plan: 'solo',
      step: 'buy',
      price: null,
      basePrice: null,
    };
    answering(FREE, {
      'GET plans': () =>
        json({
          ...COMPARISON,
          billingCountry: 'RU',
          country: 'RU',
          sold: false,
          plans: [...COMPARISON.plans, solo],
        }),
    });
    open('?plans=compare');

    expect(await screen.findByRole('columnheader', { name: 'Solo' })).toBeTruthy();
    expect(button('Buy Solo')).toBeNull();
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

describe('comparing the other paid plan', () => {
  it('starts on the billed interval and directs the owner back to it', async () => {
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
          step: 'elsewhere',
          sales: 'self_serve',
          price: { month: 12900, year: 129000 },
        },
      ],
    };
    answering(solo, { 'GET plans': () => json(comparison) });
    open('?plans=compare');

    const compare = await screen.findByRole('dialog', { name: 'Compare plans' });
    const monthly = await within(compare).findByRole('radio', { name: 'Monthly' });
    const yearly = within(compare).getByRole('radio', { name: 'Yearly' });
    expect((yearly as HTMLInputElement).checked).toBe(true);
    fireEvent.click(monthly);
    expect(within(compare).getByText(/Choose Yearly above/u)).toBeTruthy();
    fireEvent.click(yearly);
    expect(within(compare).queryByText(/Choose Yearly above/u)).toBeNull();
  });
});

const SOLO = { ...MONTHLY, plan: 'solo', price: { amount: 4900, currency: 'USD' } };
const SOLO_COMPARISON = {
  ...COMPARISON,
  current: 'solo',
  plans: [
    { ...COMPARISON.plans[0], step: 'downgrade' },
    {
      ...COMPARISON.plans[1],
      plan: 'agency',
      step: 'elsewhere',
      sales: 'self_serve',
      price: { month: 12900, year: 129000 },
      basePrice: { month: 12900, year: 129000 },
    },
  ],
};
const LOCKED = {
  type: 'https://soirely.com/errors/plan_renewing',
  title: 'Renewal is being processed',
  status: 409,
};

describe('paid plan moves and renewal cutoff (sc-181853)', () => {
  it('submits the displayed terms again only after the owner accepts the revised quote', async () => {
    signedIn();
    const quote = {
      due: 4355,
      dueBeforeTax: 4000,
      next: 14045,
      nextBeforeTax: 12900,
      currency: 'USD',
      nextPaymentAt: SOLO.periodEnd,
    };
    const revised = { ...quote, due: 4348, dueBeforeTax: 3994 };
    const confirm = vi.fn((_: URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      return body.due === quote.due
        ? json({ status: 'changed', preview: revised })
        : json({ status: 'unavailable', preview: revised });
    });
    answering(SOLO, {
      'GET plans': () => json(SOLO_COMPARISON),
      'POST agency-preview': () => json(quote),
      'POST agency': confirm,
    });
    open('?plans=compare');

    fireEvent.click(await screen.findByRole('button', { name: 'Move to Agency…' }));
    const ask = await screen.findByRole('alertdialog', { name: 'Move to Agency?' });
    expect(await within(ask).findByText('$43.55')).toBeTruthy();
    fireEvent.click(within(ask).getByRole('button', { name: 'Move to Agency' }));
    expect(await within(ask).findByText('Due today went from $43.55 to $43.48.')).toBeTruthy();
    expect(confirm).toHaveBeenCalledTimes(1);
    fireEvent.click(within(ask).getByRole('button', { name: 'Move to Agency' }));
    expect(await within(ask).findByText(/^We could not confirm the exact amount/u)).toBeTruthy();
    expect(confirm.mock.calls.map(([, init]) => JSON.parse(String(init?.body)))).toEqual([
      { ...quote, interval: 'month' },
      { ...revised, interval: 'month' },
    ]);
  });

  it.each([
    ['solo', 'month', 'agency', 'Yearly', 'Move to Agency…'],
    ['agency', 'year', 'solo', 'Monthly', 'Downgrade…'],
  ])(
    'keeps the renewal notice when changing intervals on %s',
    async (plan, interval, target, other, action) => {
      signedIn();
      vi.mocked(Date.now).mockReturnValue(Date.parse(SOLO.periodEnd) - 30 * 60_000);
      const comparison = {
        ...SOLO_COMPARISON,
        current: plan,
        plans: [SOLO_COMPARISON.plans[0], { ...SOLO_COMPARISON.plans[1], plan: target }],
      };
      answering({ ...SOLO, plan, interval }, { 'GET plans': () => json(comparison) });
      open();
      fireEvent.click(await screen.findByRole('button', { name: 'Change plan' }));

      const compare = within(await screen.findByRole('dialog', { name: 'Compare plans' }));
      const renewal = /^Your renewal is being processed\. You can change plans/u;
      expect(await compare.findByText(renewal)).toBeTruthy();
      fireEvent.click(compare.getByRole('radio', { name: other }));
      expect(compare.getByText(renewal)).toBeTruthy();
      expect(compare.queryByRole('button', { name: action })).toBeNull();
    },
  );

  it.each(['month', 'year'])(
    'replaces both cancellation actions at the %s cutoff',
    async (interval) => {
      signedIn();
      vi.mocked(Date.now).mockReturnValue(Date.parse(SOLO.periodEnd) - 30 * 60_000);
      answering({ ...SOLO, interval }, { 'GET plans': () => json(SOLO_COMPARISON) });
      open();
      const line = /^Your renewal is being processed and will go ahead as scheduled/u;

      expect(await screen.findByText(line)).toBeTruthy();
      expect(button('Cancel plan…')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Change plan' }));
      const compare = await screen.findByRole('dialog', { name: 'Compare plans' });
      expect(await within(compare).findByText(line)).toBeTruthy();
      expect(within(compare).queryByRole('button', { name: 'Downgrade…' })).toBeNull();
      expect(within(compare).queryByRole('button', { name: 'Move to Agency…' })).toBeNull();
    },
  );

  it.each(['your plan', 'compare plans'])(
    'refreshes and restores focus after a late cancellation from %s',
    async (from) => {
      signedIn();
      const sent = answering(SOLO, {
        'GET plans': () => json(SOLO_COMPARISON),
        'PUT scheduled-change': () => json(LOCKED, 409),
      });
      const realFocus = HTMLElement.prototype.focus;
      vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(function (
        this: HTMLElement,
        options,
      ) {
        if (this.closest('[inert]') == null) realFocus.call(this, options);
      });
      open(from === 'compare plans' ? '?plans=compare' : '');

      fireEvent.click(
        await screen.findByRole('button', {
          name: from === 'compare plans' ? 'Downgrade…' : 'Cancel plan…',
        }),
      );
      const ask = await screen.findByRole('alertdialog');
      const submit = within(ask).getByRole('button', {
        name: from === 'compare plans' ? 'Downgrade' : 'Cancel plan',
      });
      await waitFor(() => expect(submit.getAttribute('aria-disabled')).not.toBe('true'));
      fireEvent.click(submit);

      expect(await within(ask).findByText(/^Cancellation was not scheduled/u)).toBeTruthy();
      expect(
        within(ask)
          .getAllByRole('button')
          .map((one) => one.textContent),
      ).toEqual(['Close']);
      fireEvent.click(within(ask).getByRole('button', { name: 'Close' }));
      expect(sent.filter((call) => call === 'PUT scheduled-change')).toHaveLength(1);
      await waitFor(() => expect(sent.filter((call) => call === 'GET plan')).toHaveLength(2));
      await waitFor(() => {
        if (from === 'compare plans') {
          expect(document.activeElement?.getAttribute('data-renewing')).toBe('free');
        } else {
          expect(document.activeElement?.textContent).toBe('Solo');
        }
      });
    },
  );
});
