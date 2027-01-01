import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const tested = config();
const SLOW = { timeout: 8000 };

describe('Every Staff page’s top carries Assistant beside the bell, as the product’s does (sc-221294)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
  });

  afterEach(() => {
    cleanup();
    __setConfig(tested);
  });

  it.each([
    'hours',
    'hours?state=staff_erased_stale',
    'roster',
    'roster/paste',
    'jobs',
    'stations',
  ])('%s: the button opens the panel beside the page, and Close returns to it', async (page) => {
    const router = createMemoryRouter(routes, {
      initialEntries: [`/demo/events/evt-wed-4/staff/${page}`],
    });
    render(<RouterProvider router={router} />);
    const button = await screen.findByRole('button', { name: 'Assistant' }, SLOW);
    expect(button.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(button);
    const panel = await screen.findByRole('complementary', { name: 'Assistant' });
    expect(panel.textContent).toContain('› Staff');

    fireEvent.click(within(panel).getByRole('button', { name: 'Close the assistant' }));
    expect(screen.queryByRole('complementary', { name: 'Assistant' })).toBeNull();
    expect(document.activeElement).toBe(button);
  });
});
