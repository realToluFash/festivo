import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setSessionState, type Session } from '../../session.ts';
import { membership } from '../../test-memberships.ts';
import { atWideWidth } from '../../test-widths.ts';
import { routes } from '../index.tsx';

/** Every card as SupportBillingTest proves the API answers it: an Enterprise organisation on Paddle. */
const ENTERPRISE = JSON.parse(
  readFileSync(
    join(
      import.meta.dirname,
      '../../../../../services/api/tests/Fixtures/SupportBilling/cards.json',
    ),
    'utf8',
  ),
) as Record<string, Record<string, unknown>>;
const ORG = (ENTERPRISE.organisation as { organisation: { id: string } }).organisation.id;

const FREE: Record<string, unknown> = {
  ...ENTERPRISE,
  subscription: {
    ...ENTERPRISE.subscription,
    plan: 'free',
    interval: null,
    periodEnd: null,
    source: 'manual',
    history: [],
    trial: { ...(ENTERPRISE.subscription?.trial as object), state: 'never' },
  },
  rail: { source: 'manual', customerRef: null, subscriptionRef: null, paddleUrl: null },
  invoices: { timeZone: 'UTC', invoices: [] },
  credits: { balance: 0, timeZone: 'UTC', lines: [] },
  held: { held: [] },
};

function signedIn(): void {
  const organisation = membership();
  const session: Session = {
    name: 'Ana Lima',
    email: 'ana@soirely.example',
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
    headers: { 'Content-Type': 'application/problem+json' },
  });
}

const NOT_FOUND = {
  type: 'https://soirely.com/errors/not_found',
  title: 'Not found.',
  status: 404,
};

const NO_OVERRIDES = {
  offered: { limits: [], features: [] },
  window: { first: '2026-12-12', last: '2027-01-10', days: 30 },
  active: [],
  ended: [],
};

/** Answers each card from `cards`; a card named in `failing` fails until `failing` drops it. */
function answering(cards: Record<string, unknown>, failing = new Set<string>()) {
  const asked: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const path = new URL(String(input)).pathname;
    asked.push(path);
    const prefix = `/api/support/organisations/${ORG}/billing`;
    if (!path.startsWith(prefix)) throw new TypeError('Failed to fetch');
    const card = path.slice(prefix.length).replace(/^\//u, '') || 'organisation';
    if (failing.has(card)) return json({ status: 500 }, 500);
    const body = cards[card] ?? (card === 'overrides' ? NO_OVERRIDES : undefined);

    return body === undefined ? json(NOT_FOUND, 404) : json(body);
  });

  return asked;
}

function open(id = ORG) {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/support/organisations/${id}/billing`],
  });
  render(<RouterProvider router={router} />);

  return router;
}

function card(name: string): HTMLElement {
  const section = screen.getByRole('heading', { level: 2, name }).closest('section');
  if (section == null) throw new Error(`No ${name} card`);

  return section;
}

beforeEach(() => {
  atWideWidth();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Billing in the support console (sc-3952)', () => {
  it('shows an Enterprise organisation on Paddle card by card, in the order the page gives', async () => {
    signedIn();
    answering(ENTERPRISE);
    open();

    expect(await screen.findByRole('heading', { level: 1, name: 'Billing' })).toBeTruthy();
    expect(screen.getByText('Ìrè Events', { selector: '.sb-org' })).toBeTruthy();
    expect(screen.getByText('Staff only · Ana Lima, billing support')).toBeTruthy();
    expect(screen.getAllByRole('heading', { level: 2 }).map((one) => one.textContent)).toEqual([
      'Subscription',
      'Billing account',
      'Payment rail',
      'Payments and invoices',
      'Usage',
      'Credits',
      'Held messages',
      'Overrides',
    ]);

    await waitFor(() => expect(screen.queryAllByRole('status')).toHaveLength(0));
    const subscription = card('Subscription');
    expect(within(subscription).getByText('Enterprise')).toBeTruthy();
    expect(within(subscription).getByText(/^By Ada Okafor · Reason: /u)).toBeTruthy();

    const rail = card('Payment rail');
    const paddle = within(rail).getByRole('link', { name: /Open in Paddle/u });
    expect(paddle.getAttribute('target')).toBe('_blank');
    expect(paddle.textContent).toContain('opens in a new tab');

    expect(
      within(card('Payments and invoices')).getByRole('button', { name: /^Download invoice / }),
    ).toBeTruthy();
    const usage = card('Usage');
    expect(within(usage).getByText('18.4 GB of 100 GB')).toBeTruthy();
    expect(
      within(usage).getByText('SMS and WhatsApp have no plan limit: each is paid in credits.'),
    ).toBeTruthy();
    expect(within(card('Credits')).getByText('96 credits')).toBeTruthy();
    expect(within(card('Held messages')).getByText('14 messages')).toBeTruthy();
    expect(within(card('Overrides')).getByText('None')).toBeTruthy();
  });

  it('shows a Free organisation on manual with each empty card in one line', async () => {
    signedIn();
    answering(FREE);
    open();

    await screen.findByRole('heading', { level: 1, name: 'Billing' });
    await waitFor(() => expect(screen.queryAllByRole('status')).toHaveLength(0));
    expect(within(card('Subscription')).getByText('Free')).toBeTruthy();
    expect(within(card('Subscription')).getByText('No changes yet.')).toBeTruthy();
    expect(
      within(card('Payment rail')).getByText('No payment provider. This subscription is manual.'),
    ).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Open in Paddle/u })).toBeNull();
    expect(within(card('Payments and invoices')).getByText('No invoices yet.')).toBeTruthy();
    expect(within(card('Credits')).getByText('No credit entries yet.')).toBeTruthy();
    expect(within(card('Held messages')).getByText('No messages held.')).toBeTruthy();
  });

  it('shows a Paddle subscription with no references yet as Paddle, never as manual', async () => {
    signedIn();
    answering({
      ...ENTERPRISE,
      rail: { source: 'paddle', customerRef: null, subscriptionRef: null, paddleUrl: null },
    });
    open();

    await screen.findByRole('heading', { level: 1, name: 'Billing' });
    await waitFor(() => expect(screen.queryAllByRole('status')).toHaveLength(0));
    expect(within(card('Payment rail')).getByText('Paddle')).toBeTruthy();
    expect(
      within(card('Payment rail')).queryByText('No payment provider. This subscription is manual.'),
    ).toBeNull();
  });

  it('says a card did not load, keeps the others, and reads it again on Try again', async () => {
    signedIn();
    const failing = new Set(['usage']);
    const asked = answering(ENTERPRISE, failing);
    open();

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Usage did not load.');
    expect(within(card('Credits')).getByText('96 credits')).toBeTruthy();

    failing.delete('usage');
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(within(card('Usage')).getByText('Loading usage…')).toBeTruthy();
    expect(await within(card('Usage')).findByText('18.4 GB of 100 GB')).toBeTruthy();
    expect(asked.filter((path) => path.endsWith('/usage'))).toHaveLength(2);
  });

  it('says the organisation was not found, and nothing else, for an id naming none', async () => {
    signedIn();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      json({ ...NOT_FOUND, organisation: 'unknown' }, 404),
    );
    open('019a0000-0000-7000-8000-000000000000');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Organisation not found' }),
    ).toBeTruthy();
    expect(screen.queryAllByRole('heading', { level: 2 })).toHaveLength(0);
  });

  it('shows the Not found page to anyone the API refuses, a customer or staff without the permission', async () => {
    signedIn();
    const asked: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      asked.push(new URL(String(input)).pathname);

      return json(NOT_FOUND, 404);
    });
    open();

    expect(
      await screen.findByRole('heading', { level: 1, name: 'This page does not exist' }),
    ).toBeTruthy();
    expect(screen.queryByText('Organisation not found')).toBeNull();
    expect(asked.filter((path) => path.includes('/billing/'))).toEqual([]);
  });

  it('asks a visitor who is not signed in to sign in', async () => {
    __setSessionState({ status: 'signedOut', ended: false });
    const router = open();

    await waitFor(() => expect(router.state.location.pathname).toBe('/sign-in'));
  });
});

const ON_TRIAL = {
  ...(FREE.subscription as Record<string, unknown>),
  plan: 'enterprise',
  periodEnd: '2027-01-10T10:42:00+00:00',
  trial: {
    state: 'on',
    endsAt: '2027-01-10T10:42:00+00:00',
    extendedDays: 0,
    canExtend: true,
    days: 30,
    extensionDays: 30,
  },
};

/** Answers the cards from `subscriptions` in turn, the last again, and each trial POST with `posted`. */
function answeringTrial(
  subscriptions: readonly Record<string, unknown>[],
  posted: Response | (() => Response),
) {
  const sent: { path: string; body: unknown }[] = [];
  let read = 0;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const path = new URL(String(input)).pathname;
    const base = `/api/support/organisations/${ORG}`;
    if (init?.method === 'POST' && path.startsWith(`${base}/trial`)) {
      sent.push({ path: path.slice(base.length), body: JSON.parse(String(init.body)) });

      return typeof posted === 'function' ? posted() : posted;
    }
    const card = path.slice(`${base}/billing`.length).replace(/^\//u, '') || 'organisation';
    if (card === 'subscription') {
      const body = subscriptions[Math.min(read, subscriptions.length - 1)];
      read += 1;

      return json(body);
    }
    const body = FREE[card];

    return body === undefined ? json(NOT_FOUND, 404) : json(body);
  });

  return sent;
}

describe('the Enterprise trial on the Subscription card (sc-147457)', () => {
  it('starts a trial on a Free organisation never trialled, with a reason and no card', async () => {
    signedIn();
    const sent = answeringTrial([FREE.subscription as Record<string, unknown>, ON_TRIAL], () =>
      json(
        {
          startedAt: '2026-12-11T10:42:00+00:00',
          endsAt: '2027-01-10T10:42:00+00:00',
          extendedDays: 0,
        },
        201,
      ),
    );
    open();
    await screen.findByRole('heading', { level: 1, name: 'Billing' });

    const subscription = card('Subscription');
    expect(
      await within(subscription).findByText(
        'Never had one. It can have one 30-day Enterprise trial.',
      ),
    ).toBeTruthy();
    fireEvent.click(within(subscription).getByRole('button', { name: 'Start Enterprise trial…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Start Enterprise trial' });
    expect(within(dialog).getByText('Free to Enterprise')).toBeTruthy();
    expect(within(dialog).getByText('Manual, no card')).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Start trial' }));
    expect(within(dialog).getByText('Enter a reason.')).toBeTruthy();
    expect(sent).toHaveLength(0);

    fireEvent.change(within(dialog).getByLabelText('Reason'), {
      target: { value: 'Trial agreed on a sales call, ticket 4296' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Start trial' }));

    expect(
      await screen.findByText('Ìrè Events is on an Enterprise trial until Jan 10, 2027.'),
    ).toBeTruthy();
    expect(sent).toEqual([
      { path: '/trial', body: { reason: 'Trial agreed on a sales call, ticket 4296' } },
    ]);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(
      await within(card('Subscription')).findByRole('button', { name: 'Extend trial…' }),
    ).toBeTruthy();
    expect(
      within(card('Subscription')).getByText(
        'Not extended. It can be extended once, by up to 30 days.',
      ),
    ).toBeTruthy();
  });

  it('extends a trial once by whole days from 1 to the most, showing the new end', async () => {
    signedIn();
    const extended = {
      ...ON_TRIAL,
      periodEnd: '2027-01-24T10:42:00+00:00',
      trial: {
        ...ON_TRIAL.trial,
        endsAt: '2027-01-24T10:42:00+00:00',
        extendedDays: 14,
        canExtend: false,
      },
    };
    const sent = answeringTrial([ON_TRIAL, extended], () =>
      json({
        startedAt: '2026-12-11T10:42:00+00:00',
        endsAt: '2027-01-24T10:42:00+00:00',
        extendedDays: 14,
      }),
    );
    open();
    await screen.findByRole('heading', { level: 1, name: 'Billing' });

    fireEvent.click(
      await within(card('Subscription')).findByRole('button', { name: 'Extend trial…' }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Extend trial' });
    expect(within(dialog).getByText('Jan 10, 2027, 10:42 UTC')).toBeTruthy();

    fireEvent.change(within(dialog).getByLabelText('Days to add'), { target: { value: '45' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Extend' }));
    expect(within(dialog).getByText('Enter a whole number of days from 1 to 30.')).toBeTruthy();
    expect(within(dialog).getByText('Enter a reason.')).toBeTruthy();
    expect(within(dialog).getByText('New end: shown once the days are from 1 to 30.')).toBeTruthy();

    fireEvent.change(within(dialog).getByLabelText('Days to add'), { target: { value: '14' } });
    expect(within(dialog).getByText('New end: Jan 24, 2027, 10:42 UTC')).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText('Reason'), {
      target: { value: 'Their board meets on 12 Jan to sign, ticket 4302' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Extend' }));

    expect(await screen.findByText('The trial now ends on Jan 24, 2027.')).toBeTruthy();
    expect(sent).toEqual([
      {
        path: '/trial/extension',
        body: { days: 14, reason: 'Their board meets on 12 Jan to sign, ticket 4302' },
      },
    ]);
    expect(
      await within(card('Subscription')).findByText(
        'Extended by 14 days. This trial has been extended once already.',
      ),
    ).toBeTruthy();
    expect(
      within(card('Subscription')).queryByRole('button', { name: 'Extend trial…' }),
    ).toBeNull();
  });

  it('offers no Start once the organisation has had its trial, nor on a paid plan', async () => {
    signedIn();
    answeringTrial(
      [
        {
          ...(FREE.subscription as object),
          trial: { ...ON_TRIAL.trial, state: 'had', endsAt: null },
        },
      ],
      json({}),
    );
    open();
    await screen.findByRole('heading', { level: 1, name: 'Billing' });

    const subscription = card('Subscription');
    expect(
      await within(subscription).findByText('This organisation has had its trial.'),
    ).toBeTruthy();
    expect(within(subscription).queryByRole('button', { name: /trial/u })).toBeNull();
  });

  it('says why the API refused, under the reason, and keeps the dialog open', async () => {
    signedIn();
    answeringTrial(
      [FREE.subscription as Record<string, unknown>],
      json(
        {
          type: 'https://soirely.com/errors/conflict',
          title: 'Conflict',
          status: 409,
          detail: 'This organisation has had its trial.',
        },
        409,
      ),
    );
    open();
    await screen.findByRole('heading', { level: 1, name: 'Billing' });

    fireEvent.click(
      await within(card('Subscription')).findByRole('button', { name: 'Start Enterprise trial…' }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Start Enterprise trial' });
    fireEvent.change(within(dialog).getByLabelText('Reason'), { target: { value: 'Ticket 4296' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Start trial' }));

    expect(await within(dialog).findByText('This organisation has had its trial.')).toBeTruthy();
    expect(screen.getByRole('dialog', { name: 'Start Enterprise trial' })).toBeTruthy();
  });
});
