import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { forgetBudget } from './quotes.ts';
import { EMPTIED_AFTER_MS } from './switchToMenu.ts';

const tested = config();
const SLOW = { timeout: 8000 };

async function open(state: string) {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/demo/events/evt-wed-4?area=budget&state=${state}`],
  });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1 }, SLOW);
  await waitFor(() => expect(document.querySelector('.bt-loading')).toBeNull(), SLOW);
}

const main = () => screen.getByRole('main');
const undoButton = () => within(main()).getByRole('button', { name: 'Undo' });
const REMOVED = /^Dinner removed\. The settled total fell by £/;
const dinnerLit = () =>
  document.querySelector('[data-line="dinner"] .bud-row')?.classList.contains('is-on');

describe('a removal’s Undo as another session empties or fills Costs (sc-173259)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
  afterEach(() => {
    cleanup();
    forgetBudget();
  });

  it('keeps Undo focused as Costs empties, and Enter puts Dinner back', SLOW, async () => {
    await open('removed_emptying');
    await waitFor(() => expect(document.activeElement).toBe(undoButton()));
    expect(document.querySelectorAll('[data-line]')).toHaveLength(1);

    await waitFor(() => expect(screen.getByText('No costs yet')).toBeTruthy(), SLOW);
    expect(screen.getByText(REMOVED)).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(undoButton()));

    fireEvent.click(undoButton());
    await waitFor(() => expect(document.querySelector('[data-line="dinner"]')).not.toBeNull());
    expect(screen.getByText('Dinner is back.')).toBeTruthy();
    expect(dinnerLit()).toBe(true);
  });

  it('keeps Undo focused as Costs fills, and Enter puts Dinner back first', SLOW, async () => {
    await open('removed_filling');
    await waitFor(() => expect(document.activeElement).toBe(undoButton()));
    expect(screen.getByText('No costs yet')).toBeTruthy();

    await waitFor(() => expect(document.querySelectorAll('[data-line]')).toHaveLength(1), SLOW);
    expect(screen.queryByText('No costs yet')).toBeNull();
    expect(screen.getByText(REMOVED)).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(undoButton()));

    fireEvent.click(undoButton());
    const rows = [...document.querySelectorAll('[data-line]')].map((one) =>
      one.getAttribute('data-line'),
    );
    expect(rows[0]).toBe('dinner');
    expect(rows).toHaveLength(2);
    expect(screen.getByText('Dinner is back.')).toBeTruthy();
    expect(dinnerLit()).toBe(true);
  });

  it('leaves focus where the person moved it when Costs fills', SLOW, async () => {
    await open('removed_filling');
    const undo = undoButton();
    await waitFor(() => expect(document.activeElement).toBe(undo));
    const elsewhere = within(main())
      .getAllByRole('button')
      .find((one) => one !== undo);
    elsewhere?.focus();

    await waitFor(() => expect(document.querySelectorAll('[data-line]')).toHaveLength(1), SLOW);
    await new Promise((done) => window.setTimeout(done, 200));
    expect(document.activeElement).not.toBe(undoButton());
  });

  it('never empties Costs once Undo has put Dinner back', SLOW, async () => {
    await open('removed_emptying');
    fireEvent.click(undoButton());
    await new Promise((done) => window.setTimeout(done, EMPTIED_AFTER_MS + 300));
    expect(document.querySelectorAll('[data-line]')).toHaveLength(2);
  });
});
