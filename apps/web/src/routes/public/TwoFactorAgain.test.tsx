import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider, createMemoryRouter } from 'react-router';

import { holdReturn } from '../../heldReturn.ts';
import { routes } from '../index.tsx';

const ACCOUNT = {
  id: 'acc_1',
  name: 'Folake',
  verified: true,
  complete: true,
  hasPassword: true,
  twoFactorSetupPrompt: true,
  colourScheme: null,
  emailAddresses: [{ id: 'a1', address: 'folake@ire.events', verified: true, primary: true }],
  phoneNumbers: [],
  providers: [],
};

const SIGNED_OUT = () =>
  json({ type: 'https://soirely.com/errors/unauthenticated', title: 'No.', status: 401 }, 401);

function answering(me: () => Response, rest = SIGNED_OUT) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const path = new URL(String(input)).pathname;
    if (path === '/api/auth/me') return me();
    if (path === '/api/orgs') return json({ organisations: [] });
    if (path === '/api/auth/timezones') return json({ timezones: [] });

    return rest();
  });
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function reloaded() {
  render(
    <RouterProvider
      router={createMemoryRouter(routes, { initialEntries: ['/two-factor/again'] })}
    />,
  );
}

afterEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
});

describe('Set up two-factor again, reloaded (sc-29956)', () => {
  it('shows the page when signed in', async () => {
    answering(() => json(ACCOUNT));
    reloaded();

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Set up two-factor again' }),
    ).toBeDefined();
  });

  it('goes to sign-in when signed out', async () => {
    answering(SIGNED_OUT);
    reloaded();

    expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeDefined();
  });

  it('says Soirely cannot be reached, and Try again shows the page once it can', async () => {
    let reachable = false;
    answering(() => {
      if (!reachable) throw new TypeError('Failed to fetch');
      return json(ACCOUNT);
    });
    reloaded();

    expect(await screen.findByText('Cannot reach Soirely')).toBeDefined();

    reachable = true;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Set up two-factor again' }),
    ).toBeDefined();
  });
});

describe('Not now, with a product link opened signed out (sc-612)', () => {
  it('goes on to the link rather than the product home', async () => {
    answering(
      () => json(ACCOUNT),
      () => new Response(null, { status: 204 }),
    );
    holdReturn('/app/org/o1/export?download=r1');
    const router = createMemoryRouter(routes, { initialEntries: ['/two-factor/again'] });
    render(<RouterProvider router={router} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Not now' }));

    await vi.waitFor(() => {
      expect(`${router.state.location.pathname}${router.state.location.search}`).toBe(
        '/app/org/o1/export?download=r1',
      );
    });
  });
});

describe('Set up two-factor (sc-89710)', () => {
  it('opens Security with the Turn on two-factor choice', async () => {
    answering(() => json(ACCOUNT));
    const router = createMemoryRouter(routes, { initialEntries: ['/two-factor/again'] });
    render(<RouterProvider router={router} />);

    fireEvent.click(await screen.findByRole('link', { name: 'Set up two-factor' }));

    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/app/account/security'));
    expect(router.state.location.state).toEqual({ opens: 'turnOn' });
  });
});
