import { formatLongDate } from '@soirely/domain';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setSessionState, type Session } from '../../../session.ts';
import { OWNER_PERMISSIONS, membership } from '../../../test-memberships.ts';
import { atWideWidth } from '../../../test-widths.ts';
import { routes } from '../../index.tsx';
import { planChangeDate } from './planChange.ts';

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
      limits: { liveEvents: null, peoplePerEvent: 10_000, teamSeats: null, ...AMOUNTS },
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
  more: Record<string, (url: URL, init?: RequestInit) => Response | Promise<Response>> = {},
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

function browserIn(timeZone: string | null): void {
  const options = Intl.DateTimeFormat().resolvedOptions();
  if (timeZone == null) Reflect.deleteProperty(options, 'timeZone');
  else options.timeZone = timeZone;
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue(options);
}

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

  it('lists table rows and plan additions in the demo’s order, without Branding or API', async () => {
    signedIn();
    const features = ['api', 'audit_log', 'branding', 'guest_data_deletion', 'margin', 'enquiries'];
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
        .slice(-5)
        .map((row) => row.textContent),
    ).toEqual(['Credits each month', 'Guest data deletion', 'Margin', 'Enquiries', 'Audit log']);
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

  it.each([
    { country: 'BR', name: 'Brazil' },
    { country: 'NL', name: 'Netherlands' },
  ])(
    'keeps the comparison visible when a lookup for $name fails and retries it',
    async ({ country, name }) => {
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
        .mockImplementationOnce(() => json({ ...billing, country }));
      answering(FREE, {
        'GET plans': (url) =>
          url.searchParams.get('country') === country ? lookup() : json(billing),
      });
      open('?plans=compare');

      const picker = await screen.findByRole('combobox', { name: 'Country' });
      expect(button('Buy Solo')).not.toBeNull();
      fireEvent.change(picker, { target: { value: name } });
      fireEvent.click(await screen.findByRole('option', { name }));

      const dialog = within(screen.getByRole('dialog', { name: 'Compare plans' }));
      expect(picker).toHaveProperty('value', name);
      expect(dialog.getByRole('status').textContent).toContain(name);
      expect((await dialog.findByRole('alert')).textContent).toContain(name);
      expect(screen.getByRole('table')).toBeTruthy();
      expect(screen.getByRole('heading', { name: /^What changes/u })).toBeTruthy();
      expect(button('Buy Solo')).toBeNull();
      fireEvent.click(dialog.getByRole('button', { name: 'Try again' }));

      expect(await screen.findByRole('button', { name: 'Buy Solo' })).toBeTruthy();
      expect(lookup).toHaveBeenCalledTimes(2);
    },
  );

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

    expect(await screen.findByText('Moving to Free on Wednesday, Dec 2, 2026.')).toBeTruthy();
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
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('en-GB');
    browserIn('Pacific/Auckland');
    vi.mocked(Date.now).mockReturnValue(Date.parse('2026-12-17T09:00:00Z'));
    const quote = {
      due: 3600,
      dueBeforeTax: 3000,
      next: 99000,
      nextBeforeTax: 82500,
      currency: 'GBP',
      nextPaymentAt: '2027-12-17T12:00:00Z',
    };
    const revised = {
      ...quote,
      due: 3540,
      dueBeforeTax: 2950,
      nextPaymentAt: '2028-01-17T12:00:00Z',
    };
    const confirm = vi.fn((_: URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      return body.due === quote.due
        ? json({ status: 'changed', preview: revised })
        : json({ status: 'unavailable', preview: revised });
    });
    answering(
      { ...SOLO, interval: 'year', periodEnd: quote.nextPaymentAt },
      {
        'GET plans': () =>
          json({ ...SOLO_COMPARISON, currency: 'GBP', tax: { name: 'vat', shown: 'included' } }),
        'POST agency-preview': () => json(quote),
        'POST agency': confirm,
      },
    );
    open('?plans=compare');

    fireEvent.click(await screen.findByRole('button', { name: 'Move to Agency…' }));
    const ask = await screen.findByRole('alertdialog', { name: 'Move to Agency?' });
    expect(
      await within(ask).findByText('Next payment 18 December 2027: £990 a year.'),
    ).toBeTruthy();
    fireEvent.click(within(ask).getByRole('button', { name: 'Move to Agency' }));
    expect(await within(ask).findByText('Due today went from £36 to £35.40.')).toBeTruthy();
    expect(
      within(ask).getByText('The next payment date changed (18 December 2027 → 18 January 2028).'),
    ).toBeTruthy();
    expect(within(ask).getByText('Next payment 18 January 2028: £990 a year.')).toBeTruthy();
    expect(confirm).toHaveBeenCalledTimes(1);
    fireEvent.click(within(ask).getByRole('button', { name: 'Move to Agency' }));
    expect(await within(ask).findByText(/^We could not confirm the exact amount/u)).toBeTruthy();
    expect(within(ask).queryByText(/^Next payment/u)).toBeNull();
    expect(within(ask).getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(within(ask).getByRole('button', { name: 'Close' })).toBeTruthy();
    expect(confirm.mock.calls.map(([, init]) => JSON.parse(String(init?.body)))).toEqual([
      { ...quote, interval: 'year' },
      { ...revised, interval: 'year' },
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
      const line = /^Your renewal will go ahead as scheduled/u;

      expect(await screen.findByText(line)).toBeTruthy();
      expect(button('Cancel plan…')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Change plan' }));
      const compare = await screen.findByRole('dialog', { name: 'Compare plans' });
      expect(await within(compare).findByText(line)).toBeTruthy();
      expect(within(compare).queryByRole('button', { name: 'Downgrade…' })).toBeNull();
      expect(within(compare).queryByRole('button', { name: 'Move to Agency…' })).toBeNull();
    },
  );

  it('names the current plan while cancellation details are loading', async () => {
    signedIn();
    let answer: (response: Response) => void = () => undefined;
    const pending = new Promise<Response>((resolve) => {
      answer = resolve;
    });
    answering(SOLO, { 'GET plans': () => pending });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel plan…' }));

    const ask = within(screen.getByRole('alertdialog', { name: 'Cancel Solo?' }));
    expect(ask.getByText(/stays on Solo until .* then moves to Free/u)).toBeTruthy();
    expect(ask.getByRole('button', { name: 'Keep Solo' })).toBeTruthy();
    const submit = ask.getByRole('button', { name: 'Cancel plan' });
    expect(submit.getAttribute('aria-disabled')).toBe('true');

    answer(json(SOLO_COMPARISON));
    await waitFor(() => expect(submit.getAttribute('aria-disabled')).not.toBe('true'));
  });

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
      const ask = await screen.findByRole('alertdialog', {
        name: from === 'compare plans' ? 'Downgrade to Free?' : 'Cancel Solo?',
      });
      expect(within(ask).getByText(/Wednesday, Dec 2, 2026/u)).toBeTruthy();
      expect(within(ask).getByRole('button', { name: 'Keep Solo' })).toBeTruthy();
      const submit = within(ask).getByRole('button', {
        name: from === 'compare plans' ? 'Downgrade' : 'Cancel plan',
      });
      await waitFor(() => expect(submit.getAttribute('aria-disabled')).not.toBe('true'));
      fireEvent.click(submit);

      expect(
        await screen.findByText(/^End-of-period cancellation was not scheduled/u),
      ).toBeTruthy();
      const late = within(screen.getByRole('alertdialog'));
      expect(late.getAllByRole('button').map((one) => one.textContent)).toEqual(['Close']);
      expect(late.queryByRole('link', { name: 'Refund policy' })).toBeNull();
      fireEvent.click(late.getByRole('button', { name: 'Close' }));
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

describe.each([
  ['Cancel plan…', 'Cancel plan'],
  ['Downgrade…', 'Downgrade'],
] as const)('Free moves from %s (sc-193875)', (action, submit) => {
  it.each([
    ['solo', 'Solo', 'month'],
    ['solo', 'Solo', 'year'],
    ['agency', 'Agency', 'month'],
    ['agency', 'Agency', 'year'],
    ['enterprise', 'Enterprise', 'month'],
    ['enterprise', 'Enterprise', 'year'],
  ] as const)(
    'keeps the dated year from %s (%s) on the %s interval',
    async (key, name, interval) => {
      signedIn();
      vi.spyOn(navigator, 'language', 'get').mockReturnValue('en-US');
      vi.mocked(Date.now).mockReturnValue(Date.parse('2026-12-18T12:00:00Z'));
      const periodEnd = interval === 'month' ? '2026-12-31T12:00:00Z' : '2027-12-19T12:00:00Z';
      const date = interval === 'month' ? 'Thursday, Dec 31, 2026' : 'Sunday, Dec 19, 2027';
      const plan = { ...MONTHLY, plan: key, interval, periodEnd };
      const scheduled = { ...plan, scheduled: { plan: 'free', at: periodEnd } };
      let moved = false;
      answering(plan, {
        'GET plan': () => json(moved ? scheduled : plan),
        'GET plans': () => json({ ...SOLO_COMPARISON, current: key }),
        'PUT scheduled-change': () => {
          moved = true;

          return json(scheduled);
        },
      });
      open(action === 'Downgrade…' ? '?plans=compare' : '');

      fireEvent.click(await screen.findByRole('button', { name: action }));
      const ask = within(
        await screen.findByRole('alertdialog', {
          name: action === 'Downgrade…' ? 'Downgrade to Free?' : `Cancel ${name}?`,
        }),
      );
      expect(
        ask.getByText(`Ìrè Events stays on ${name} until ${date}, then moves to Free.`, {
          exact: false,
        }),
      ).toBeTruthy();
      expect(ask.getByRole('button', { name: `Keep ${name}` })).toBeTruthy();
      const confirm = ask.getByRole('button', { name: submit });
      await waitFor(() => expect(confirm.getAttribute('aria-disabled')).not.toBe('true'));
      fireEvent.click(confirm);

      expect(await screen.findByText(`Moving to Free on ${date}.`)).toBeTruthy();
      expect(button(`Keep ${name}`)).toBeTruthy();
    },
  );
});

it('uses the supplied time zone for a move to Free near midnight', () => {
  const periodEnd = '2027-01-01T00:30:00Z';

  expect(planChangeDate('free', periodEnd, 'en-US', 'UTC')).toBe('Friday, Jan 1, 2027');
  expect(planChangeDate('free', periodEnd, 'en-US', 'America/New_York')).toBe(
    'Thursday, Dec 31, 2026',
  );
});

describe('immediate cancellation (sc-201662)', () => {
  const undated = { kind: 'undated' };

  it.each(['Cancel plan…', 'Downgrade…'])(
    'explains the immediate option from %s',
    async (action) => {
      signedIn();
      const sent = answering(
        { ...SOLO, immediateCancellation: undated },
        { 'GET plans': () => json(SOLO_COMPARISON) },
      );
      open(action === 'Downgrade…' ? '?plans=compare' : '');

      fireEvent.click(await screen.findByRole('button', { name: action }));
      const ask = within(await screen.findByRole('alertdialog'));
      expect(ask.getByRole('link', { name: 'Refund policy' }).getAttribute('href')).toBe(
        '/refund-policy',
      );
      expect(sent).not.toContain('PUT scheduled-change');
      await waitFor(() => expect(document.activeElement).toBe(ask.getByRole('heading')));
    },
  );

  it.each(['free', 'solo'] as const)(
    'shows the route during a scheduled move to %s',
    async (plan) => {
      signedIn();
      answering({
        ...SOLO,
        plan: 'agency',
        scheduled: { plan, at: SOLO.periodEnd },
        immediateCancellation: undated,
      });
      open();

      expect(await screen.findByText('Contact Support to ask about cancelling now.')).toBeTruthy();
      expect(button('Cancel plan…')).toBeNull();
    },
  );

  it('shows the confirmed calendar date and governing zone alongside the period-end date', async () => {
    signedIn();
    browserIn('Pacific/Auckland');
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('en-GB');
    answering({
      ...SOLO,
      periodEnd: '2026-12-02T20:00:00Z',
      immediateCancellation: { kind: 'dated', day: '2026-11-30', zone: 'Europe/London' },
    });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Cancel plan…' }));
    const ask = within(screen.getByRole('alertdialog'));
    expect(ask.getByText(/30 November 2026 \(London time\)/u)).toBeTruthy();
    expect(ask.getByText(/3 Dec 2026, then moves to Free/u)).toBeTruthy();
    expect(ask.getByRole('link', { name: 'How to cancel now' }).getAttribute('href')).toBe(
      '/refund-policy',
    );
  });

  it('retains the option at the cutoff for a manager with unresolved evidence', async () => {
    signedIn();
    vi.mocked(Date.now).mockReturnValue(Date.parse(SOLO.periodEnd) - 30 * 60_000);
    answering({ ...SOLO, immediateCancellation: undated });
    open();

    expect(await screen.findByText('Contact Support to ask about cancelling now.')).toBeTruthy();
    expect(button('Cancel plan…')).toBeNull();
  });

  it('retains the option when scheduling is refused during renewal', async () => {
    signedIn();
    answering(
      { ...SOLO, immediateCancellation: undated },
      {
        'GET plans': () => json(SOLO_COMPARISON),
        'PUT scheduled-change': () => json(LOCKED, 409),
      },
    );
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel plan…' }));
    const confirm = screen.getByRole('button', { name: 'Cancel plan' });
    await waitFor(() => expect(confirm.getAttribute('aria-disabled')).not.toBe('true'));
    fireEvent.click(confirm);

    await screen.findByRole('button', { name: 'Close' });
    const late = within(screen.getByRole('alertdialog'));
    expect(late.getByRole('link', { name: 'Refund policy' })).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(late.getByRole('heading')));
  });

  it('keeps the pending move visible to someone who cannot cancel', async () => {
    signedIn(OWNER_PERMISSIONS.filter((permission) => permission !== 'billing.manage'));
    answering({
      ...SOLO,
      scheduled: { plan: 'free', at: SOLO.periodEnd },
      immediateCancellation: undated,
    });
    open();

    expect(await screen.findByText(/Moving to Free/u)).toBeTruthy();
    expect(screen.queryByText('Contact Support to ask about cancelling now.')).toBeNull();
  });
});

describe('Solo and Agency move dates (sc-191451)', () => {
  const periodEnd = '2027-01-18T11:15:00Z';
  const agency = { ...SOLO, plan: 'agency', periodEnd, timeZone: 'Europe/London' };
  const scheduled = { ...agency, scheduled: { plan: 'solo', at: periodEnd } };
  const moving = 'Moving to Solo on 19 January 2027.';

  beforeEach(() => {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('en-GB');
  });

  it.each([
    ['en-GB', '19 January 2027'],
    ['es-ES', '19 de enero de 2027'],
    ['fr-FR', '19 janvier 2027'],
    ['pt-PT', '19 de janeiro de 2027'],
  ])('uses the CLDR long date for %s', (locale, expected) => {
    expect(formatLongDate(periodEnd, locale, 'Pacific/Auckland')).toBe(expected);
  });

  it('shows the long effective date before and after a late yearly downgrade', async () => {
    signedIn();
    browserIn('Pacific/Auckland');
    const comparison = {
      ...SOLO_COMPARISON,
      current: 'agency',
      plans: [{ ...SOLO_COMPARISON.plans[1], plan: 'solo', step: 'downgrade' }],
    };
    answering(
      { ...agency, interval: 'year', immediateCancellation: { kind: 'undated' } },
      {
        'GET plans': () => json(comparison),
        'PUT scheduled-change': () => json(LOCKED, 409),
      },
    );
    open('?plans=compare');

    fireEvent.click(await screen.findByRole('button', { name: 'Downgrade…' }));
    const ask = within(await screen.findByRole('alertdialog', { name: 'Downgrade to Solo?' }));
    expect(
      ask.getByText(/stays on Agency until 19 January 2027, then moves to Solo/u),
    ).toBeTruthy();
    expect(ask.getByText(/acting before 18 January 2027, 23:45 GMT\+13/u)).toBeTruthy();
    expect(ask.queryByRole('link', { name: 'Refund policy' })).toBeNull();
    fireEvent.click(ask.getByRole('button', { name: 'Downgrade' }));
    expect(await ask.findByText(/will renew on Agency on 19 January 2027/u)).toBeTruthy();
    expect(ask.queryByRole('link', { name: 'Refund policy' })).toBeNull();
  });

  it('keeps the scheduled date when Keep Agency is refused', async () => {
    signedIn();
    browserIn('Pacific/Auckland');
    answering(scheduled, { 'DELETE scheduled-change': () => json(LOCKED, 409) });
    open();
    expect(await screen.findByText(moving)).toBeTruthy();
    expect(
      screen.getByText('To keep Agency, act before 18 January 2027, 23:45 GMT+13.'),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Keep Agency' }));
    expect(
      await screen.findByText(/It is too late to keep Agency.*19 January 2027\./u),
    ).toBeTruthy();
    expect(screen.getByText(moving)).toBeTruthy();
  });

  it.each([
    ['Pacific/Auckland', '19 January 2027', '19 January 2027, 03:01 GMT+13'],
    ['America/New_York', '18 January 2027', '18 January 2027, 09:01 GMT-5'],
    [null, '18 January 2027', '18 January 2027, 14:01 UTC'],
  ])(
    'shows the same move and cutoff dates before and after scheduling in %s',
    async (zone, date, cutoff) => {
      signedIn();
      browserIn(zone);
      const ends = '2027-01-18T14:31:00Z';
      const plan = { ...agency, periodEnd: ends };
      let moved = false;
      answering(plan, {
        'GET plan': () => json(moved ? { ...plan, scheduled: { plan: 'solo', at: ends } } : plan),
        'GET plans': () =>
          json({
            ...SOLO_COMPARISON,
            current: 'agency',
            plans: [{ ...SOLO_COMPARISON.plans[1], plan: 'solo', step: 'downgrade' }],
          }),
        'PUT scheduled-change': () => {
          moved = true;

          return json({ ...plan, scheduled: { plan: 'solo', at: ends } });
        },
      });
      open('?plans=compare');

      fireEvent.click(await screen.findByRole('button', { name: 'Downgrade…' }));
      const ask = within(await screen.findByRole('alertdialog', { name: 'Downgrade to Solo?' }));
      expect(
        ask.getByText(`Ìrè Events stays on Agency until ${date}, then moves to Solo.`, {
          exact: false,
        }),
      ).toBeTruthy();
      expect(
        ask.getByText(`If you change your mind, you can keep Agency by acting before ${cutoff}.`),
      ).toBeTruthy();
      fireEvent.click(ask.getByRole('button', { name: 'Downgrade' }));
      expect(await screen.findByText(`Moving to Solo on ${date}.`)).toBeTruthy();
      expect(screen.getByText(`To keep Agency, act before ${cutoff}.`)).toBeTruthy();
    },
  );

  it.each([true, false])(
    'shows only the allowed dates during renewal (manages: %s)',
    async (manages) => {
      browserIn('Pacific/Auckland');
      signedIn(
        manages ? OWNER_PERMISSIONS : OWNER_PERMISSIONS.filter((one) => one !== 'billing.manage'),
      );
      vi.mocked(Date.now).mockReturnValue(Date.parse(periodEnd) - 15 * 60_000);
      answering(scheduled);
      open();

      expect(await screen.findByText(moving)).toBeTruthy();
      const renewal =
        'Your renewal is being processed. The move to Solo will go ahead on 19 January 2027.';
      if (manages) expect(await screen.findByText(renewal)).toBeTruthy();
      else expect(screen.queryByText(renewal)).toBeNull();
      expect(screen.queryByText(/To keep Agency, act before/u)).toBeNull();
      expect(button('Keep Agency')).toBeNull();
    },
  );
});
