import { cleanup, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };

async function details(state: string) {
  const router = createMemoryRouter(routes, { initialEntries: [`/demo/guests?state=${state}`] });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: 'Guests' }, WAIT);

  return within(screen.getByRole('region', { name: 'Details' }));
}

beforeEach(() => {
  cleanup();
  __setConfig({ ...tested, environment: 'development' });
  resetSample();
});

describe('an erased holder reads as the product shows them (sc-184191)', () => {
  it('says what stays, and offers nothing to change', SLOW, async () => {
    const rows = await details('erasedPlaces');

    expect(
      screen.getByText(/^Erased on .+\. Their reply, seat and place in the counts stay\.$/u),
    ).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Record a reply' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(rows.queryByText('Email address')).toBeNull();
    expect(rows.queryByText('Mobile number')).toBeNull();
    expect(rows.queryByText('Language')).toBeNull();
    expect(rows.getByText('3 companions · 0 of 3 named')).toBeDefined();
  });

  it('keeps a holder whose companion alone was erased as it was', SLOW, async () => {
    const rows = await details('erasedPlacesMixed');

    expect(screen.getByRole('button', { name: 'Edit' })).toBeDefined();
    expect(rows.getByText('Email address')).toBeDefined();
    expect(rows.getByText('3 companions · 1 of 3 named')).toBeDefined();
  });
});
