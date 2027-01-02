import { ApiError, type PlanComparison } from '@soirely/api-client';
import { limitRefusalOf, type LimitMetAt, type Translate } from '@soirely/domain';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import i18next from 'i18next';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import '../i18n/index.ts';
import { LayersContext, useDeskLayers } from '../layers.ts';
import { __setSessionState, type Session } from '../session.ts';
import { OWNER_PERMISSIONS, membership } from '../test-memberships.ts';

import { LimitRefusalDialog } from './LimitRefusal.tsx';

function signedIn(permissions: readonly string[], plan: 'free' | 'solo' = 'free'): void {
  const organisation = membership({ permissions: [...permissions], plan });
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

const NOBODY_ELSE = OWNER_PERMISSIONS.filter((one) => one !== 'billing.manage');

const AMOUNTS = { email: 2500, assistantDrafts: 5, storageBytes: 2_000_000_000, credits: 50 };

const COMPARISON: PlanComparison = {
  current: 'free',
  billingCountry: 'US',
  country: 'US',
  sold: true,
  currency: 'USD',
  tax: { name: 'sales_tax', shown: 'plus' },
  features: [],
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
      listPricePublished: false,
      price: null,
      basePrice: null,
      limits: { liveEvents: null, peoplePerEvent: 10_000, teamSeats: null, ...AMOUNTS },
      features: [],
      changes: {
        eventsOver: null,
        peopleOver: null,
        seatsOver: null,
        eventsFreed: null,
        peopleFreed: null,
        seatsFreed: null,
        monthly: AMOUNTS,
        monthlyWas: AMOUNTS,
        settingsOff: [],
        settingsBack: [],
        adds: [],
      },
    },
  ],
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function answering(asks: (() => Response | Promise<Response>)[] = []) {
  const sent: { call: string; body: string | null }[] = [];

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const path = new URL(String(input)).pathname;
    sent.push({
      call: `${init?.method ?? 'GET'} ${path}`,
      body: typeof init?.body === 'string' ? init.body : null,
    });
    if (path.endsWith('/billing/plans')) return json(COMPARISON);
    if (path.endsWith('/billing/enquiry')) return json({ sent: true });
    const next = path.endsWith('/plan-asks') ? asks.shift() : undefined;
    if (next != null) return next();
    throw new TypeError('Failed to fetch');
  });

  return sent;
}

function refusal(at: LimitMetAt, members: Record<string, unknown> = {}) {
  const error = new ApiError({
    type: 'https://soirely.com/errors/plan_limit_reached',
    title: 'No.',
    status: 403,
    limit: 'guests_per_event',
    plan: 'free',
    used: 100,
    allowed: 100,
    organisationId: 'org_1',
    onContract: false,
    organisation: 'Ìrè Events',
    ...members,
  });

  return (
    limitRefusalOf(error, at, i18next.t as unknown as Translate, 'en-GB') ?? expect.fail('none')
  );
}

function Page(props: { at: LimitMetAt; members?: Record<string, unknown> }) {
  const { layers, setHost } = useDeskLayers();

  return (
    <MemoryRouter>
      <LayersContext value={layers}>
        <LimitRefusalDialog
          refusal={refusal(props.at, props.members)}
          eventId="evt_1"
          onBack={() => undefined}
        />
        <div className="desk">
          <div ref={setHost} />
        </div>
      </LayersContext>
    </MemoryRouter>
  );
}

const button = (name: string) => screen.queryByRole('button', { name });
const asked = (sent: ReturnType<typeof answering>) =>
  sent.filter(({ call }) => call.endsWith('/plan-asks'));

const scrolled: Element[] = [];

it.each([
  ['en', 'Free'],
  ['es', 'Gratuito'],
  ['fr', 'Gratuit'],
  ['pt', 'Gratuito'],
])('uses the billing plan name in all ordinary refusals in %s', (locale, free) => {
  const t = i18next.getFixedT(locale) as Translate;
  const cases = [
    ['makeLive', 'live_events'],
    ['guestAdded', 'guests_per_event'],
    ['seatInvite', 'team_seats'],
    ['seatApprove', 'team_seats'],
    ['seatRestore', 'team_seats'],
  ] as const;

  for (const [plan, name] of [
    ['free', free],
    ['enterprise', 'Enterprise'],
  ] as const) {
    for (const [at, limit] of cases) {
      const error = new ApiError({
        type: 'https://soirely.com/errors/plan_limit_reached',
        title: 'No.',
        status: 403,
        plan,
        limit,
        used: 3,
        allowed: 3,
      });
      expect(limitRefusalOf(error, at, t, locale)?.figure).toContain(name);
    }
  }
});

beforeEach(() => {
  window.sessionStorage.clear();
  scrolled.length = 0;
  Element.prototype.scrollIntoView = function scrollIntoView(this: Element) {
    scrolled.push(this);
  };
});

afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
});

it('shows the support raise, its end and the plan’s own allowance in the refusal', () => {
  signedIn(OWNER_PERMISSIONS);
  render(
    <Page
      at="makeLive"
      members={{
        limit: 'live_events',
        used: 4,
        allowed: 4,
        raised: {
          planAllowed: 2,
          endsAt: '2026-12-19T00:00:00+00:00',
          until: 'Friday 18 Dec at 23:59 GMT',
        },
      }}
    />,
  );

  const dialog = screen.getByRole('dialog', {
    name: 'Soirely support raised your limit to 4 live events at once',
  });
  expect(
    within(dialog).getByText(
      'The raised limit lasts until Friday 18 Dec at 23:59 GMT. After that, your Free plan allows 2.',
    ),
  ).toBeTruthy();
  expect(within(dialog).getByText('4 of 4 live events · raised by Soirely support')).toBeTruthy();
});

describe('a plan limit’s Change plan (sc-100169)', () => {
  it('uses the billed interval and shared Agency confirmation when a Solo owner reaches a limit', async () => {
    signedIn(OWNER_PERMISSIONS, 'solo');
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('en-GB');
    const options = Intl.DateTimeFormat().resolvedOptions();
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({
      ...options,
      timeZone: 'Pacific/Auckland',
    });
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-17T09:00:00Z'));
    const periodEnd = '2027-12-17T12:00:00Z';
    const quote = {
      due: 4355,
      dueBeforeTax: 4000,
      next: 130_800,
      nextBeforeTax: 120_000,
      currency: 'USD',
      nextPaymentAt: periodEnd,
    };
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const path = new URL(String(input)).pathname;
      if (path.endsWith('/billing/plan'))
        return json({
          plan: 'solo',
          status: 'active',
          interval: 'year',
          selfServe: true,
          periodEnd,
        });
      if (path.endsWith('/billing/plans')) return json({ ...COMPARISON, current: 'solo' });
      if (path.endsWith('/billing/agency-preview')) return json(quote);
      if (path.endsWith('/billing/agency')) return json({ status: 'unavailable', preview: quote });
      throw new Error(`Unexpected request: ${path}`);
    });
    render(
      <Page
        at="makeLive"
        members={{
          limit: 'live_events',
          plan: 'solo',
          used: 10,
          allowed: 10,
          lift: { plan: 'agency', allowed: 30 },
        }}
      />,
    );

    const move = await screen.findByRole('button', { name: 'Move to Agency…' });
    fireEvent.click(move);
    const ask = await screen.findByRole('alertdialog', { name: 'Move to Agency?' });
    expect(await within(ask).findByText('$43.55')).toBeTruthy();
    expect(
      within(ask).getByText('Next payment 18 December 2027: $1,200 plus sales tax a year.'),
    ).toBeTruthy();
    expect(fetch).toHaveBeenCalledWith(
      expect.stringMatching(/\/billing\/agency-preview$/u),
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ interval: 'year' }) }),
    );
    fireEvent.click(within(ask).getByRole('button', { name: 'Move to Agency' }));
    expect(await within(ask).findByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(fetch).toHaveBeenCalledWith(
      expect.stringMatching(/\/billing\/agency$/u),
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ ...quote, interval: 'year' }),
      }),
    );
    expect(fetch.mock.calls.some(([url]) => String(url).endsWith('/billing/checkout'))).toBe(false);
    fireEvent.click(within(ask).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(document.activeElement).toBe(move));
    expect(screen.getByText('Agency allows 30 live events at once.')).toBeTruthy();
  });

  describe.each([
    ['makeLive', 'live_events', 10, 30, 'Agency allows 30 live events at once.'],
    ['seatInvite', 'team_seats', 3, 10, 'Agency allows 10 team seats.'],
  ] as const)('a Solo owner’s %s wall', (at, limit, allowed, agencyAllowance, line) => {
    const periodEnd = '2027-01-08T01:00:00Z';

    function showWall(scheduled: boolean, cutoff: boolean) {
      vi.spyOn(navigator, 'language', 'get').mockReturnValue('en-GB');
      vi.spyOn(Date, 'now').mockReturnValue(Date.parse(periodEnd) - (cutoff ? 15 : 60) * 60_000);
      signedIn(OWNER_PERMISSIONS, 'solo');
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
        const path = new URL(String(input)).pathname;
        if (!path.endsWith('/billing/plan')) throw new Error(`Unexpected request: ${path}`);
        return json({
          plan: 'solo',
          status: 'active',
          interval: 'month',
          selfServe: true,
          periodEnd,
          timeZone: 'America/New_York',
          scheduled: scheduled ? { plan: 'free', at: periodEnd } : null,
        });
      });
      render(
        <Page
          at={at}
          members={{
            limit,
            plan: 'solo',
            used: allowed,
            allowed,
            lift: { plan: 'agency', allowed: agencyAllowance },
          }}
        />,
      );
    }

    it('keeps the allowance and explains the renewal cutoff', async () => {
      showWall(false, true);
      expect(
        await screen.findByText(
          'Your renewal is being processed. You can change plans once renewal finishes and your subscription is active.',
        ),
      ).toBeTruthy();
      expect(screen.getByText(line)).toBeTruthy();
      expect(button('Move to Agency…')).toBeNull();
      expect(screen.queryByRole('link', { name: 'Plan and billing' })).toBeNull();
    });

    it.each([false, true])('shows the scheduled cancellation with cutoff=%s', async (cutoff) => {
      showWall(true, cutoff);
      expect(await screen.findByText('Moving to Free on 7 January 2027.')).toBeTruthy();
      expect(screen.getByText(line)).toBeTruthy();
      const billing = screen.getByRole('link', { name: 'Plan and billing' });
      expect(billing.parentElement?.classList.contains('is-stacked')).toBe(true);
      expect(billing.getAttribute('href')).toBe(
        '/app/settings/plan-and-billing?organisation=org_1',
      );
      expect(screen.queryByText(/Your renewal is being processed/u)).toBeNull();
      expect(button('Move to Agency…')).toBeNull();
    });
  });

  it.each([
    [true, 'Buy Solo'],
    [false, 'Talk to us'],
  ])('offers %s-country owners the appropriate action (%s)', async (sold, action) => {
    signedIn(OWNER_PERMISSIONS);
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const path = new URL(String(input)).pathname;
      if (path.endsWith('/billing/plan')) return json({ plan: 'free', status: 'active', sold });
      if (path.endsWith('/billing/enquiry')) return json({ sent: true });
      if (path.endsWith('/billing/checkout')) return json({}, 500);
      throw new Error(`Unexpected request: ${init?.method} ${path}`);
    });
    render(
      <Page
        at="makeLive"
        members={{ limit: 'live_events', used: 2, allowed: 2, lift: { plan: 'solo', allowed: 10 } }}
      />,
    );

    expect(screen.getByText('Solo allows 10 live events at once.')).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: action }));
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        expect.stringMatching(sold ? /\/billing\/checkout$/ : /\/billing\/enquiry$/),
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify(sold ? { plan: 'solo', interval: 'month' } : { plan: 'solo' }),
        }),
      ),
    );
    if (!sold)
      expect(fetch.mock.calls.some(([url]) => String(url).endsWith('/billing/checkout'))).toBe(
        false,
      );
  });

  it.each([
    [
      'guestAdded',
      { lift: { plan: 'enterprise', allowed: 10_000 } },
      'Enterprise allows 10,000 people per event.',
    ],
    [
      'makeLive',
      {
        limit: 'live_events',
        plan: 'agency',
        used: 30,
        allowed: 30,
        lift: { plan: 'enterprise', allowed: null },
      },
      'Enterprise has no limit on live events.',
    ],
  ] as const)('opens Compare plans with Enterprise in view from %s', async (at, members, line) => {
    signedIn(OWNER_PERMISSIONS);
    const sent = answering();
    render(<Page at={at} members={members} />);

    expect(screen.getByText(line)).toBeTruthy();
    expect(button('Ask an owner')).toBeNull();
    const change = screen.getByRole('button', { name: 'Change plan' });
    change.focus();
    fireEvent.click(change);

    const compare = await screen.findByRole('dialog', { name: 'Compare plans' });
    const talk = await within(compare).findByRole('button', { name: 'Talk to us' });
    expect(scrolled.map((card) => card.getAttribute('aria-label'))).toEqual([
      expect.stringContaining('Enterprise'),
    ]);
    expect(sent.filter(({ call }) => !call.startsWith('GET '))).toHaveLength(0);
    fireEvent.click(talk);
    await within(compare).findByRole('status');
    expect(sent.filter(({ call }) => !call.startsWith('GET '))).toEqual([
      {
        call: 'POST /api/orgs/org_1/billing/enquiry',
        body: JSON.stringify({ plan: 'enterprise' }),
      },
    ]);

    fireEvent.keyDown(document, { key: 'Escape' });

    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Compare plans' })).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(change));
    expect(asked(sent)).toHaveLength(0);
  });
});

describe('a plan limit’s Ask an owner (sc-100169)', () => {
  it('shows the same recommendation to a member and sends the refused total to the API', async () => {
    signedIn(NOBODY_ELSE);
    const sent = answering([() => json({ owners: 1 })]);
    render(
      <Page at="guestImport" members={{ adding: 7, lift: { plan: 'solo', allowed: 10_000 } }} />,
    );

    expect(screen.getByText('Solo allows 10,000 people per event.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Ask an owner' }));
    await screen.findByText('The owner has been sent the link to Compare plans.');
    expect(asked(sent)[0]?.body).toBe(
      JSON.stringify({ limit: 'guests_per_event', eventId: 'evt_1', needed: 107 }),
    );
  });

  it.each([
    [1, 'The owner has been sent the link to Compare plans.'],
    [2, 'The owners have been sent the link to Compare plans.'],
  ])('confirms %i owner(s) in a status region and moves focus to it', async (owners, words) => {
    signedIn(NOBODY_ELSE);
    const sent = answering([() => json({ owners })]);
    render(<Page at="guestAdded" />);

    expect(button('Change plan')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Ask an owner' }));

    const said = await screen.findByText(words);
    expect(said.closest('[role="status"]')).not.toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(said));
    expect(button('Ask an owner')).toBeNull();
    expect(asked(sent)).toEqual([
      expect.objectContaining({
        call: 'POST /api/orgs/org_1/plan-asks',
        body: JSON.stringify({ limit: 'guests_per_event', eventId: 'evt_1' }),
      }),
    ]);
  });

  it.each([
    ['the network fails', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['the server refuses', () => json({ type: 'about:blank', title: 'No.', status: 429 }, 429)],
    ['no owner was sent it', () => json({ owners: 0 })],
  ])('keeps the button and says Not sent when %s, then clears it on a press', async (_, first) => {
    signedIn(NOBODY_ELSE);
    answering([first, () => new Promise<Response>(() => undefined)]);
    render(<Page at="guestAdded" />);

    fireEvent.click(screen.getByRole('button', { name: 'Ask an owner' }));

    const line = await screen.findByText('Not sent. Try again in a moment.');
    expect(line.closest('[role="alert"]')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Ask an owner' }));
    expect(screen.queryByText('Not sent. Try again in a moment.')).toBeNull();
  });

  it('sends nothing more on a second press while the first is under way', async () => {
    signedIn(NOBODY_ELSE);
    const sent = answering([() => new Promise<Response>(() => undefined)]);
    render(<Page at="guestAdded" />);
    const ask = screen.getByRole('button', { name: 'Ask an owner' });

    await act(async () => {
      fireEvent.click(ask);
      fireEvent.click(ask);
    });

    expect(asked(sent)).toHaveLength(1);
  });

  it('is all an invitee gets besides Not now, even one signed in with billing.manage elsewhere', async () => {
    signedIn(OWNER_PERMISSIONS);
    const sent = answering([() => json({ owners: 1 })]);
    render(<Page at="seatAccept" members={{ limit: 'team_seats', allowed: 3, used: 3 }} />);

    expect(button('Change plan')).toBeNull();
    expect(button('Not now')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Ask an owner' }));

    await screen.findByText('The owner has been sent the link to Compare plans.');
    expect(asked(sent)[0]).toEqual(
      expect.objectContaining({ body: JSON.stringify({ limit: 'team_seats' }) }),
    );
  });

  it.each([[OWNER_PERMISSIONS], [NOBODY_ELSE]])('offers neither on a contract', (permissions) => {
    signedIn(permissions);
    render(<Page at="guestAdded" members={{ onContract: true }} />);

    expect(button('Change plan')).toBeNull();
    expect(button('Ask an owner')).toBeNull();
  });
});
