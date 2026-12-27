import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { __setSessionState, type Session } from '../../../session.ts';
import { OWNER_PERMISSIONS, membership } from '../../../test-memberships.ts';
import { routes } from '../../index.tsx';

const IRE = membership({ id: 'org_1', name: 'Ìrè Events' });

const EVENT = {
  id: 'ev_1',
  organisationId: 'org_1',
  name: 'Adaeze and Tunde',
  type: 'wedding',
  status: 'live',
  startsAt: '2030-11-14T16:00:00+00:00',
  endsAt: '2030-11-16T02:00:00+00:00',
  timeZone: 'Europe/London',
  dayCount: 3,
  currency: 'GBP',
  cover: null,
  venue: null,
  arrivalNote: null,
  hosts: [],
  madeLiveAt: '2026-10-26T15:00:00+00:00',
  pausedAt: null,
  phase: 'live',
  concludedAt: null,
  createdAt: '2026-10-21T09:00:00+00:00',
  permissions: OWNER_PERMISSIONS,
};

const QUANTITIES = {
  per_head: { count: 96, source: 'accepted', reason: null },
  per_table: { count: 0, source: 'seating_tables', reason: 'no_seating_plan' },
  per_staff_hour: { count: 0, source: 'staff_hours', reason: 'no_staff_hours' },
  per_day: { count: 3, source: 'event_days', reason: null },
  fixed: { count: 1, source: 'fixed', reason: null },
};

const DINNER = {
  id: 'dinner',
  label: 'Dinner',
  category: 'catering',
  basis: 'per_head',
  rate: '68.00',
  amount: null,
  currency: 'GBP',
  note: null,
  notPriced: false,
  quantity: QUANTITIES.per_head,
  createdAt: '2026-11-01T09:00:00+00:00',
  updatedAt: '2026-11-01T09:00:00+00:00',
  cost: { confirmed: '6528.00', potential: '9044.00' },
};

function budget(lines: unknown[]) {
  return {
    currency: 'GBP',
    confirmed: lines.length === 0 ? '0.00' : '6528.00',
    potential: lines.length === 0 ? '0.00' : '9044.00',
    perHead: {
      confirmed: { amount: null, heads: 96 },
      potential: { amount: null, heads: 133 },
    },
    notPriced: 0,
    quantities: QUANTITIES,
    lines,
  };
}

const SUMMER = {
  kind: 'event',
  id: 'ev_summer',
  name: 'Summer wedding',
  type: 'wedding',
  startsOn: '2026-06-12',
  city: 'London',
  costs: 2,
  currency: 'GBP',
};

const LISBON = { ...SUMMER, id: 'ev_lisbon', name: 'the Lisbon wedding', currency: 'EUR' };

const SOURCES = {
  typed: true,
  groups: [
    { kind: 'same_type', sources: [SUMMER, LISBON] },
    {
      kind: 'other_types',
      sources: [{ ...SUMMER, id: 'ev_30th', name: 'Chidi’s 30th', type: 'birthday' }],
    },
  ],
};

function signedIn(): void {
  const session: Session = {
    name: 'Folake Adeyemi',
    email: 'folake@ire.events',
    verified: true,
    complete: true,
    awaiting: null,
    providers: [],
    userId: 'u_folake',
    needsOrganisation: false,
    hasPassword: true,
    organisation: IRE,
    organisations: [IRE],
    organisationCountry: null,
    timezone: null,
    waitingFor: null,
  };

  __setSessionState({ status: 'signedIn', session });
}

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ETag: '"1"', 'Content-Type': 'application/json' },
  });

const problem = (status: number, type: string, violations: unknown[] = []) =>
  new Response(
    JSON.stringify({ type: `https://soirely.com/errors/${type}`, title: type, status, violations }),
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  );

function serve(
  answers: Record<string, (body: unknown) => Response | Promise<Response>>,
  { permissions = OWNER_PERMISSIONS, at = '/app/events/ev_1/budget', lines = [] as unknown[] } = {},
): { line: string; body: unknown }[] {
  const sent: { line: string; body: unknown }[] = [];

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : null;
    sent.push({ line, body });

    const answer = answers[line];
    if (answer != null) return answer(body);
    if (line === 'GET /api/events/ev_1') return json({ event: { ...EVENT, permissions } });
    if (line === 'GET /api/events/ev_1/budget') return json(budget(lines));
    if (line === 'GET /api/events/ev_1/budget/margin') return problem(403, 'plan_required');

    return json({});
  });
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [at] })} />);

  return sent;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Start from an earlier budget (sc-96)', () => {
  it('sits beside Add the first cost while the budget has no costs and there is a source', async () => {
    signedIn();
    serve({ 'GET /api/events/ev_1/budget/sources': () => json(SOURCES) });

    const start = await screen.findByRole('link', { name: 'Start from an earlier budget' });
    expect(start.getAttribute('href')).toBe('/app/events/ev_1/budget/start');
    expect(screen.getByRole('button', { name: 'Add the first cost' })).toBeTruthy();
  });

  it('is offered when its sources answer before the budget does', async () => {
    signedIn();
    let answer: ((response: Response) => void) | null = null;
    const sent = serve({
      'GET /api/events/ev_1/budget/sources': () => json(SOURCES),
      'GET /api/events/ev_1/budget': () =>
        new Promise<Response>((resolve) => {
          answer = resolve;
        }),
    });
    await waitFor(() =>
      expect(sent.some((one) => one.line === 'GET /api/events/ev_1/budget/sources')).toBe(true),
    );
    await waitFor(() => expect(answer).not.toBeNull());
    answer!(json(budget([])));

    expect(await screen.findByRole('link', { name: 'Start from an earlier budget' })).toBeTruthy();
  });

  it('sends its address back to the Budget once the budget has a cost', async () => {
    signedIn();
    serve(
      { 'GET /api/events/ev_1/budget/sources': () => json(SOURCES) },
      { at: '/app/events/ev_1/budget/start', lines: [DINNER] },
    );

    expect(await screen.findByRole('heading', { level: 1, name: 'Budget' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Start from this budget' })).toBeNull();
  });

  it('is not offered with nothing to start from', async () => {
    signedIn();
    const sent = serve({
      'GET /api/events/ev_1/budget/sources': () => json({ typed: true, groups: [] }),
    });

    await screen.findByRole('button', { name: 'Add the first cost' });
    await waitFor(() =>
      expect(sent.some((one) => one.line === 'GET /api/events/ev_1/budget/sources')).toBe(true),
    );
    expect(screen.queryByRole('link', { name: 'Start from an earlier budget' })).toBeNull();
  });

  it('lists the same type first, previews the picked one and starts from it', async () => {
    signedIn();
    const sent = serve(
      {
        'GET /api/events/ev_1/budget/sources': () => json(SOURCES),
        'GET /api/events/ev_1/budget/sources/event/ev_summer': () =>
          json({
            source: SUMMER,
            concluded: true,
            lines: [
              {
                label: 'Dinner',
                category: 'catering',
                basis: 'per_head',
                rate: '51.00',
                planned: '48.00',
                actual: true,
                fallback: null,
                charge: null,
              },
              {
                label: 'Flowers',
                category: 'flowers',
                basis: 'fixed',
                rate: '400.00',
                planned: '400.00',
                actual: false,
                fallback: 'shared_quote',
                charge: null,
              },
            ],
          }),
        'POST /api/events/ev_1/budget/sources/event/ev_summer/start': () => json(budget([DINNER])),
      },
      { at: '/app/events/ev_1/budget/start' },
    );

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Start from an earlier budget' }),
    ).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Weddings' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Other events' })).toBeTruthy();
    const pane = await screen.findByRole('region', { name: 'Summer wedding' });
    expect(
      await within(pane).findByText(
        'From Summer wedding, where this came to £51 a head against £48 planned.',
      ),
    ).toBeTruthy();
    expect(
      within(pane).getByText('At its planned rate: its quote covered several costs.'),
    ).toBeTruthy();
    expect(
      within(pane).getByText(
        'Over, so a cost comes across at what it came to, where one paid quote covers it alone.',
      ),
    ).toBeTruthy();

    fireEvent.click(within(pane).getByRole('button', { name: 'Start from this budget' }));

    await waitFor(() =>
      expect(
        sent.some(
          (one) => one.line === 'POST /api/events/ev_1/budget/sources/event/ev_summer/start',
        ),
      ).toBe(true),
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Budget' })).toBeTruthy();
  });

  it('gives Other as the reason for one list on an event of type Other', async () => {
    signedIn();
    serve(
      {
        'GET /api/events/ev_1': () => json({ event: { ...EVENT, type: 'other' } }),
        'GET /api/events/ev_1/budget/sources': () =>
          json({ typed: false, groups: [{ kind: 'events', sources: [SUMMER] }] }),
      },
      { at: '/app/events/ev_1/budget/start' },
    );

    expect(
      await screen.findByText(
        "This event's type is Other, so every earlier budget is listed, most recent first.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/has no type/)).toBeNull();
  });

  it('brings a source in another currency across unpriced, naming its currency', async () => {
    signedIn();
    serve(
      {
        'GET /api/events/ev_1/budget/sources': () =>
          json({ typed: true, groups: [{ kind: 'same_type', sources: [LISBON] }] }),
        'GET /api/events/ev_1/budget/sources/event/ev_lisbon': () =>
          json({
            source: LISBON,
            concluded: false,
            lines: [
              {
                label: 'Dinner',
                category: 'catering',
                basis: 'per_head',
                rate: '0.00',
                planned: null,
                actual: false,
                fallback: 'other_currency',
                charge: null,
              },
            ],
          }),
      },
      { at: '/app/events/ev_1/budget/start' },
    );

    const pane = await screen.findByRole('region', { name: 'the Lisbon wedding' });
    expect(
      await within(pane).findByText('Priced in EUR on the Lisbon wedding. Enter a price in GBP.'),
    ).toBeTruthy();
    expect(within(pane).getByText('Not priced')).toBeTruthy();
  });
});

describe('Save as template (sc-96)', () => {
  it('refuses a blank name at the field, and a taken one from the server', async () => {
    signedIn();
    const sent = serve(
      {
        'POST /api/events/ev_1/budget/templates': () =>
          problem(422, 'validation_failed', [
            {
              propertyPath: 'name',
              message: 'A template with that name already exists. Choose another name.',
              code: 'validation_failed',
            },
          ]),
      },
      { lines: [DINNER] },
    );

    fireEvent.click(await screen.findByRole('button', { name: /Save as template/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Save as template' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));

    expect(within(dialog).getByText('Enter a name for the template.')).toBeTruthy();
    expect(sent.some((one) => one.line === 'POST /api/events/ev_1/budget/templates')).toBe(false);

    fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: ' wedding ' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));

    expect(
      await within(dialog).findByText(
        'A template with that name already exists. Choose another name.',
      ),
    ).toBeTruthy();
    expect(sent.find((one) => one.line === 'POST /api/events/ev_1/budget/templates')?.body).toEqual(
      {
        name: 'wedding',
      },
    );
  });
});

describe('Calibration (sc-96)', () => {
  it('names its event count on every figure, one section per currency', async () => {
    signedIn();
    serve(
      {
        'GET /api/events/ev_1/budget/calibration': () =>
          json({
            currencies: [
              {
                currency: 'GBP',
                categories: [
                  {
                    category: 'flowers',
                    planned: '2100.00',
                    actual: '2226.00',
                    variance: { amount: '126.00', percent: '6.0' },
                    events: 2,
                  },
                ],
                vendors: [
                  {
                    id: 'v_bloom',
                    name: 'Bloom & Co',
                    paid: [
                      { amount: '2600.00', currency: 'GBP' },
                      { amount: '2200.00', currency: 'EUR' },
                    ],
                    events: 3,
                  },
                ],
              },
            ],
          }),
      },
      { at: '/app/events/ev_1/budget/calibration' },
    );

    expect(await screen.findByRole('heading', { name: 'In GBP' })).toBeTruthy();
    expect(
      screen.getByText('Planned £2,100 · paid £2,226 · From 2 events, so not a pattern yet.'),
    ).toBeTruthy();
    expect(screen.getByText('£126 over, 6.0%')).toBeTruthy();
    expect(screen.getByText('Paid across concluded events · From 3 events.')).toBeTruthy();
    expect(screen.getByText('£2,600 and €2,200')).toBeTruthy();
  });

  it('is not found when opened by its address on a plan without vendors', async () => {
    signedIn();
    serve(
      { 'GET /api/events/ev_1/budget/calibration': () => problem(403, 'plan_required') },
      { at: '/app/events/ev_1/budget/calibration' },
    );

    expect(await screen.findByText('This event is not available')).toBeTruthy();
    expect(screen.queryByRole('heading', { level: 1, name: 'Calibration' })).toBeNull();
  });

  it('says there is nothing to learn from yet, never an empty table', async () => {
    signedIn();
    serve(
      { 'GET /api/events/ev_1/budget/calibration': () => json({ currencies: [] }) },
      { at: '/app/events/ev_1/budget/calibration' },
    );

    expect(
      await screen.findByText(
        'Nothing to learn from yet. Calibration starts once an event is over and one of its paid quotes covers a single cost.',
      ),
    ).toBeTruthy();
  });
});

describe('Other events on Budget reaches Templates (sc-2016)', () => {
  it('links Templates to its page for someone who manages the budget', async () => {
    signedIn();
    serve({}, { lines: [DINNER] });

    await screen.findByRole('button', { name: /Save as template/ });
    expect(screen.getByRole('link', { name: /^Templates/u }).getAttribute('href')).toBe(
      '/app/events/ev_1/budget/templates',
    );
  });

  it('leaves Templates out for someone who may not manage the budget', async () => {
    signedIn();
    serve(
      {},
      {
        lines: [DINNER],
        permissions: OWNER_PERMISSIONS.filter((one) => one !== 'budget.manage'),
      },
    );

    expect(await screen.findByText('Dinner')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /^Templates/u })).toBeNull();
  });
});
