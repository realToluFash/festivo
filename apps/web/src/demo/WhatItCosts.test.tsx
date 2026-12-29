import { cleanup, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { forgetTab } from './tabKept.ts';

const tested = config();
const SLOW = { timeout: 15000 };

async function open(query: string) {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/demo/events/evt-wed-4?area=reports&${query}`],
  });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: 'Reports' }, SLOW);
}

const card = (): HTMLElement => screen.getByRole('region', { name: 'What it costs' });

describe('What it costs on Reports at a desk (sc-106)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
  });

  afterEach(() => {
    cleanup();
    forgetTab();
  });

  it('stands in place of the coming panel, every row a way into Budget', SLOW, async () => {
    await open('state=costs');

    expect(screen.queryByText('Reports for this event are coming.')).toBeNull();
    const rows = within(card());
    expect(rows.getByText(/ to /u, { selector: '.bud-figure' })).toBeDefined();
    const kitchen = rows.getByRole('link', { name: /^Savour Kitchen/u });
    expect(kitchen.getAttribute('href')).toBe('/demo/events/evt-wed-4?area=budget&vendor=v4');
    expect(rows.getByRole('heading', { name: 'Quotes not wholly in one category' })).toBeDefined();
    expect(rows.getAllByText('Planned only').length).toBeGreaterThan(0);
    expect(rows.getByText('Nothing planned')).toBeDefined();
    expect(rows.getByRole('button', { name: 'Open the budget' })).toBeDefined();
  });

  it('keeps the range and per head without vendors, with no table', SLOW, async () => {
    await open('state=costs_without_vendors');

    const rows = within(card());
    expect(rows.getByText('Per head, settled')).toBeDefined();
    expect(rows.queryByText('Committed')).toBeNull();
    expect(rows.queryByRole('link')).toBeNull();
  });

  it('says No costs yet, with no range and no £0', SLOW, async () => {
    await open('state=costs_empty');

    const rows = within(card());
    expect(rows.getByText('No costs yet')).toBeDefined();
    expect(card().textContent).not.toContain('£');
  });

  it('says attendance was not recorded after the event', SLOW, async () => {
    await open('state=costs_unrecorded');

    expect(
      within(card()).getByText(
        'Attendance was not recorded, so there is no cost per head of those who came.',
      ),
    ).toBeDefined();
  });

  it('keeps the coming panel without budget.read, with no card', SLOW, async () => {
    await open('state=costs&as=kemi');

    expect(screen.getByText('Reports for this event are coming.')).toBeDefined();
    expect(screen.queryByRole('region', { name: 'What it costs' })).toBeNull();
    expect(document.body.textContent).not.toContain('£');
  });
});
