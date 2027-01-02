import type { EmailDomainsPage, OrganisationExportPage, PlanComparison } from '@soirely/api-client';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';

import { routes } from '../routes/index.tsx';
import { __setSessionState, type Session } from '../session.ts';
import { OWNER_PERMISSIONS, membership } from '../test-memberships.ts';
import { atWideWidth } from '../test-widths.ts';

const OWNER = membership();
const ADMIN = membership({
  role: { id: 'role_2', seededAs: 'administrator', name: null },
  permissions: OWNER_PERMISSIONS.filter((one) => one !== 'billing.manage'),
});

function signedIn(organisation = OWNER): void {
  const session: Session = {
    name: 'Julien Moreau',
    email: 'julien@ire.events',
    verified: true,
    complete: true,
    awaiting: null,
    userId: 'u2',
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

function problem(code: string, status: number): Response {
  return new Response(
    JSON.stringify({ type: `https://soirely.com/errors/${code}`, title: code, status }),
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  );
}

const NO_EXPORT: OrganisationExportPage = {
  owner: true,
  export: null,
  nextAllowedAt: null,
  nextAllowed: null,
};

const domains = (plan: EmailDomainsPage['plan']): EmailDomainsPage => ({
  plan,
  ownerChanges: true,
  domains: [],
});

const FREE_PLAN = {
  plan: 'free',
  status: 'active',
  invoiced: false,
  interval: null,
  price: null,
  periodEnd: null,
  onContract: false,
  selfServe: false,
  scheduled: null,
};

const AMOUNTS = { email: 2500, assistantDrafts: 5, storageBytes: 2_000_000_000, credits: 50 };

const COMPARISON: PlanComparison = {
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
      listPricePublished: false,
      price: null,
      basePrice: null,
      limits: { liveEvents: null, peoplePerEvent: 10_000, teamSeats: null, ...AMOUNTS },
      features: ['audit_log'],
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
        adds: ['audit_log'],
      },
    },
  ],
};

const HUB = '/app/settings/data-and-control';
const DOMAINS_AT = `${HUB}/email-domains`;
const AUDIT_AT = `${HUB}/audit-log`;
const DOMAINS = 'GET /api/orgs/org_1/email-domains';
const EXPORT = 'GET /api/orgs/org_1/export';
const LOG = 'GET /api/orgs/org_1/audit-log';
const ASK = 'POST /api/orgs/org_1/enterprise-asks';
const PLAN = 'GET /api/orgs/org_1/billing/plan';
const PLANS = 'GET /api/orgs/org_1/billing/plans';

type Sent = { line: string; body: unknown };

function answering(answers: Record<string, () => Response | Promise<Response>>): Sent[] {
  const sent: Sent[] = [];

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    sent.push({ line, body: typeof init?.body === 'string' ? JSON.parse(init.body) : null });
    const answer =
      answers[line] ??
      (line === 'GET /api/orgs/org_1/assistant'
        ? () => json({ on: true, ownerChanges: true })
        : line === 'GET /api/orgs/org_1/guest-data-retention'
          ? () =>
              json({
                plan: 'enterprise',
                leftEnterpriseAt: null,
                leftEnterprise: null,
                ownerChanges: true,
                periodDays: null,
                nextRun: null,
                firstRun: null,
                held: [],
              })
          : null);
    if (answer == null) return new Response(null, { status: 404 });

    return answer();
  });

  return sent;
}

const LOCKED = {
  [DOMAINS]: () => json(domains('free')),
  [EXPORT]: () => json(NO_EXPORT),
  [LOG]: () => problem('plan_required', 403),
};

function open(at: string) {
  return render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [at] })} />);
}

const asks = (sent: Sent[]) => sent.filter((one) => one.line === ASK);

beforeEach(() => atWideWidth());

afterEach(() => vi.restoreAllMocks());

describe('the step on a locked Enterprise card (sc-72241)', () => {
  it.each([
    [HUB, 'These come with Enterprise'],
    [DOMAINS_AT, 'Available on Enterprise'],
    [AUDIT_AT, 'Available on Enterprise'],
  ])('offers an Owner Contact Soirely about Enterprise on %s', async (at, says) => {
    signedIn(OWNER);
    answering(LOCKED);
    open(at);

    expect(await screen.findByText(says)).toBeDefined();
    expect(
      await screen.findByRole('button', { name: 'Contact Soirely about Enterprise' }),
    ).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Ask an owner' })).toBeNull();
  });

  it.each([
    [HUB, 'These come with Enterprise'],
    [DOMAINS_AT, 'Available on Enterprise'],
    [AUDIT_AT, 'Available on Enterprise'],
  ])(
    'opens Compare plans over %s with Enterprise’s Talk to us, sends nothing itself, and puts the focus back on the step',
    async (at, says) => {
      signedIn(OWNER);
      const sent = answering({
        ...LOCKED,
        [PLAN]: () => json(FREE_PLAN),
        [PLANS]: () => json(COMPARISON),
      });
      open(at);

      const step = await screen.findByRole('button', { name: 'Contact Soirely about Enterprise' });
      fireEvent.click(step);
      const dialog = await screen.findByRole('dialog', { name: 'Compare plans' });

      expect(await within(dialog).findByRole('button', { name: 'Talk to us' })).toBeDefined();
      expect(screen.getByText(says)).toBeDefined();
      expect(sent.filter((one) => one.line.startsWith('POST'))).toEqual([]);

      fireEvent.keyDown(dialog, { key: 'Escape' });
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      await waitFor(() => expect(document.activeElement).toBe(step));
    },
  );

  it.each([
    [HUB, 'data_and_control'],
    [DOMAINS_AT, 'email_domains'],
    [AUDIT_AT, 'audit_log'],
  ])('lets an Admin ask the owners from %s, naming the page', async (at, page) => {
    signedIn(ADMIN);
    const sent = answering({ ...LOCKED, [ASK]: () => json({ sent: true, owners: 1 }) });
    open(at);

    fireEvent.click(await screen.findByRole('button', { name: 'Ask an owner' }));

    const line = await screen.findByText('The owner has been sent the link to Compare plans.');
    expect(within(screen.getByRole('status')).getByText(line.textContent ?? '')).toBeDefined();
    expect(asks(sent)).toEqual([{ line: ASK, body: { page } }]);
    expect(screen.queryByRole('button', { name: 'Ask an owner' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Contact Soirely about Enterprise' })).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(line));
  });

  it('says the owners were asked in the last 24 hours when the server sent nothing, in place of the button', async () => {
    signedIn(ADMIN);
    const sent = answering({ ...LOCKED, [ASK]: () => json({ sent: false, owners: 2 }) });
    open(DOMAINS_AT);

    fireEvent.click(await screen.findByRole('button', { name: 'Ask an owner' }));

    const line = await screen.findByText(
      'The owners were asked about Enterprise in the last 24 hours.',
    );
    expect(within(screen.getByRole('alert')).getByText(line.textContent ?? '')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Ask an owner' })).toBeNull();
    expect(asks(sent)).toHaveLength(1);
  });

  it('shows no 24-hour line when the page loads', async () => {
    signedIn(ADMIN);
    answering(LOCKED);
    open(DOMAINS_AT);

    expect(await screen.findByRole('button', { name: 'Ask an owner' })).toBeDefined();
    expect(screen.queryByText(/in the last 24 hours/u)).toBeNull();
  });

  it('keeps the button after a failed send, with Not sent under it, and sends again', async () => {
    signedIn(ADMIN);
    const answers = [() => problem('server_error', 500), () => json({ sent: true, owners: 2 })];
    const sent = answering({ ...LOCKED, [ASK]: () => (answers.shift() ?? answers[0])!() });
    open(AUDIT_AT);

    fireEvent.click(await screen.findByRole('button', { name: 'Ask an owner' }));
    expect(await screen.findByText('Not sent. Try again in a moment.')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Ask an owner' }));
    expect(
      await screen.findByText('The owners have been sent the link to Compare plans.'),
    ).toBeDefined();
    expect(asks(sent)).toHaveLength(2);
  });

  it('shows no step once the organisation left Enterprise, or on Enterprise', async () => {
    signedIn(OWNER);
    answering({ ...LOCKED, [DOMAINS]: () => json(domains('left')) });
    const left = open(DOMAINS_AT);

    expect(await screen.findByText('Switched off')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Contact Soirely about Enterprise' })).toBeNull();
    left.unmount();
    vi.restoreAllMocks();

    answering({ ...LOCKED, [DOMAINS]: () => json(domains('enterprise')) });
    open(HUB);

    expect(await screen.findByRole('link', { name: /Email domains/u })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Contact Soirely about Enterprise' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Ask an owner' })).toBeNull();
  });
});
