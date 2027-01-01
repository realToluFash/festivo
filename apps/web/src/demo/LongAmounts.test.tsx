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
  await waitFor(() => expect(document.querySelector('.bt-figure')).not.toBeNull(), SLOW);
}

const text = (selector: string) =>
  [...document.querySelectorAll(selector)].map((one) => one.textContent);

describe('a long amount on the web’s four budget cards (sc-215667)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
  });

  afterEach(cleanup);

  it('draws one long amount in every state, as the product does', SLOW, async () => {
    for (const { to } of LONG_PAGES.flatMap((page) => page.states)) {
      await open(to);
      expect(document.querySelectorAll('.bt-figure'), to).toHaveLength(1);
      expect(document.querySelector('.bud-figure'), to).toBeNull();
      cleanup();
    }
  });

  it(
    'reads as one text and hides the drawn pieces, with the product’s card around it',
    SLOW,
    async () => {
      await open('/demo/events/evt-wed-4?area=budget&state=payers_long');

      expect(screen.getByText(NINE)).toBeDefined();
      expect(document.querySelector('.bt-figure-size')?.getAttribute('aria-hidden')).toBe('true');
      expect(text('.bt-figure-piece')).toEqual(['£108,639,999', 'to £108,734,999']);
      expect(screen.getByRole('region', { name: 'Has a payer' }).textContent).toContain('1 payer');
    },
  );
});

describe('the costs table under What it costs (sc-220651)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
  });

  afterEach(cleanup);

  it('names every amount by its row and heading, and draws it in groups', SLOW, async () => {
    await open('/demo/events/evt-wed-4?area=reports&state=costs_table');

    const venue = screen.getByRole('link', { name: /^Venue/u });
    const cells = [...venue.querySelectorAll('.wic-cell')].map((cell) => [
      cell.querySelector('.wic-key')?.textContent,
      cell.querySelector('.desk-unseen')?.textContent,
      cell.querySelectorAll('.wic-group').length,
    ]);
    expect(cells).toEqual([
      ['Planned', '£108,449,999', 3],
      ['Committed', '£108,449,999', 3],
      ['Paid', '£108,449,999', 3],
    ]);
    expect(venue.getAttribute('href')).toContain('category=venue');
    expect(screen.getByRole('button', { name: 'Open the budget' })).toBeDefined();
  });

  it('stays stacked for longer only where a figure is too long for a column', SLOW, async () => {
    const isLong = () => document.querySelector('.wic-table')?.classList.contains('is-long');

    await open('/demo/events/evt-wed-4?area=reports&state=costs_table');
    expect(isLong()).toBe(false);
    cleanup();

    await open('/demo/events/evt-wed-4?area=reports&state=costs_table_huge');
    expect(isLong()).toBe(true);
  });

  it(
    'says Not counted and Excludes staff pay under Planned, as the product does',
    SLOW,
    async () => {
      await open('/demo/events/evt-wed-4?area=reports&state=costs_table_staff');

      const staffing = screen.getByRole('link', { name: /^Staffing/u });
      expect(staffing.querySelector('.wic-value')?.textContent).toBe('Not counted');
      expect(staffing.textContent).not.toContain('Nothing planned');
      const planned = document.querySelector('.wic-row.is-total .wic-value');
      expect(planned?.querySelector('.desk-unseen')?.textContent).toBe('£108,639,999');
      expect(planned?.querySelector('.wic-count')?.textContent).toBe('Excludes staff pay.');
    },
  );
});
