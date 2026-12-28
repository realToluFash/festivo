import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const tested = config();
const SLOW = { timeout: 8000 };

describe('A Budget page’s top carries the Assistant button beside the bell, as the product’s does (sc-1300 #163233)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
  });

  afterEach(() => {
    cleanup();
    __setConfig(tested);
  });

  it.each(['payers', 'no_payers'])(
    '%s: the button opens the panel beside the page',
    async (state) => {
      const router = createMemoryRouter(routes, {
        initialEntries: [`/demo/events/evt-wed-4?area=budget&state=${state}`],
      });
      render(<RouterProvider router={router} />);
      const button = await screen.findByRole('button', { name: 'Assistant' }, SLOW);

      expect(button.getAttribute('aria-expanded')).toBe('false');
      expect(screen.queryByRole('complementary', { name: 'Assistant' })).toBeNull();

      fireEvent.click(button);

      await waitFor(() =>
        expect(screen.getByRole('complementary', { name: 'Assistant' })).toBeTruthy(),
      );
      expect(button.getAttribute('aria-expanded')).toBe('true');
    },
  );
});
