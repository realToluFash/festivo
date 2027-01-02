import { fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { E2 } from './outsideEvents.ts';

const tested = config();

beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

afterEach(() => __setConfig(tested));

async function open(state: string) {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/demo/events/${E2.id}?state=${state}`],
  });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: E2.name });
}

const main = () => within(screen.getByRole('main'));
const side = () => within(screen.getByRole('navigation', { name: E2.name }));

describe('Overview for someone from outside at a service level (sc-225256)', () => {
  it.each([
    ['service-floor', 'Can work the floor'],
    ['service-pass', 'Can work the pass'],
    ['service-run', 'Can run the floor'],
  ])('%s: the card with %s, and no Guests, People or count', async (state, level) => {
    await open(state);

    expect(main().getByText(`${level} · until Sat, Nov 14, 23:30`)).toBeDefined();
    expect(main().queryByRole('list')).toBeNull();
    expect(
      main()
        .getAllByRole('button')
        .map((one) => one.textContent),
    ).toEqual(['Assistant']);
    expect(screen.queryByText(/on this event|no contact details/u)).toBeNull();
    expect(
      within(side().getByRole('list'))
        .getAllByRole('button')
        .map((one) => one.textContent),
    ).toEqual(['Overview', 'Service']);
    expect(side().getByRole('button', { name: `João Pereira, ${level}` })).toBeDefined();
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('has Overview current, and Service says it has its own design', async () => {
    await open('service-run');

    expect(side().getByRole('button', { name: 'Overview' }).getAttribute('aria-current')).toBe(
      'page',
    );
    fireEvent.click(side().getByRole('button', { name: 'Service' }));
    expect(screen.getByText('Service has its own design.')).toBeDefined();
  });

  it('keeps both rows at Can check guests in', async () => {
    await open('outside-one');

    expect(main().getByRole('button', { name: /^Guests/u })).toBeDefined();
    expect(main().getByRole('button', { name: /^People/u })).toBeDefined();
  });
});
