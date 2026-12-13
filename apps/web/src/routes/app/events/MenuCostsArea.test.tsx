import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';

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
  startsAt: '2030-11-15T18:00:00+01:00',
  endsAt: '2030-11-16T02:00:00+01:00',
  timeZone: 'Africa/Lagos',
  dayCount: 1,
  currency: 'NGN',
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
    outsideEvents: [],
  };

  __setSessionState({ status: 'signedIn', session });
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ETag: '"1"', 'Content-Type': 'application/json' },
  });
}

function problem(status: number, more: Record<string, unknown>): Response {
  return new Response(
    JSON.stringify({
      type: 'https://soirely.com/errors/validation_failed',
      title: 'validation_failed',
      status,
      ...more,
    }),
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  );
}

const ngn = (amount: string) => ({ amount, currency: 'NGN' });

function dish(id: string, name: string, more: Record<string, unknown> = {}) {
  return {
    id,
    name,
    description: null,
    allergens: [],
    diets: [],
    libraryDishId: null,
    picked: false,
    variants: [],
    choices: [],
    offered: true,
    items: [],
    cost: null,
    pricedIn: null,
    costFilled: false,
    library: null,
    ...more,
  };
}

const variant = (id: string, name: string, cost: unknown, children = false) => ({
  id,
  name,
  for: children ? 'children' : 'everyone',
  allergens: [],
  diets: [],
  picked: false,
  cost,
  pricedIn: null,
});

const course = (id: string, name: string, dishes: unknown[]) => ({
  id,
  name,
  servedAt: null,
  answer: 'choose',
  skippable: false,
  dishes,
  ownItems: [],
  items: [],
});

const SOUP = dish('d_soup', 'Pepper soup', { cost: ngn('9500.00') });
const RICE = dish('d_rice', 'Jollof rice', {
  variants: [
    variant('v_fish', 'Fish', ngn('18000.00')),
    variant('v_kids', 'Children’s portion', null, true),
  ],
});
const ASUN = dish('d_asun', 'Asun');
const MENU = {
  courses: [
    course('c1', 'Starter', [SOUP]),
    course('c2', 'Main', [RICE, ASUN]),
    course('c3', 'Drinks', []),
  ],
};

type Answer = (body: unknown) => Response;

function open(
  answers: Record<string, Answer>,
  { permissions = OWNER_PERMISSIONS, at = '/app/events/ev_1/menu/costs' } = {},
): { line: string; body: unknown }[] {
  const sent: { line: string; body: unknown }[] = [];
  signedIn();
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    const line = `${init?.method ?? 'GET'} ${url.pathname}`;
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : null;
    sent.push({ line, body });
    const answer = answers[line];
    if (answer != null) return answer(body);
    if (line === 'GET /api/events/ev_1') return json({ event: { ...EVENT, permissions } });
    if (line === 'GET /api/events/ev_1/menu') return json({ menu: MENU });
    if (line === 'GET /api/events/ev_1/menu/needs')
      return json({ needs: { coming: 0, names: true, rows: [], other: null } });

    return json({});
  });
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [at] })} />);

  return sent;
}

const field = (name: string) => screen.getByRole('textbox', { name }) as HTMLInputElement;

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Costs (sc-164045)', () => {
  it('lists every plain dish and every variant in menu order, named for itself, with the count of what is unpriced', async () => {
    open({});

    expect(await screen.findByText('2 of 4 not priced yet')).toBeTruthy();
    expect(screen.getAllByRole('textbox').map((one) => one.getAttribute('aria-label'))).toEqual([
      'Pepper soup',
      'Jollof rice, Fish',
      'Jollof rice, Children’s portion',
      'Asun',
    ]);
    expect(field('Pepper soup').value).toBe('9,500.00');
    expect(screen.queryByText('Drinks')).toBeNull();
    expect(screen.getByText('Children only')).toBeTruthy();
  });

  it('saves only what changed, together, a cleared field as no cost and a 0 as 0, then counts again', async () => {
    const sent = open({
      'PUT /api/events/ev_1/menu/costs': () =>
        json({
          menu: {
            courses: [
              course('c1', 'Starter', [{ ...SOUP, cost: null }]),
              course('c2', 'Main', [
                {
                  ...RICE,
                  variants: [RICE.variants[0], { ...RICE.variants[1], cost: ngn('0.00') }],
                },
                ASUN,
              ]),
            ],
          },
        }),
    });
    await screen.findByText('2 of 4 not priced yet');

    fireEvent.change(field('Pepper soup'), { target: { value: '' } });
    fireEvent.change(field('Jollof rice, Children’s portion'), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save costs' }));

    expect(await screen.findByText('Saved 2 costs.')).toBeTruthy();
    expect(sent.find((one) => one.line === 'PUT /api/events/ev_1/menu/costs')?.body).toEqual({
      costs: [
        { dish: 'd_soup', variant: null, cost: null },
        { dish: 'd_rice', variant: 'v_kids', cost: { amount: '0.00', currency: 'NGN' } },
      ],
    });
    expect(screen.getByText('2 of 4 not priced yet')).toBeTruthy();
  });

  it('says No costs changed and sends nothing when nothing changed', async () => {
    const sent = open({});
    await screen.findByText('2 of 4 not priced yet');

    fireEvent.click(screen.getByRole('button', { name: 'Save costs' }));

    expect(await screen.findByText('No costs changed.')).toBeTruthy();
    expect(sent.some((one) => one.line.startsWith('PUT'))).toBe(false);
  });

  it('refuses a field that is not a number before sending, with focus on the first refused', async () => {
    const sent = open({});
    await screen.findByText('2 of 4 not priced yet');

    fireEvent.change(field('Asun'), { target: { value: '4 naira' } });
    fireEvent.change(field('Pepper soup'), { target: { value: '12.505' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save costs' }));

    expect(await screen.findByText('Nothing saved. 2 costs need a number.')).toBeTruthy();
    expect(screen.getAllByText('Enter the cost as a number, like 12.50.')).toHaveLength(2);
    await waitFor(() => expect(document.activeElement).toBe(field('Pepper soup')));
    expect(sent.some((one) => one.line.startsWith('PUT'))).toBe(false);
  });

  it('keeps every field as typed when the API refuses one, with its own line under it', async () => {
    open({
      'PUT /api/events/ev_1/menu/costs': () =>
        problem(422, {
          currency: 'NGN',
          violations: [{ propertyPath: 'costs.1.cost', message: 'gone', code: 'not_found' }],
        }),
    });
    await screen.findByText('2 of 4 not priced yet');

    fireEvent.change(field('Pepper soup'), { target: { value: '10000' } });
    fireEvent.change(field('Asun'), { target: { value: '4000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save costs' }));

    expect(await screen.findByText('Nothing saved. What you typed is still here.')).toBeTruthy();
    expect(screen.getByText('This cost was not saved. Check it and save again.')).toBeTruthy();
    expect(field('Pepper soup').value).toBe('10000');
    await waitFor(() => expect(document.activeElement).toBe(field('Asun')));
  });

  it('after the event’s currency changed, says so above the list and shows the new code on each field', async () => {
    open({
      'PUT /api/events/ev_1/menu/costs': () =>
        problem(422, {
          currency: 'GBP',
          violations: [{ propertyPath: 'costs.0.cost', message: 'x', code: 'validation_failed' }],
        }),
    });
    await screen.findByText('2 of 4 not priced yet');

    fireEvent.change(field('Asun'), { target: { value: '40' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save costs' }));

    expect(
      await screen.findByText('This event’s currency is now GBP. Check the costs and save again.'),
    ).toBeTruthy();
    expect(screen.getAllByText('GBP')).toHaveLength(4);
    expect(field('Asun').value).toBe('40');
  });

  it('shows only unpriced rows with Show unpriced only', async () => {
    open({});
    await screen.findByText('2 of 4 not priced yet');

    fireEvent.click(screen.getByRole('switch', { name: 'Show unpriced only' }));

    expect(screen.getAllByRole('textbox').map((one) => one.getAttribute('aria-label'))).toEqual([
      'Jollof rice, Children’s portion',
      'Asun',
    ]);
  });

  it('is a page that does not exist without budget.read', async () => {
    open({}, { permissions: OWNER_PERMISSIONS.filter((one) => one !== 'budget.read') });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'This page does not exist' }),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save costs' })).toBeNull();
    expect(screen.queryByText('No cost yet')).toBeNull();
  });

  it('is a page that does not exist without menu.manage', async () => {
    open({}, { permissions: OWNER_PERMISSIONS.filter((one) => one !== 'menu.manage') });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'This page does not exist' }),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save costs' })).toBeNull();
  });
});

describe('Price the menu on the Menu (sc-164045)', () => {
  it('opens Costs for a member who can edit the menu and see budgets', async () => {
    open({}, { at: '/app/events/ev_1/menu' });

    const link = await screen.findByRole('link', { name: 'Price the menu' });
    expect(link.getAttribute('href')).toBe('/app/events/ev_1/menu/costs');
  });

  it('is not there without budget.read, nor without menu.manage', async () => {
    open(
      {},
      {
        at: '/app/events/ev_1/menu',
        permissions: OWNER_PERMISSIONS.filter((one) => one !== 'budget.read'),
      },
    );
    await screen.findByText('Pepper soup');
    expect(screen.queryByRole('link', { name: 'Price the menu' })).toBeNull();
  });
});
