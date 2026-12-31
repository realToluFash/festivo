import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import i18next from 'i18next';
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
  credits: { balance: 0, timeZone: 'UTC', approvalAbove: 10_000, lines: [], awaiting: [] },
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

type Answer = (body: unknown, headers: Headers) => Response | Promise<Response>;

const NO_OVERRIDES = {
  offered: { limits: [], features: [] },
  window: { first: '2026-12-12', last: '2027-01-10', days: 30 },
  active: [],
  ended: [],
};

const UNLESS_GIVEN: Record<string, unknown> = {
  overrides: NO_OVERRIDES,
  cancellations: { purchases: [], cases: [] },
};

/** Answers each card from `cards`, and a change with its function; a card named in `failing` fails until `failing` drops it. */
function answering(cards: Record<string, unknown>, failing = new Set<string>()) {
  const asked: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const path = new URL(String(input)).pathname;
    asked.push(path);
    const prefix = `/api/support/organisations/${ORG}/billing`;
    if (!path.startsWith(prefix)) throw new TypeError('Failed to fetch');
    const card = path.slice(prefix.length).replace(/^\//u, '') || 'organisation';
    if (failing.has(card)) return json({ status: 500 }, 500);
    const body = cards[card] ?? UNLESS_GIVEN[card];
    if (typeof body === 'function')
      return (body as Answer)(
        JSON.parse(typeof init?.body === 'string' ? init.body : '{}'),
        new Headers(init?.headers),
      );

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

/** `fireEvent.click` leaves focus where it was; a browser puts it on the button, which a dialog returns it to. */
function press(button: HTMLElement): void {
  button.focus();
  fireEvent.click(button);
}

function card(name: string): HTMLElement {
  const section = screen.getByRole('heading', { level: 2, name }).closest('section');
  if (section == null) throw new Error(`No ${name} card`);

  return section;
}

beforeEach(() => {
  atWideWidth();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await i18next.changeLanguage('en');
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
      'Cancellations',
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
      within(card('Payments and invoices')).getAllByRole('button', { name: /^Download invoice / }),
    ).toHaveLength(2);
    const usage = card('Usage');
    expect(within(usage).getByText('18.4 GB of 100 GB')).toBeTruthy();
    expect(
      within(usage).getByText('SMS and WhatsApp have no plan limit: each is paid in credits.'),
    ).toBeTruthy();
    expect(within(card('Credits')).getByText('96 credits')).toBeTruthy();
    expect(within(card('Held messages')).getByText('14 messages')).toBeTruthy();
    expect(within(card('Overrides')).getByText('None')).toBeTruthy();
  });

  it('uses the plan names in subscription history', async () => {
    signedIn();
    answering({
      ...ENTERPRISE,
      subscription: {
        ...ENTERPRISE.subscription,
        history: [
          { id: 'change', at: '2026-12-16T10:00:00Z', kind: 'plan', from: 'solo', to: 'agency' },
        ],
      },
    });
    open();

    const subscription = await screen.findByRole('region', { name: 'Subscription' });
    expect(await within(subscription).findByText(/Solo.*Agency/u)).toBeTruthy();
  });

  it.each([
    ['solo', 'Solo', 'en', 'Subscription', 'Active', 'Monthly', /^2026-10-19, in force from /u],
    ['agency', 'Agency', 'en', 'Subscription', 'Active', 'Monthly', /^2026-10-19, in force from /u],
    ['solo', 'Solo', 'fr', 'Abonnement', 'Actif', 'Mensuelle', /^2026-10-19, en vigueur /u],
    ['agency', 'Agency', 'fr', 'Abonnement', 'Actif', 'Mensuelle', /^2026-10-19, en vigueur /u],
  ])(
    'shows a subscription on %s as %s in %s (sc-205960)',
    async (plan, name, locale, title, status, interval, version) => {
      await i18next.changeLanguage(locale);
      signedIn();
      answering({ ...ENTERPRISE, subscription: { ...ENTERPRISE.subscription, plan } });
      open();

      const subscription = await screen.findByRole('region', { name: title });
      expect(await within(subscription).findByText(name)).toBeTruthy();
      expect(within(subscription).getByText(status)).toBeTruthy();
      expect(within(subscription).getByText(interval)).toBeTruthy();
      expect(within(subscription).getByText(version)).toBeTruthy();
      expect(within(subscription).getByText(/14.*2026.*14.*2026/u)).toBeTruthy();
    },
  );

  it.each([
    ['solo', 'Solo'],
    ['agency', 'Agency'],
  ])(
    'moves a subscription on %s to another plans version, keeping its plan and period (sc-205960)',
    async (plan, name) => {
      const on = '2026-10-19';
      const to = '2027-01-04';
      let subscription: Record<string, unknown> = {
        ...ENTERPRISE.subscription,
        plan,
        history: [],
      };
      signedIn();
      answering({
        ...ENTERPRISE,
        subscription: () => json(subscription),
        'plans-versions': {
          versions: [
            { name: to, publishedAt: '2027-01-04T09:15:00Z', inForce: true, on: false },
            { name: on, publishedAt: '2026-10-19T08:00:00Z', inForce: false, on: true },
          ],
        },
        'plans-version': (body: unknown) => {
          const { reason } = body as { reason: string };
          subscription = {
            ...subscription,
            plansVersion: { name: to, effectiveFrom: '2027-01-04T00:00:00+00:00' },
            history: [
              {
                id: 'move',
                at: '2027-01-05T10:00:00Z',
                kind: 'catalogue_version',
                from: on,
                to,
                agent: { name: 'Ana Lima', reason },
              },
            ],
          };

          return new Response(null, { status: 204 });
        },
      });
      open();

      fireEvent.click(await screen.findByRole('button', { name: 'Change plans version…' }));
      const period = within(card('Subscription')).getByText(/14.*2026.*14.*2026/u).textContent;
      const dialog = await screen.findByRole('dialog', { name: 'Change plans version' });
      expect(await within(dialog).findByText('This subscription is on it')).toBeTruthy();
      fireEvent.click(within(dialog).getAllByRole('radio')[0] as HTMLElement);
      fireEvent.change(within(dialog).getByLabelText('Reason'), {
        target: { value: 'Ticket 4311' },
      });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Move' }));

      expect(await screen.findByText(/^2027-01-04, in force from /u)).toBeTruthy();
      const moved = within(card('Subscription'));
      expect(moved.getByText(/^By Ana Lima · Reason: Ticket 4311/u)).toBeTruthy();
      expect(moved.getByText(name)).toBeTruthy();
      expect(moved.getByText(period ?? '')).toBeTruthy();
    },
  );

  it('fails only Subscription on a plan it does not know, and recovers on Try again (sc-205960)', async () => {
    let plan = 'platinum';
    signedIn();
    answering({
      ...ENTERPRISE,
      subscription: () => json({ ...ENTERPRISE.subscription, plan }),
    });
    open();

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Subscription did not load.');
    expect(screen.queryByRole('button', { name: 'Change plans version…' })).toBeNull();
    expect(await within(card('Credits')).findByText('96 credits')).toBeTruthy();

    plan = 'agency';
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await within(card('Subscription')).findByText('Agency')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: 'Change plans version…' })).toBeTruthy();
    expect(within(card('Credits')).getByText('96 credits')).toBeTruthy();
  });

  it('renders each long organisation name in one wrapping link to its Billing page', async () => {
    const others = [
      {
        id: 'org-collective',
        name: 'Hospitality and Events Collectives of Greater Manchester Ltd',
      },
      { id: 'org-omotola', name: 'OmotolaCelebrationsAndHospitalityLagosNG' },
    ];
    signedIn();
    answering({
      ...ENTERPRISE,
      account: {
        ...ENTERPRISE.account,
        organisations: [{ id: ORG, name: 'Ìrè Events' }, ...others],
      },
    });
    open();

    for (const { id, name } of others) {
      const link = await screen.findByRole('link', { name: `${name}, Billing` });
      expect(link.classList).toContain('is-wraps');
      expect(link.getAttribute('href')).toBe(`/support/organisations/${id}/billing`);
    }
  });

  it.each([
    ['Hospitality and Events Collectives of Greater Manchester Ltd', 'en', 'This organisation'],
    ['Hospitality and Events Collectives of Greater Manchester Ltd', 'fr', 'Cette organisation'],
    ['OmotolaCelebrationsAndHospitalityLagosNG', 'en', 'This organisation'],
    ['OmotolaCelebrationsAndHospitalityLagosNG', 'fr', 'Cette organisation'],
  ])('runs the marker on from the name for %s in %s (sc-205961)', async (name, lang, words) => {
    signedIn();
    answering({
      ...ENTERPRISE,
      account: {
        ...ENTERPRISE.account,
        organisations: [
          { id: ORG, name },
          { id: 'org-other', name: 'Ìrè Events' },
        ],
      },
    });
    await i18next.changeLanguage(lang);
    open();

    const row = (await screen.findByText(words)).closest('li');
    expect(row?.children).toHaveLength(1);
    expect(row?.firstElementChild?.textContent).toBe(`${name} · ${words}`);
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

  it('says the organisation was not found under the staff header, and nothing else, for an id naming none', async () => {
    signedIn();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      json({ ...NOT_FOUND, organisation: 'unknown', staff: 'Ana Lima' }, 404),
    );
    open('019a0000-0000-7000-8000-000000000000');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Organisation not found' }),
    ).toBeTruthy();
    expect(screen.getByText('Soirely Support')).toBeTruthy();
    expect(screen.getByText('Staff only · Ana Lima, billing support')).toBeTruthy();
    expect(screen.queryAllByRole('heading', { level: 2 })).toHaveLength(0);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(document.querySelector('.sb-org')).toBeNull();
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

describe('Credits in the support console (sc-147455)', () => {
  const CREDITS = ENTERPRISE.credits as Record<string, unknown>;
  const ADA = (CREDITS.awaiting as { id: string }[])[0]!.id;

  async function credits(cards: Record<string, unknown>) {
    signedIn();
    const asked = answering({ ...ENTERPRISE, ...cards });
    open();
    await screen.findByRole('heading', { level: 1, name: 'Billing' });
    await within(card('Credits')).findByText('96 credits');

    return asked;
  }

  it('grants credits under the amount at once, says so, and reads the card again', async () => {
    const sent: unknown[] = [];
    const asked = await credits({
      'credits/grants': (body: unknown) => {
        sent.push(body);

        return json({ id: 'c1', status: 'applied', credits: 500, balance: 596 });
      },
    });

    fireEvent.click(within(card('Credits')).getByRole('button', { name: 'Grant credits…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Grant credits' });
    expect(
      within(dialog).getByText(
        'A whole number from 1. Above 10,000 waits for a second agent’s approval.',
      ),
    ).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText('Amount, in credits'), {
      target: { value: '500' },
    });
    fireEvent.change(within(dialog).getByLabelText('Reason'), {
      target: { value: 'Goodwill for the 3 Dec delivery delay, ticket 4244' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Grant' }));

    expect(
      await within(card('Credits')).findByText('500 credits added. The balance is 596 credits.'),
    ).toBeTruthy();
    expect(sent).toEqual([
      { credits: '500', reason: 'Goodwill for the 3 Dec delivery delay, ticket 4244' },
    ]);
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() =>
      expect(asked.filter((path) => path.endsWith('/billing/credits'))).toHaveLength(2),
    );
  });

  it('refuses an amount that is not a whole number and a blank reason before sending', async () => {
    const sent: unknown[] = [];
    await credits({
      'credits/grants': (body: unknown) => {
        sent.push(body);

        return json({});
      },
    });

    fireEvent.click(within(card('Credits')).getByRole('button', { name: 'Grant credits…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Grant credits' });
    fireEvent.change(within(dialog).getByLabelText('Amount, in credits'), {
      target: { value: '2.5' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Grant' }));

    expect(within(dialog).getByText('Enter a whole number from 1.')).toBeTruthy();
    expect(within(dialog).getByText('Enter the reason.')).toBeTruthy();
    expect(sent).toEqual([]);
  });

  async function grant(
    amount: string,
    names: { open: string; amount: string; reason: string; verb: string },
  ) {
    const sent: unknown[] = [];
    signedIn();
    answering({
      ...ENTERPRISE,
      'credits/grants': (body: unknown) => {
        sent.push(body);

        return json({ id: 'c1', status: 'applied', credits: 12000, balance: 12096 });
      },
    });
    open();
    const opener = await screen.findByRole('button', { name: names.open });
    fireEvent.click(opener);
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(names.amount), { target: { value: amount } });
    fireEvent.change(within(dialog).getByLabelText(names.reason), {
      target: { value: 'Goodwill, ticket 4244' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: names.verb }));

    return { sent, dialog };
  }

  const EN = {
    open: 'Grant credits…',
    amount: 'Amount, in credits',
    reason: 'Reason',
    verb: 'Grant',
  };
  const ES = {
    open: 'Conceder créditos…',
    amount: 'Cantidad, en créditos',
    reason: 'Motivo',
    verb: 'Conceder',
  };

  it('sends a grant typed with en grouping as a plain number (sc-169217)', async () => {
    const { sent } = await grant('12,000', EN);
    await waitFor(() =>
      expect(sent).toEqual([{ credits: '12000', reason: 'Goodwill, ticket 4244' }]),
    );
  });

  it('refuses a grant typed with es grouping in en (sc-169217)', async () => {
    const { sent, dialog } = await grant('4.000', EN);
    expect(within(dialog).getByText('Enter a whole number from 1.')).toBeTruthy();
    expect(sent).toEqual([]);
  });

  it('sends a grant typed with es grouping in es (sc-169217)', async () => {
    await i18next.changeLanguage('es');
    const { sent } = await grant('4.000', ES);
    await waitFor(() =>
      expect(sent).toEqual([{ credits: '4000', reason: 'Goodwill, ticket 4244' }]),
    );
  });

  it('refuses a grant typed with en grouping in es (sc-169217)', async () => {
    await i18next.changeLanguage('es');
    const { sent, dialog } = await grant('4,000', ES);
    expect(within(dialog).getByText('Escriba un número entero desde 1.')).toBeTruthy();
    expect(sent).toEqual([]);
  });

  it('credits back a WhatsApp line with its facts, and refuses more than is left on it', async () => {
    await credits({});
    const credit = card('Credits');
    expect(within(credit).getAllByText(/^For WhatsApp · 312 messages, /u)).toHaveLength(2);
    const back = within(credit).getByRole('button', {
      name: /^Credit back: WhatsApp · 312 messages, .+…$/u,
    });
    const entries = back.closest('ul');
    expect(entries?.classList.contains('sc-entries')).toBe(true);
    for (const row of Array.from(entries?.children ?? [])) {
      expect(row.classList.contains('sc-ledger')).toBe(true);
    }

    fireEvent.click(back);
    const dialog = await screen.findByRole('dialog', { name: 'Credit back' });
    expect(within(dialog).getByText('524 credits')).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText('Amount, in credits'), {
      target: { value: '600' },
    });
    fireEvent.change(within(dialog).getByLabelText('Reason'), {
      target: { value: 'Failed with 131026' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Credit back' }));

    expect(
      within(dialog).getByText('Enter 524 or less: that is what is left on this line.'),
    ).toBeTruthy();
  });

  it('lists another agent’s request outside the balance, and keeps it waiting when Approve finds too little left', async () => {
    await credits({
      [`credits/corrections/${ADA}/approve`]: () =>
        json(
          {
            type: 'https://soirely.com/errors/conflict',
            title: 'Only 524 credits are left on this line.',
            status: 409,
            left: 524,
          },
          409,
        ),
    });
    const credit = card('Credits');
    expect(
      within(credit).getByText('15,000 credits awaiting approval are not in the balance.'),
    ).toBeTruthy();
    expect(
      within(credit).getByRole('heading', { level: 3, name: 'Awaiting approval' }),
    ).toBeTruthy();
    expect(within(credit).queryByRole('button', { name: /^Withdraw/u })).toBeNull();

    fireEvent.click(
      within(credit).getByRole('button', { name: 'Approve: Credit back · 15,000 credits…' }),
    );
    const ask = await screen.findByRole('alertdialog', { name: 'Approve 15,000 credits?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Approve it' }));

    expect(await within(ask).findByText('Only 524 credits are left on this line.')).toBeTruthy();
    expect(screen.getByRole('alertdialog', { name: 'Approve 15,000 credits?' })).toBeTruthy();
    await waitFor(() => expect(document.activeElement?.textContent).toBe('Keep it waiting'));
    expect(within(credit).queryByRole('status')).toBeNull();
  });

  it('holds Grant on Granting… while it sends, and keeps what was typed when it does not go through', async () => {
    let answer: (response: Response) => void = () => undefined;
    await credits({
      'credits/grants': () =>
        new Promise<Response>((resolve) => {
          answer = resolve;
        }),
    });

    fireEvent.click(within(card('Credits')).getByRole('button', { name: 'Grant credits…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Grant credits' });
    fireEvent.change(within(dialog).getByLabelText('Amount, in credits'), {
      target: { value: '500' },
    });
    fireEvent.change(within(dialog).getByLabelText('Reason'), {
      target: { value: 'Goodwill' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Grant' }));

    const busy = await within(dialog).findByRole('button', { name: 'Granting…' });
    expect(busy.getAttribute('aria-busy')).toBe('true');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByRole('dialog', { name: 'Grant credits' })).toBeTruthy();

    answer(json({ status: 500 }, 500));
    expect(
      await within(dialog).findByText(
        'That did not go through. Nothing changed. Try again in a moment.',
      ),
    ).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: 'Grant' })).toBeTruthy();
    expect((within(dialog).getByLabelText('Amount, in credits') as HTMLInputElement).value).toBe(
      '500',
    );
  });

  it('holds Approve on Approving… while it sends, and keeps the request waiting when it does not go through', async () => {
    let answer: (response: Response) => void = () => undefined;
    await credits({
      [`credits/corrections/${ADA}/approve`]: () =>
        new Promise<Response>((resolve) => {
          answer = resolve;
        }),
    });
    const credit = card('Credits');

    fireEvent.click(
      within(credit).getByRole('button', { name: 'Approve: Credit back · 15,000 credits…' }),
    );
    const ask = await screen.findByRole('alertdialog', { name: 'Approve 15,000 credits?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Approve it' }));

    const busy = await within(ask).findByRole('button', { name: 'Approving…' });
    expect(busy.getAttribute('aria-busy')).toBe('true');

    answer(json({ status: 503 }, 503));
    expect(
      await within(ask).findByText(
        'That did not go through. Nothing changed. Try again in a moment.',
      ),
    ).toBeTruthy();
    expect(within(ask).getByRole('button', { name: 'Approve it' })).toBeTruthy();
    expect(
      within(credit).getByRole('heading', { level: 3, name: 'Awaiting approval' }),
    ).toBeTruthy();
  });

  it('offers only Withdraw on the agent’s own request', async () => {
    await credits({
      credits: {
        ...CREDITS,
        awaiting: [{ ...(CREDITS.awaiting as object[])[0], mine: true }],
      },
    });
    const credit = card('Credits');

    expect(
      within(credit).getByRole('button', { name: 'Withdraw: Credit back · 15,000 credits…' }),
    ).toBeTruthy();
    expect(within(credit).queryByRole('button', { name: /^Approve/u })).toBeNull();
    expect(
      within(credit).getByText(
        'Yours: another agent with the billing permission approves or declines it.',
      ),
    ).toBeTruthy();
  });
  describe('a line with nothing left (sc-169426)', () => {
    const WHATSAPP = (CREDITS.lines as Record<string, unknown>[])[0]!;
    const REFUNDED = (CREDITS.lines as Record<string, unknown>[])[1]!;

    function withLeft(left: number, returned: number): Record<string, unknown> {
      const used = left + returned;

      return { ...WHATSAPP, credits: -used, creditBack: { used, returned, left } };
    }

    function account(lines: Record<string, unknown>[], extra: Record<string, unknown> = {}) {
      return { ...CREDITS, lines, ...extra };
    }

    it('reads Credited back in full, as words and not Credit back…, on a line with 0 left', async () => {
      await credits({ credits: account([withLeft(0, 624), REFUNDED]) });
      const credit = card('Credits');

      expect(within(credit).getByText('Credited back in full')).toBeTruthy();
      expect(within(credit).queryByRole('button', { name: /^Credit back:/u })).toBeNull();
    });

    it.each([
      [1, '1', 10_000, 'A second agent must approve amounts above 10,000.'],
      [1, '1', null, 'A second agent must approve the request.'],
      [12_345, '12,345', 10_000, 'A second agent must approve amounts above 10,000.'],
      [12_345, '12,345', null, 'A second agent must approve the request.'],
    ])(
      'offers Credit back… with %i left (%s shown, approval threshold %s)',
      async (left, formatted, approvalAbove, approvalHelp) => {
        await credits({ credits: account([withLeft(left, 100), REFUNDED], { approvalAbove }) });
        const credit = card('Credits');
        expect(within(credit).queryByText('Credited back in full')).toBeNull();

        fireEvent.click(
          within(credit).getByRole('button', {
            name: /^Credit back: WhatsApp · 312 messages, .+…$/u,
          }),
        );
        const dialog = await screen.findByRole('dialog', { name: 'Credit back' });
        expect(
          within(dialog).getByText(
            `Enter a positive whole number, up to ${formatted}. ${approvalHelp}`,
          ),
        ).toBeTruthy();
      },
    );

    it('shows the server’s refusal on a page left open, and reads the card again after Cancel', async () => {
      const emptied = {
        key: '0193b3f2-8c1e-7a10-9d2e-5f7a8b9c0d3a',
        kind: 'refunded',
        credits: 124,
        at: '2026-12-14T09:31:00+00:00',
        channel: null,
        units: null,
        creditBack: null,
        corrects: { channel: 'whatsapp', date: '2026-12-09', units: 312 },
      };
      let reads = 0;
      const sent: unknown[] = [];
      const asked = await credits({
        credits: () => {
          reads += 1;

          return json(
            reads === 1
              ? account([withLeft(124, 500), REFUNDED], { awaiting: [] })
              : account([emptied, withLeft(0, 624), REFUNDED], { balance: 220, awaiting: [] }),
          );
        },
        'credits/credit-backs': (body: unknown) => {
          sent.push(body);

          return json(
            {
              type: 'https://soirely.com/errors/validation_failed',
              title: 'Validation failed.',
              status: 422,
              violations: [
                {
                  propertyPath: 'credits',
                  message: 'No credits are left on this line.',
                  code: 'validation_failed',
                },
              ],
            },
            422,
          );
        },
      });
      const credit = card('Credits');

      press(
        within(credit).getByRole('button', {
          name: /^Credit back: WhatsApp · 312 messages, .+…$/u,
        }),
      );
      const dialog = await screen.findByRole('dialog', { name: 'Credit back' });
      fireEvent.change(within(dialog).getByLabelText('Amount, in credits'), {
        target: { value: '100' },
      });
      fireEvent.change(within(dialog).getByLabelText('Reason'), {
        target: { value: 'Failed with 131026' },
      });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Credit back' }));

      expect(await within(dialog).findByText('No credits are left on this line.')).toBeTruthy();
      expect(sent).toHaveLength(1);
      expect(within(credit).queryByText('Credited back in full')).toBeNull();

      fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

      expect(await within(credit).findByText('Credited back in full')).toBeTruthy();
      expect(within(credit).getByText('220 credits')).toBeTruthy();
      expect(within(credit).queryByRole('button', { name: /^Credit back:/u })).toBeNull();
      expect(within(credit).queryByRole('status')).toBeNull();
      expect(asked.filter((path) => path.endsWith('/billing/credits'))).toHaveLength(2);
      expect(document.activeElement).toBe(within(credit).getByRole('heading', { name: 'Credits' }));
    });

    it('reads Credited back in full at once when an approval takes the line to 0', async () => {
      let reads = 0;
      await credits({
        credits: () => {
          reads += 1;

          return json(
            reads === 1
              ? account([withLeft(524, 100), REFUNDED], {
                  awaiting: [{ ...(CREDITS.awaiting as object[])[0], credits: 524 }],
                })
              : account([withLeft(0, 624), REFUNDED], { balance: 620, awaiting: [] }),
          );
        },
        [`credits/corrections/${ADA}/approve`]: () =>
          json({ id: ADA, status: 'applied', credits: 524, balance: 620 }),
      });
      const credit = card('Credits');
      expect(
        within(credit).getByRole('button', {
          name: /^Credit back: WhatsApp · 312 messages, .+…$/u,
        }),
      ).toBeTruthy();

      press(within(credit).getByRole('button', { name: 'Approve: Credit back · 524 credits…' }));
      const ask = await screen.findByRole('alertdialog', { name: 'Approve 524 credits?' });
      fireEvent.click(within(ask).getByRole('button', { name: 'Approve it' }));

      expect(
        await within(credit).findByText('Approved. 524 credits added; the balance is 620 credits.'),
      ).toBeTruthy();
      expect(await within(credit).findByText('Credited back in full')).toBeTruthy();
      expect(within(credit).queryByRole('button', { name: /^Credit back:/u })).toBeNull();
      expect(document.activeElement).toBe(within(credit).getByRole('heading', { name: 'Credits' }));
    });
  });
});

describe('Refunds in the support console (sc-147456)', () => {
  const OCTOBER = '019a4c2e-1d3f-7a80-b6c4-8e2f0a9d7b31';
  const ASKED = '019b1a7e-4c21-7d10-9f3e-2b8c6d0e5a18';
  const INVOICES = ENTERPRISE.invoices as Record<string, unknown>;
  const [PAID, PARTLY] = INVOICES.invoices as Record<string, unknown>[];
  const [WAITING] = INVOICES.awaitingRefunds as Record<string, unknown>[];
  const REFUSAL = 'This transaction has a chargeback in progress and cannot be refunded.';

  async function payments(cards: Record<string, unknown>) {
    signedIn();
    const asked = answering({ ...ENTERPRISE, ...cards });
    open();
    await screen.findByRole('heading', { level: 1, name: 'Billing' });
    await within(card('Payments and invoices')).findByText('2026-10-0291');

    return asked;
  }

  const only = (rows: Record<string, unknown>[], awaiting: Record<string, unknown>[] = []) => ({
    invoices: { ...INVOICES, invoices: rows, awaitingRefunds: awaiting },
  });

  async function refundDialog() {
    fireEvent.click(
      within(card('Payments and invoices')).getByRole('button', {
        name: 'Refund invoice 2026-10-0291…',
      }),
    );

    return screen.findByRole('dialog', { name: 'Refund invoice 2026-10-0291' });
  }

  it('shows a renewal cancelled for a contract with Download as its only action (sc-174735)', async () => {
    await payments(
      only([
        PAID!,
        {
          ...PAID,
          id: '019a4c2e-1d3f-7a80-b6c4-8e2f0a9d7b34',
          number: '2026-11-0152',
          status: 'cancelled',
        },
      ]),
    );

    const list = card('Payments and invoices');
    const row = within(list)
      .getAllByRole('listitem')
      .find((item) => within(item).queryByText('2026-11-0152') != null)!;
    expect(within(row).getByText('Cancelled').classList.contains('is-cancelled')).toBe(true);
    expect(within(row).getAllByRole('button')).toEqual([
      within(row).getByRole('button', { name: 'Download invoice 2026-11-0152' }),
    ]);
  });

  it('asks Paddle for part of a payment, says so, and reads the card again', async () => {
    const sent: unknown[] = [];
    const asked = await payments({
      ...only([PAID!]),
      [`invoices/${OCTOBER}/refunds`]: (body: unknown) => {
        sent.push(body);

        return json({
          id: 'r1',
          status: 'requested',
          amount: 6000,
          currency: 'USD',
          number: '2026-10-0291',
        });
      },
    });

    const dialog = await refundDialog();
    expect(
      within(dialog).getByText('Above $100, another agent approves it before Paddle is asked.'),
    ).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('radio', { name: /^Part/u }));
    fireEvent.change(within(dialog).getByLabelText('Amount, in US dollars'), {
      target: { value: '60' },
    });
    fireEvent.change(within(dialog).getByLabelText('Reason'), {
      target: { value: 'Charged twice on 14 Oct, ticket 4262' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Refund' }));

    expect(
      await within(card('Payments and invoices')).findByText(
        'Paddle was asked to refund $60 of invoice 2026-10-0291. It shows as refunded once Paddle confirms it.',
      ),
    ).toBeTruthy();
    expect(sent).toEqual([
      { how: 'part', amount: '60.00', reason: 'Charged twice on 14 Oct, ticket 4262' },
    ]);
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() =>
      expect(asked.filter((path) => path.endsWith('/billing/invoices'))).toHaveLength(2),
    );
  });

  it('says why a refund waits when no ECB rate compares its currency with USD 100', async () => {
    await payments({
      invoices: {
        ...INVOICES,
        invoices: [{ ...PAID!, total: { ...(PAID!.total as object), currency: 'XOF' } }],
        awaitingRefunds: [],
        refundAtOnceUpTo: [],
      },
      [`invoices/${OCTOBER}/refunds`]: () =>
        json({
          id: 'r1',
          status: 'awaiting',
          amount: 24900,
          currency: 'XOF',
          number: '2026-10-0291',
        }),
    });

    const dialog = await refundDialog();
    expect(
      within(dialog).getByText(
        'There is no ECB rate for XOF to compare with USD 100, so another agent approves it before Paddle is asked.',
      ),
    ).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText('Reason'), {
      target: { value: 'Charged twice on 14 Oct, ticket 4262' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Refund' }));

    expect(
      await within(card('Payments and invoices')).findByText(
        /^Refund of .+ saved as awaiting approval: there is no ECB rate for XOF to compare with USD 100, so another agent approves it before Paddle is asked\.$/u,
      ),
    ).toBeTruthy();
  });

  it('refuses more than is left and a blank reason before asking anything', async () => {
    const sent: unknown[] = [];
    await payments({
      ...only([PAID!]),
      [`invoices/${OCTOBER}/refunds`]: (body: unknown) => {
        sent.push(body);

        return json({});
      },
    });

    const dialog = await refundDialog();
    fireEvent.click(within(dialog).getByRole('radio', { name: /^Part/u }));
    fireEvent.change(within(dialog).getByLabelText('Amount, in US dollars'), {
      target: { value: '300' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Refund' }));

    expect(
      within(dialog).getByText('Enter $249 or less: that is what is left unrefunded.'),
    ).toBeTruthy();
    expect(within(dialog).getByText('Enter the reason.')).toBeTruthy();
    expect(sent).toEqual([]);
  });

  it('shows Paddle’s refusal in the dialog and keeps it open, with nothing changed', async () => {
    await payments({
      ...only([PAID!]),
      [`invoices/${OCTOBER}/refunds`]: () =>
        json(
          {
            type: 'https://soirely.com/errors/conflict',
            title: 'Paddle refused this refund.',
            status: 409,
            paddle: REFUSAL,
          },
          409,
        ),
    });

    const dialog = await refundDialog();
    fireEvent.change(within(dialog).getByLabelText('Reason'), {
      target: { value: 'Pack bought by mistake' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Refund' }));

    expect(
      await within(dialog).findByText(`Paddle refused this refund: “${REFUSAL}” Nothing changed.`),
    ).toBeTruthy();
    expect(screen.getByRole('dialog', { name: 'Refund invoice 2026-10-0291' })).toBeTruthy();
    expect(within(card('Payments and invoices')).queryByRole('status')).toBeNull();
  });

  it('shows a refund in flight with what was refunded before, and offers no Refund on it', async () => {
    await payments(
      only([
        PAID!,
        PARTLY!,
        {
          ...PARTLY,
          id: '019a4c2e-1d3f-7a80-b6c4-8e2f0a9d7b33',
          number: '2026-12-0344',
          refunded: 0,
          refund: { id: 'r3', status: 'rejected', amount: 6000 },
        },
      ]),
    );
    const list = card('Payments and invoices');

    expect(within(list).getByText('Refund requested · $35')).toBeTruthy();
    expect(within(list).getByText('$25 refunded before')).toBeTruthy();
    expect(within(list).queryByRole('button', { name: 'Refund invoice 2026-11-0318…' })).toBeNull();
    expect(within(list).getByText('Refund declined · $60')).toBeTruthy();
    expect(within(list).getByRole('button', { name: 'Refund invoice 2026-12-0344…' })).toBeTruthy();
  });

  it('keeps another agent’s request waiting when Paddle refuses its approval, with Paddle’s words', async () => {
    const refusal = 'The refund amount exceeds the amount available to refund on this transaction.';
    await payments({
      ...only(
        [{ ...PAID, refund: { id: ASKED, status: 'awaiting', amount: 24900 } }],
        [{ ...WAITING, mine: false, askedBy: 'Ada Okafor' }],
      ),
      [`refunds/${ASKED}/approve`]: () =>
        json(
          {
            type: 'https://soirely.com/errors/conflict',
            title: 'Paddle refused this refund.',
            status: 409,
            paddle: refusal,
          },
          409,
        ),
    });
    const list = card('Payments and invoices');
    expect(within(list).getByText('Awaiting approval · $249')).toBeTruthy();
    expect(within(list).queryByRole('button', { name: 'Refund invoice 2026-10-0291…' })).toBeNull();

    fireEvent.click(
      within(list).getByRole('button', {
        name: 'Approve: Refund · $249 · invoice 2026-10-0291…',
      }),
    );
    const ask = await screen.findByRole('alertdialog', { name: 'Approve a refund of $249?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Approve it' }));

    expect(
      await within(ask).findByText(
        `Paddle refused this refund: “${refusal}” Nothing changed, and it is still awaiting approval.`,
      ),
    ).toBeTruthy();
    expect(screen.getByRole('alertdialog', { name: 'Approve a refund of $249?' })).toBeTruthy();
  });

  it('keeps the dialog open when Soirely does not answer, and asks again under the same key', async () => {
    const keys: (string | null)[] = [];
    let calls = 0;
    await payments({
      ...only([PAID!]),
      [`invoices/${OCTOBER}/refunds`]: (_body: unknown, headers: Headers) => {
        keys.push(headers.get('Idempotency-Key'));
        calls += 1;
        if (calls === 1) throw new TypeError('Failed to fetch');

        return json({
          id: 'r1',
          status: 'requested',
          amount: 6000,
          currency: 'USD',
          number: '2026-10-0291',
          unheard: false,
        });
      },
    });

    const dialog = await refundDialog();
    fireEvent.click(within(dialog).getByRole('radio', { name: /^Part/u }));
    fireEvent.change(within(dialog).getByLabelText('Amount, in US dollars'), {
      target: { value: '60' },
    });
    fireEvent.change(within(dialog).getByLabelText('Reason'), {
      target: { value: 'Charged twice on 14 Oct, ticket 4262' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Refund' }));

    expect(
      await within(dialog).findByText(
        'Soirely did not answer, so it cannot tell whether the refund was asked. Reload the page to see where it stands.',
      ),
    ).toBeTruthy();
    expect(within(dialog).queryByText(/Nothing changed|Try again/u)).toBeNull();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Refund' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
  });

  it.each(['unmade', 'rejected', 'refunded'] as const)(
    'closes with no notice when a refund asked again is answered as %s, so the row says what happened',
    async (status) => {
      let calls = 0;
      await payments({
        ...only([PAID!]),
        [`invoices/${OCTOBER}/refunds`]: () => {
          calls += 1;
          if (calls === 1) throw new TypeError('Failed to fetch');

          return json({
            id: 'r1',
            status,
            amount: 24900,
            currency: 'USD',
            number: '2026-10-0291',
            unheard: false,
          });
        },
      });

      const dialog = await refundDialog();
      fireEvent.change(within(dialog).getByLabelText('Reason'), { target: { value: 'Goodwill' } });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Refund' }));
      await within(dialog).findByText(/^Soirely did not answer/u);
      fireEvent.click(within(dialog).getByRole('button', { name: 'Refund' }));

      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      const list = card('Payments and invoices');
      expect(within(list).queryByText(/Paddle was asked/u)).toBeNull();
      expect(list.querySelector('.sw-notice')).toBeNull();
    },
  );

  it.each(['unmade', 'rejected', 'refunded'] as const)(
    'closes with no notice when an approval sent again is answered as %s',
    async (status) => {
      let calls = 0;
      await payments({
        ...only(
          [{ ...PAID, refund: { id: ASKED, status: 'awaiting', amount: 24900 } }],
          [{ ...WAITING, mine: false, askedBy: 'Ada Okafor' }],
        ),
        [`refunds/${ASKED}/approve`]: () => {
          calls += 1;
          if (calls === 1) return json({ status: 500 }, 500);

          return json({
            id: ASKED,
            status,
            amount: 24900,
            currency: 'USD',
            number: '2026-10-0291',
            unheard: false,
          });
        },
      });
      const list = card('Payments and invoices');
      fireEvent.click(
        within(list).getByRole('button', {
          name: 'Approve: Refund · $249 · invoice 2026-10-0291…',
        }),
      );
      const ask = await screen.findByRole('alertdialog', { name: 'Approve a refund of $249?' });
      fireEvent.click(within(ask).getByRole('button', { name: 'Approve it' }));
      await within(ask).findByText(/^Soirely did not answer/u);
      fireEvent.click(within(ask).getByRole('button', { name: 'Approve it' }));

      await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
      expect(
        within(card('Payments and invoices')).queryByText(/Approved\. Paddle was asked/u),
      ).toBeNull();
      expect(card('Payments and invoices').querySelector('.sw-notice')).toBeNull();
    },
  );

  it('sends a new key once a field changes, and clears the line', async () => {
    const keys: (string | null)[] = [];
    await payments({
      ...only([PAID!]),
      [`invoices/${OCTOBER}/refunds`]: (_body: unknown, headers: Headers) => {
        keys.push(headers.get('Idempotency-Key'));

        return json({ status: 502 }, 502);
      },
    });

    const dialog = await refundDialog();
    fireEvent.change(within(dialog).getByLabelText('Reason'), { target: { value: 'Goodwill' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Refund' }));
    await within(dialog).findByText(/^Soirely did not answer/u);
    fireEvent.change(within(dialog).getByLabelText('Reason'), {
      target: { value: 'Goodwill, ticket 4270' },
    });
    expect(within(dialog).queryByText(/^Soirely did not answer/u)).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Refund' }));
    await within(dialog).findByText(/^Soirely did not answer/u);

    expect(keys).toHaveLength(2);
    expect(keys[1]).not.toBe(keys[0]);
  });

  it('says Paddle did not answer, in the card’s attention notice, when the refund was kept unheard', async () => {
    await payments({
      ...only([PAID!]),
      [`invoices/${OCTOBER}/refunds`]: () =>
        json({
          id: 'r1',
          status: 'requested',
          amount: 6000,
          currency: 'USD',
          number: '2026-10-0291',
          unheard: true,
        }),
    });

    const dialog = await refundDialog();
    fireEvent.click(within(dialog).getByRole('radio', { name: /^Part/u }));
    fireEvent.change(within(dialog).getByLabelText('Amount, in US dollars'), {
      target: { value: '60' },
    });
    fireEvent.change(within(dialog).getByLabelText('Reason'), {
      target: { value: 'Charged twice' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Refund' }));

    const notice = await within(card('Payments and invoices')).findByText(
      'Paddle did not answer, so Soirely cannot yet tell whether it refunded $60 of invoice 2026-10-0291. The payment shows Refund requested until Soirely has checked with Paddle. Then it shows as refunded if Paddle made the refund, or as Refund not made if it did not. Do not refund this payment in Paddle’s dashboard meanwhile.',
    );
    expect(notice.closest('.sw-notice')?.classList.contains('is-attention')).toBe(true);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows Refund not made with its amount, and offers Refund again', async () => {
    await payments(only([{ ...PAID, refund: { id: 'r1', status: 'unmade', amount: 6000 } }]));
    const list = card('Payments and invoices');

    expect(within(list).getByText('Refund not made · $60')).toBeTruthy();
    expect(within(list).getByRole('button', { name: 'Refund invoice 2026-10-0291…' })).toBeTruthy();
  });

  it('keeps the approval open when Soirely does not answer, and closes it on Approve again', async () => {
    let calls = 0;
    await payments({
      ...only(
        [{ ...PAID, refund: { id: ASKED, status: 'awaiting', amount: 24900 } }],
        [{ ...WAITING, mine: false, askedBy: 'Ada Okafor' }],
      ),
      [`refunds/${ASKED}/approve`]: () => {
        calls += 1;
        if (calls === 1) return json({ status: 500 }, 500);

        return json({
          id: ASKED,
          status: 'requested',
          amount: 24900,
          currency: 'USD',
          number: '2026-10-0291',
          unheard: true,
        });
      },
    });
    const list = card('Payments and invoices');
    fireEvent.click(
      within(list).getByRole('button', {
        name: 'Approve: Refund · $249 · invoice 2026-10-0291…',
      }),
    );
    const ask = await screen.findByRole('alertdialog', { name: 'Approve a refund of $249?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Approve it' }));

    expect(
      await within(ask).findByText(
        'Soirely did not answer, so it cannot tell whether the refund was approved and asked of Paddle. Reload the page to see where it stands.',
      ),
    ).toBeTruthy();

    fireEvent.click(within(ask).getByRole('button', { name: 'Approve it' }));
    expect(
      await within(list).findByText(
        /^Paddle did not answer, so Soirely cannot yet tell whether it refunded \$249 of invoice 2026-10-0291\./u,
      ),
    ).toBeTruthy();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('says a request approved meanwhile was not declined', async () => {
    await payments({
      ...only(
        [{ ...PAID, refund: { id: ASKED, status: 'awaiting', amount: 24900 } }],
        [{ ...WAITING, mine: false, askedBy: 'Ada Okafor' }],
      ),
      [`refunds/${ASKED}/decline`]: () =>
        json(
          {
            type: 'https://soirely.com/errors/conflict',
            title: 'Somebody has already decided this request.',
            status: 409,
            refund: 'requested',
          },
          409,
        ),
    });
    fireEvent.click(
      within(card('Payments and invoices')).getByRole('button', {
        name: 'Decline: Refund · $249 · invoice 2026-10-0291…',
      }),
    );
    const ask = await screen.findByRole('alertdialog');
    fireEvent.change(within(ask).getByLabelText('Reason'), { target: { value: 'Too late' } });
    fireEvent.click(within(ask).getAllByRole('button').at(-1)!);

    expect(
      await within(ask).findByText(
        'This refund was already approved, so it was not declined. Reload the page to see where it stands.',
      ),
    ).toBeTruthy();
  });

  it('offers only Withdraw on the agent’s own request', async () => {
    await payments(only([PAID!], [WAITING!]));
    const list = card('Payments and invoices');

    expect(
      within(list).getByRole('button', {
        name: 'Withdraw: Refund · $249 · invoice 2026-10-0291…',
      }),
    ).toBeTruthy();
    expect(within(list).queryByRole('button', { name: /^Approve/u })).toBeNull();
    expect(
      within(list).getByText(
        'Yours: another agent with the billing permission approves or declines it.',
      ),
    ).toBeTruthy();
  });
});
