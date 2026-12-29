import { fireEvent, render, screen, within } from '@testing-library/react';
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

const quantity = (count: number, source = 'fixed') => ({ count, source, reason: null });

function line(id: string, label: string, category: string, planned: string, notPriced = false) {
  return {
    id,
    label,
    category,
    basis: 'fixed',
    rate: null,
    amount: notPriced ? '0.00' : planned,
    currency: 'GBP',
    note: null,
    notPriced,
    quantity: quantity(1),
    createdAt: '2030-01-01T00:00:00+00:00',
    updatedAt: '2030-01-01T00:00:00+00:00',
    planned,
  };
}

const figures = (
  planned: string,
  committed: string,
  paid: string,
  outstanding: string,
  notPriced = 0,
) => ({
  planned,
  committed,
  paid,
  outstanding,
  notPriced,
  payments: { paid: 1, outstanding: 1 },
});

const VENUE = line('venue', 'Venue hire', 'venue', '2000.00');
const ARCH = line('arch', 'Aisle arch', 'flowers', '0.00', true);
const FOOD = line('food', 'Food', 'catering', '500.00');
const LINEN = line('linen', 'Linen', 'hire', '0.00', true);

const LANDMARK = {
  id: 'q_landmark',
  vendor: { id: 'v_landmark', name: 'The Landmark' },
  categories: ['venue'],
  ...figures('2000.00', '1900.00', '900.00', '1000.00'),
  variance: { amount: '-100.00', percent: '-5.0' },
  lines: [VENUE],
};
const SAVOUR = {
  id: 'q_savour',
  vendor: { id: 'v_savour', name: 'Savour Kitchen' },
  categories: ['catering', 'hire'],
  ...figures('500.00', '2000.00', '0.00', '1200.00', 1),
  variance: null,
  lines: [FOOD, LINEN],
};
const GLOW = {
  id: 'q_glow',
  vendor: { id: 'v_glow', name: 'Glow Lighting' },
  categories: [],
  ...figures('0.00', '300.00', '300.00', '0.00'),
  planned: null,
  variance: null,
  lines: [],
};

function plan(fields: Record<string, unknown> = {}) {
  return {
    currency: 'GBP',
    entitled: true,
    ...figures('2500.00', '4200.00', '1200.00', '2200.00', 2),
    payments: { paid: 2, outstanding: 2 },
    categories: [
      {
        category: 'venue',
        ...figures('2000.00', '1900.00', '900.00', '1000.00'),
        quotes: [LANDMARK],
        lines: [],
      },
      {
        category: 'flowers',
        ...figures('0.00', '0.00', '0.00', '0.00', 1),
        quotes: [],
        lines: [ARCH],
      },
    ],
    across: [GLOW, SAVOUR],
    after: null,
    ...fields,
  };
}

function budget() {
  const costed = (one: ReturnType<typeof line>) => ({
    ...one,
    cost: { confirmed: one.planned, potential: one.planned },
  });

  return {
    currency: 'GBP',
    confirmed: '2500.00',
    potential: '2900.00',
    perHead: {
      confirmed: { amount: '250.00', heads: 10 },
      potential: { amount: '207.14', heads: 14 },
    },
    notPriced: 2,
    staff: { total: '0.00', countedMinutes: 0, scheduledMinutes: 0, unrated: [] },
    quantities: {
      per_head: quantity(10, 'accepted'),
      per_table: quantity(0, 'seating_tables'),
      per_staff_hour: quantity(0, 'staff_hours'),
      per_day: quantity(3, 'event_days'),
      fixed: quantity(1),
    },
    lines: [VENUE, ARCH, FOOD, LINEN].map(costed),
  };
}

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

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ETag: '"1"', 'Content-Type': 'application/json' },
  });
}

function serve(read: unknown, at = '/app/events/ev_1/budget/plan', costs = budget()): void {
  signedIn();
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    if (line === 'GET /api/events/ev_1') return json({ event: EVENT });
    if (line === 'GET /api/events/ev_1/budget/against-plan') return json(read);
    if (line === 'GET /api/events/ev_1/budget') return json(costs);

    return json({});
  });
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [at] })} />);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Against plan (sc-89)', () => {
  it('is reached from the Budget’s home, where each of the event’s four opens it', async () => {
    serve(plan(), '/app/events/ev_1/budget');

    const block = await screen.findByRole('region', { name: 'Against plan' });
    const links = within(block).getAllByRole('link');
    expect(links.map((one) => one.getAttribute('href'))).toEqual(
      Array(4).fill('/app/events/ev_1/budget/plan'),
    );
    expect(links[2]?.textContent).toContain('2 payments marked paid');
  });

  it('shows the four figures apart, never one actual, with the count of costs not priced', async () => {
    serve(plan());

    const card = await screen.findByRole('region', { name: 'Against plan' });
    for (const [label, figure] of [
      ['Planned', '£2,500'],
      ['Committed', '£4,200'],
      ['Paid', '£1,200'],
      ['Still to pay', '£2,200'],
    ] as const) {
      const term = within(card).getByText(label, { selector: 'dt' });
      expect(term.nextElementSibling?.textContent).toBe(figure);
    }
    expect(within(card).getByText('2 costs not priced yet')).toBeTruthy();
  });

  it('puts each quote wholly in one category under it, linked to the quote, with its variance in words', async () => {
    serve(plan());

    const venue = await screen.findByRole('link', { name: /Venue/u });
    expect(venue.getAttribute('href')).toBe('/app/events/ev_1/budget/vendors/v_landmark');
    expect(venue.textContent).toContain('The Landmark');
    expect(venue.textContent).toContain('£100 under, 5.0%');
    expect(screen.getByText(/No quote/u).closest('.bt-row')?.textContent).toContain(
      '1 cost not priced yet',
    );
  });

  it('with two quotes wholly in one category, names how many and opens each quote from its own row', async () => {
    const bridal = line('bridal', 'Bridal flowers', 'flowers', '800.00');
    const stem = {
      id: 'q_stem',
      vendor: { id: 'v_stem', name: 'Stem & Petal' },
      categories: ['flowers'],
      ...figures('0.00', '700.00', '200.00', '500.00', 1),
      variance: null,
      lines: [ARCH],
    };
    const bloom = {
      id: 'q_bloom',
      vendor: { id: 'v_bloom', name: 'Bloom & Co' },
      categories: ['flowers'],
      ...figures('800.00', '900.00', '900.00', '0.00'),
      variance: { amount: '100.00', percent: '12.5' },
      lines: [bridal],
    };
    serve(
      plan({
        categories: [
          {
            category: 'flowers',
            ...figures('800.00', '1600.00', '1100.00', '500.00', 1),
            quotes: [stem, bloom],
            lines: [bridal, ARCH],
          },
        ],
        across: [],
      }),
    );

    const quotes = await screen.findByRole('list', { name: 'Quotes in Flowers' });
    const category = quotes.closest('li')?.querySelector('.bt-row');
    expect(category?.tagName).not.toBe('A');
    expect(category?.textContent).toContain('2 quotesPlanned£8001 cost not priced yet');
    const rows = within(quotes).getAllByRole('link');
    expect(rows.map((one) => one.getAttribute('href'))).toEqual([
      '/app/events/ev_1/budget/vendors/v_bloom',
      '/app/events/ev_1/budget/vendors/v_stem',
    ]);
    expect(rows[0]?.textContent).toContain('£100 over, 12.5%');
    expect(rows[1]?.textContent).toContain('Not known · 1 cost not priced yet');
    expect(rows[1]?.textContent).toContain('Not priced');
    expect(rows[1]?.textContent).not.toContain('£0');
  });

  it('with one quote and a cost under no quote, names one quote and lets the quote speak on its own row', async () => {
    const cake = line('cake', 'Cake', 'catering', '150.00');
    const drinks = line('drinks', 'Drinks per head', 'catering', '0.00');
    const chapman = {
      id: 'q_chapman',
      vendor: { id: 'v_chapman', name: 'Chapman House' },
      categories: ['catering'],
      ...figures('0.00', '820.00', '0.00', '820.00'),
      variance: { amount: '820.00', percent: null },
      lines: [drinks],
    };
    serve(
      plan({
        categories: [
          {
            category: 'catering',
            ...figures('150.00', '820.00', '0.00', '820.00'),
            quotes: [chapman],
            lines: [cake],
          },
        ],
        across: [],
      }),
    );

    const quotes = await screen.findByRole('list', { name: 'Quotes in Catering' });
    const category = quotes.closest('li')?.querySelector('.bt-row');
    expect(category?.tagName).not.toBe('A');
    expect(category?.textContent).toBe('Catering1 quotePlanned£150');
    const row = within(quotes).getByRole('link', { name: /Chapman House/u });
    expect(row.getAttribute('href')).toBe('/app/events/ev_1/budget/vendors/v_chapman');
    expect(row.textContent).toBe(
      'Chapman Housecommitted £820 · paid £0 · still to pay £820Against plan: £820 overPlanned£0',
    );
  });

  it('puts a cost not priced under no quote under the category’s planned figure, not on its one quote’s row', async () => {
    const bridal = line('bridal', 'Bridal flowers', 'flowers', '450.00');
    const centrepieces = line('centrepieces', 'Centrepieces', 'flowers', '400.00');
    const bloom = {
      id: 'q_bloom',
      vendor: { id: 'v_bloom', name: 'Bloom & Co' },
      categories: ['flowers'],
      ...figures('850.00', '1200.00', '600.00', '600.00'),
      variance: { amount: '350.00', percent: '41.2' },
      lines: [bridal, centrepieces],
    };
    serve(
      plan({
        categories: [
          {
            category: 'flowers',
            ...figures('850.00', '1200.00', '600.00', '600.00', 1),
            quotes: [bloom],
            lines: [ARCH],
          },
        ],
        across: [],
      }),
    );

    const quotes = await screen.findByRole('list', { name: 'Quotes in Flowers' });
    const category = quotes.closest('li')?.querySelector('.bt-row');
    expect(category?.tagName).not.toBe('A');
    expect(category?.textContent).toBe('Flowers1 quotePlanned£8501 cost not priced yet');
    const row = within(quotes).getByRole('link', { name: /Bloom & Co/u });
    expect(row.textContent).toContain('£350 over, 41.2%');
    expect(row.textContent).not.toContain('not priced yet');
  });

  it('reads a lone quote over costs not priced as Not priced on its own row, never £0', async () => {
    const centrepieces = line('centrepieces', 'Centrepieces', 'flowers', '0.00', true);
    const ronke = {
      id: 'q_ronke',
      vendor: { id: 'v_ronke', name: 'Petals by Ronke' },
      categories: ['flowers'],
      ...figures('0.00', '600.00', '0.00', '600.00', 1),
      variance: null,
      lines: [centrepieces],
    };
    serve(
      plan({
        categories: [
          {
            category: 'flowers',
            ...figures('0.00', '600.00', '0.00', '600.00', 2),
            quotes: [ronke],
            lines: [ARCH],
          },
        ],
        across: [],
      }),
    );

    const quotes = await screen.findByRole('list', { name: 'Quotes in Flowers' });
    const category = quotes.closest('li')?.querySelector('.bt-row');
    expect(category?.textContent).toBe('Flowers1 quotePlannedNot priced2 costs not priced yet');
    const row = within(quotes).getByRole('link', { name: /Petals by Ronke/u });
    expect(row.textContent).toContain('Not known · 1 cost not priced yetPlannedNot priced');
    expect(row.textContent).not.toContain('Planned£0');
  });

  it('reads a quote over a cost not priced as Not known, and one over no cost as nothing planned', async () => {
    serve(plan());

    const across = await screen.findByRole('region', { name: 'Quotes not wholly in one category' });
    const savour = within(across).getByRole('link', { name: /Savour Kitchen/u });
    expect(savour.textContent).toContain('Catering · Hire');
    expect(savour.textContent).toContain('Not known · 1 cost not priced yet');
    const glow = within(across).getByRole('link', { name: /Glow Lighting/u });
    expect(glow.textContent).toContain('Covers no budget line');
    expect(glow.textContent).toContain('Nothing planned against it');
    expect(within(across).queryByRole('button', { name: 'Glow Lighting’s costs' })).toBeNull();
  });

  it('opens a quote’s costs with its own button, closed until opened, each naming its category', async () => {
    serve(plan());

    const opens = await screen.findByRole('button', { name: 'Savour Kitchen’s costs' });
    expect(opens.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('Linen')).toBeNull();

    fireEvent.click(opens);

    expect(opens.getAttribute('aria-expanded')).toBe('true');
    const costs = screen.getByRole('list', { name: 'Savour Kitchen’s costs' });
    expect(within(costs).getByText('Linen')).toBeTruthy();
    expect(within(costs).getByText(/^Hire · /u)).toBeTruthy();
    expect(within(costs).getByText('Not priced')).toBeTruthy();
  });

  it('after the event, sets what was paid to vendors per head of those who came beside the plan', async () => {
    serve(
      plan({
        after: {
          paid: '1200.00',
          attended: 8,
          accepted: 10,
          perHead: { attended: '150.00', accepted: '120.00', planned: '250.00' },
        },
      }),
    );

    const card = await screen.findByRole('region', { name: 'Against plan' });
    expect(within(card).getByText('Planned per head').nextElementSibling?.textContent).toBe('£250');
    expect(
      within(card).getByText('Paid to vendors, per head').nextElementSibling?.textContent,
    ).toBe('£150');
    expect(within(card).getByText('for the 8 who came')).toBeTruthy();
    expect(within(card).getByText('Per head of the 10 who said yes')).toBeTruthy();
    expect(within(card).getByText('Costs with no vendor are not in it')).toBeTruthy();
  });

  it('with nobody checked in and nobody who said yes, makes up no figure per head', async () => {
    serve(
      plan({
        after: {
          paid: '300.00',
          attended: 0,
          accepted: 0,
          perHead: { attended: null, accepted: null, planned: null },
        },
      }),
    );

    expect(
      await screen.findByText(
        'Attendance was not recorded, so there is no cost per head of those who came.',
      ),
    ).toBeTruthy();
    const card = screen.getByRole('region', { name: 'Against plan' });
    expect(within(card).getByText('Planned per head').nextElementSibling?.textContent).toBe(
      'No figure yet',
    );
    expect(within(card).queryByText(/Per head of the/u)).toBeNull();
    expect(within(card).queryByText('Paid to vendors, per head')).toBeNull();
    expect(within(card).getByText('Paid to vendors').nextElementSibling?.textContent).toBe('£300');
  });

  const after = {
    paid: '1200.00',
    attended: 8,
    accepted: 10,
    perHead: { attended: '150.00', accepted: '120.00', planned: '250.00' },
  };

  it.each([
    ['before the event', plan(), budget(), 'Against plan'],
    ['after the event', plan({ after }), budget(), 'Against plan'],
    ['with no costs', plan({ across: [] }), { ...budget(), lines: [] }, 'Budget'],
  ])('leaves the lowest confetti off its card %s (sc-212773)', async (_, read, costs, name) => {
    serve(read, undefined, costs);

    const card = await screen.findByRole('region', { name });
    expect(card.querySelectorAll('.desk-piece.p5')).toHaveLength(0);
    expect(card.querySelectorAll('.desk-piece:is(.p1, .p2, .p3, .p4)')).toHaveLength(4);
  });

  it('keeps the lowest confetti on the Budget’s own card (sc-212773)', async () => {
    serve(plan(), '/app/events/ev_1/budget');

    const card = await screen.findByRole('region', { name: 'Budget' });
    expect(card.querySelectorAll('.desk-piece:is(.p1, .p2, .p3, .p4, .p5)')).toHaveLength(5);
  });
});

describe('Without vendors (sc-89)', () => {
  const { currency, confirmed, potential, perHead, notPriced, lines } = budget();
  const unentitled = { currency, entitled: false, confirmed, potential, perHead, notPriced, lines };

  it('leaves the Against plan block out of the Budget’s home', async () => {
    serve(unentitled, '/app/events/ev_1/budget');

    expect(await screen.findByRole('heading', { name: 'Costs' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Against plan' })).toBeNull();
  });

  it('answers a direct link to Against plan as the event not found, as without budget.read', async () => {
    serve(unentitled);

    expect(
      await screen.findByRole('heading', { name: 'This event is not available' }),
    ).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Against plan' })).toBeNull();
    expect(screen.queryByText('£2,500 to £2,900')).toBeNull();
  });
});
