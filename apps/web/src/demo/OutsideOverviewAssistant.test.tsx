import { fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { E2, E4, OUTSIDE } from './outsideEvents.ts';
import { startSwitcher } from './switcher.ts';

const tested = config();

beforeEach(() => {
  __setConfig({ ...tested, environment: 'development' });
  startSwitcher(null);
});

afterEach(() => __setConfig(tested));

async function open(path: string, heading: string) {
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);
  await screen.findByRole('heading', { level: 1, name: heading });
}

const panel = () => screen.getByRole('complementary', { name: 'Assistant' });

describe('Assistant on the Overview of an event held from outside (sc-3982, #163654)', () => {
  it.each([
    ['with no organisation', '/demo/events/evt-joana-rui-2?state=no-org', 'Joana & Rui’s wedding'],
    ['from another organisation', `/demo/events/${E2.id}?state=outside-one`, E2.name],
  ])(
    '%s: the top row has Assistant, opens on Overview and Esc returns to it',
    async (_, at, name) => {
      await open(at, name);
      const button = screen.getByRole('button', { name: 'Assistant' });

      expect(button.closest('.ev-crumb-row')).not.toBeNull();
      expect(button.getAttribute('aria-expanded')).toBe('false');
      expect(screen.queryByRole('button', { name: /Notifications/u })).toBeNull();

      fireEvent.click(button);
      expect(within(panel()).getByText(`Knows: ${name} › Overview`)).toBeDefined();
      const input = within(panel()).getByRole('textbox', { name: 'Ask about this event' });
      expect(document.activeElement).toBe(input);

      fireEvent.keyDown(input, { key: 'Escape' });
      expect(screen.queryByRole('complementary', { name: 'Assistant' })).toBeNull();
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Assistant' }));
    },
  );

  it('opens straight away with ?assistant=empty', async () => {
    await open(
      '/demo/events/evt-joana-rui-2?state=no-org&assistant=empty',
      'Joana & Rui’s wedding',
    );

    expect(within(panel()).getByText('Knows: Joana & Rui’s wedding › Overview')).toBeDefined();
  });

  it.each([
    [
      'with no organisation',
      '/demo/events/evt-joana-rui-2?state=no-org&assistant=off',
      'Joana & Rui’s wedding',
    ],
    ['from another organisation', `/demo/events/${E2.id}?state=outside-one&assistant=off`, E2.name],
  ])('%s: Off keeps no empty top row', async (_, at, name) => {
    await open(at, name);

    expect(screen.queryByRole('button', { name: 'Assistant' })).toBeNull();
    expect(document.querySelector('.ev-crumb-row')).toBeNull();
  });

  it('has no Assistant on a not-found', async () => {
    await open(`/demo/events/${E4.id}?state=outside-gone-page`, OUTSIDE.notFound);

    expect(screen.queryByRole('button', { name: 'Assistant' })).toBeNull();
  });
});
