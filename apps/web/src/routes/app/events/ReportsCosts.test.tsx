import { render, screen, waitFor, within } from '@testing-library/react';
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

function budget(over: Record<string, unknown> = {}) {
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
    ...over,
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

function serve(
  read: unknown,
  cost: unknown = budget(),
  event: unknown = EVENT,
  at = '/app/events/ev_1/reports',
): void {
  signedIn();
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const line = `${init?.method ?? 'GET'} ${new URL(String(input)).pathname}`;
    if (line === 'GET /api/events/ev_1') return json({ event });
    if (line === 'GET /api/events/ev_1/budget/against-plan') return json(read);
    if (line === 'GET /api/events/ev_1/budget') return json(cost);

    return json({});
  });
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [at] })} />);
}

afterEach(() => {
  vi.restoreAllMocks();
});

const card = () => screen.findByRole('region', { name: 'What it costs' });

function rowOf(name: string | RegExp): HTMLElement {
  const row = screen.getByText(name).closest('.rc-row');
  if (!(row instanceof HTMLElement)) throw new Error(`no row ${String(name)}`);

  return row;
}

describe('Reports’ What it costs (sc-106)', () => {
  it('stands in place of the coming panel, with Budget’s range, its count and both per heads', async () => {
    serve(plan());

    const shown = await card();
    expect(shown.classList.contains('desk')).toBe(true);
    expect(screen.queryByText('Reports for this event are coming.')).toBeNull();
    expect(within(shown).getByText('£2,500 to £2,900')).toBeTruthy();
    expect(
      within(shown).getByText(
        'The lower figure is settled; the upper is if everybody still to answer says yes.',
      ),
    ).toBeTruthy();
    expect(within(shown).getAllByText('2 costs not priced yet').length).toBeGreaterThan(0);
    const settled = within(shown).getByText('Per head, settled', { selector: 'dt' });
    expect(settled.nextElementSibling?.textContent).toBe('£250');
    const ifAll = within(shown).getByText('Per head, if all come', { selector: 'dt' });
    expect(ifAll.nextElementSibling?.textContent).toBe('£207');
  });

  it('with both ends printing alike, even pennies apart, shows one figure and Budget’s fixed-share line', async () => {
    serve(plan(), budget({ confirmed: '2300.00', potential: '2300.40' }));

    const shown = await card();
    expect(
      within(shown).getByText('£2,300', { selector: '.bt-figure > .desk-unseen' }),
    ).toBeTruthy();
    expect(within(shown).queryByText(/£2,300 to £2,300/)).toBeNull();
    expect(within(shown).getByText('Replies do not change this.')).toBeTruthy();
    expect(
      within(shown).queryByText(
        'The lower figure is settled; the upper is if everybody still to answer says yes.',
      ),
    ).toBeNull();
  });

  it('reads the event’s row from Against plan’s own figures, never the rows’ sum, named by the event', async () => {
    serve(plan({ ...figures('9999.00', '8888.00', '7777.00', '0.00', 5) }));

    await card();
    const total = screen.getByText('Adaeze and Tunde', { selector: '.rc-name' }).parentElement;
    expect(total?.textContent).toContain('£9,999');
    expect(total?.textContent).toContain('5 costs not priced yet');
    expect(total?.textContent).toContain('£8,888');
    expect(total?.textContent).toContain('£7,777');
  });

  it('opens Against plan at a category, and a quote not wholly in one category at its vendor', async () => {
    serve(plan());

    await card();
    expect(rowOf('Venue').getAttribute('href')).toBe('/app/events/ev_1/budget/plan?category=venue');
    expect(rowOf('Venue').textContent).toContain('£1,900');
    expect(rowOf('Savour Kitchen').getAttribute('href')).toBe(
      '/app/events/ev_1/budget/vendors/v_savour',
    );
    expect(screen.getByText('Quotes not wholly in one category')).toBeTruthy();
  });

  it('says Not priced and Planned only for a category with nothing priced and no quote, never £0', async () => {
    serve(plan());

    await card();
    const flowers = rowOf('Flowers');
    expect(flowers.textContent).toContain('Not priced');
    expect(flowers.textContent).toContain('Planned only');
    expect(flowers.textContent).not.toContain('£0');
  });

  it('names a quote over no budget line and plans nothing against it', async () => {
    serve(plan());

    await card();
    const glow = rowOf('Glow Lighting');
    expect(glow.textContent).toContain('Covers no budget line');
    expect(glow.textContent).toContain('Nothing planned');
    expect(glow.textContent).toContain('£300');
  });

  it('gives each amount its heading, read whole and drawn in groups of digits (sc-220651)', async () => {
    const figure = '108449999.00';
    const read = plan();
    const [venue, flowers] = read.categories;
    serve({
      ...read,
      categories: [{ ...venue, ...figures(figure, figure, figure, '0.00') }, flowers],
    });

    await card();
    const cells = [...rowOf('Venue').querySelectorAll('.rc-cell')].map((cell) => [
      cell.querySelector('.rc-key')?.textContent,
      cell.querySelector('.rc-figure > .desk-unseen')?.textContent,
      [...cell.querySelectorAll('.rc-group')].map((group) => group.textContent),
    ]);
    const groups = ['£108,', '449,', '999'];
    expect(cells).toEqual([
      ['Planned', '£108,449,999', groups],
      ['Committed', '£108,449,999', groups],
      ['Paid', '£108,449,999', groups],
    ]);
    expect(document.querySelector('.rc-table')?.classList.contains('is-long')).toBe(false);
  });

  it('asks for wider columns once any figure is too long for one (sc-220651)', async () => {
    serve(plan({ paid: '999999999999.00' }));

    await card();
    expect(document.querySelector('.rc-table')?.classList.contains('is-long')).toBe(true);
  });

  it('without vendors shows the range and per head only, with no table', async () => {
    const { lines, ...rest } = budget();
    serve({ ...rest, lines, entitled: false });

    await card();
    expect(screen.getByText('£2,500 to £2,900')).toBeTruthy();
    expect(screen.queryByText('Committed')).toBeNull();
    expect(screen.queryByText('Paid')).toBeNull();
    expect(document.querySelector('.rc-table')).toBeNull();
  });

  it('with no costs says so and opens the budget, with no amount in any currency', async () => {
    serve(plan({ categories: [], across: [] }), { ...budget(), lines: [] });

    const shown = await card();
    expect(within(shown).getByText('No costs yet')).toBeTruthy();
    expect(within(shown).getByRole('button', { name: 'Open the budget' })).toBeTruthy();
    expect(shown.textContent).not.toMatch(/[£₦]/u);
  });

  it('after the event, gives per head of those who came, or says attendance was not recorded', async () => {
    const after = {
      paid: '1200.00',
      attended: 8,
      accepted: 10,
      perHead: { attended: '150.00', accepted: '120.00', planned: '250.00' },
    };
    serve(plan({ after }));

    const shown = await card();
    expect(within(shown).getByText('Paid to vendors, per head', { selector: 'dt' })).toBeTruthy();
    expect(within(shown).getByText('for the 8 who came')).toBeTruthy();
  });

  it('with nobody checked in, says attendance was not recorded and gives no per head of those who came', async () => {
    const after = {
      paid: '1200.00',
      attended: 0,
      accepted: 10,
      perHead: { attended: null, accepted: '120.00', planned: '250.00' },
    };
    serve(plan({ after }));

    const shown = await card();
    expect(
      within(shown).getByText(
        'Attendance was not recorded, so there is no cost per head of those who came.',
      ),
    ).toBeTruthy();
    expect(within(shown).queryByText('Paid to vendors, per head')).toBeNull();
  });

  it('without budget.read keeps the coming panel, with no card and no cost figure', async () => {
    serve(plan(), budget(), {
      ...EVENT,
      permissions: OWNER_PERMISSIONS.filter((one) => one !== 'budget.read'),
    });

    expect(await screen.findByText('Reports for this event are coming.')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'What it costs' })).toBeNull();
    expect(document.body.textContent).not.toMatch(/£/u);
  });

  it('opens Against plan scrolled to the category its row named', async () => {
    const scrolled = vi.spyOn(Element.prototype, 'scrollIntoView');
    serve(plan(), budget(), EVENT, '/app/events/ev_1/budget/plan?category=flowers');

    await screen.findByRole('region', { name: 'Against plan' });
    await waitFor(() => expect(scrolled).toHaveBeenCalledTimes(1));
    expect((scrolled.mock.contexts[0] as Element).id).toBe('plan-category-flowers');
  });
});
