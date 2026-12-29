import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { LONG_PAGES } from './longAmounts.ts';

const tested = config();
const SLOW = { timeout: 20_000 };
const NINE = '£108,639,999 to £108,734,999';

async function open(to: string) {
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [to] })} />);
  await waitFor(() => expect(document.querySelector('.la-figure')).not.toBeNull(), SLOW);
}

const text = (selector: string) =>
  [...document.querySelectorAll(selector)].map((one) => one.textContent);

describe('a long amount on the web’s four budget cards (sc-215667)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
  });

  afterEach(cleanup);

  it('draws one long amount in every state, never the product’s breaking one', SLOW, async () => {
    for (const { to } of LONG_PAGES.flatMap((page) => page.states)) {
      await open(to);
      expect(document.querySelectorAll('.la-figure'), to).toHaveLength(1);
      expect(document.querySelector('.bt-figure, .bud-figure'), to).toBeNull();
      cleanup();
    }
  });

  it(
    'reads as one text and hides the drawn pieces, with the product’s card around it',
    SLOW,
    async () => {
      await open('/demo/events/evt-wed-4?area=budget&state=payers_long');

      expect(screen.getByText(NINE)).toBeDefined();
      expect(document.querySelector('.la-amount')?.getAttribute('aria-hidden')).toBe('true');
      expect(text('.la-piece')).toEqual(['£108,639,999', 'to £108,734,999']);
      expect(screen.getByRole('region', { name: 'Has a payer' }).textContent).toContain('1 payer');
    },
  );
});
