import { fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const tested = config();
const FIRST_LOAD = { timeout: 15000 };

async function open(state: string) {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/demo/support/billing?state=${state}`],
  });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: 'Billing' }, FIRST_LOAD);
}

function overrides() {
  const card = screen.getByRole('heading', { level: 2, name: 'Overrides' }).closest('section');
  if (card == null) throw new Error('no Overrides card');

  return within(card);
}

describe('Overrides on Billing in the support console (sc-147454)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));

  it('lists the active overrides, then the ended ones newest first', async () => {
    await open('overrides');

    const card = overrides();
    expect(
      card.getByText(/Plan’s value 2 · New value 4 · Ends 18 Dec 2026, 23:59 UTC/u),
    ).toBeDefined();
    expect(card.getByText(/By Ada Okafor · Reason: Two weddings/u)).toBeDefined();
    expect(card.getByText(/Ended by Ana Lima · 9 Dec 2026, 14:20 UTC · Reason:/u)).toBeDefined();
    expect(card.getByText('On its date · 30 Nov 2026, 23:59 UTC')).toBeDefined();
    const names = card.getAllByRole('heading', { level: 3 }).map((one) => one.textContent);
    expect(names).toEqual(['Active', 'Ended']);
    expect(card.getAllByRole('button', { name: /^End now:/u })).toHaveLength(2);
  });

  it('refuses a blank Add override under each field and sends nothing', async () => {
    await open('overrides');

    fireEvent.click(overrides().getByRole('button', { name: 'Add override…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add override' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }));
    for (const line of [
      'Pick what to override.',
      'Enter the new value.',
      'Enter the date it ends.',
      'Enter the reason.',
    ]) {
      expect(within(dialog).getByText(line)).toBeDefined();
    }
    expect(screen.getByRole('dialog', { name: 'Add override' })).toBeDefined();
  });

  it('adds an override to the top of Active and names Soirely support in the Audit log', async () => {
    await open('overrideAdd');

    const dialog = await screen.findByRole('dialog', { name: 'Add override' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    const card = overrides();
    expect(card.getByText('Override added. It applies within a minute.')).toBeDefined();
    expect(
      card.getByText(/Plan’s value 2,500 · New value 4,000 · Ends 24 Dec 2026/u),
    ).toBeDefined();
    expect(
      card.getByText(/Added an override of Emails each month · Soirely support/u),
    ).toBeDefined();
  });

  it('refuses a second override of one thing', async () => {
    await open('overrideTaken');

    const dialog = await screen.findByRole('dialog', { name: 'Add override' });
    expect(within(dialog).getByText('End the active override first.')).toBeDefined();
  });

  it('offers only what the plan can lift, and a feature only On', async () => {
    await open('overrideBlank');

    const dialog = await screen.findByRole('dialog', { name: 'Add override' });
    const what = within(dialog).getByLabelText('What');
    expect(within(what).queryByRole('option', { name: 'Audit log' })).not.toBeNull();
    expect(within(what).queryByRole('option', { name: 'Seating' })).toBeNull();
    expect(within(what).queryByRole('option', { name: 'Guest data deletion' })).toBeNull();
    fireEvent.change(what, { target: { value: 'feature:audit_log' } });
    expect(within(dialog).queryByRole('radio')).toBeNull();
    const value = within(dialog).getByRole('group', { name: 'New value' });
    expect(within(value).getByText('On')).toBeDefined();
    expect(within(dialog).queryByText('Enter the new value.')).toBeNull();
  });

  it('refuses a limit not more than the plan’s value', async () => {
    await open('overrideInvalid');

    const dialog = await screen.findByRole('dialog', { name: 'Add override' });
    expect(within(dialog).getByText('Enter more than the plan’s 2,500.')).toBeDefined();
  });

  it('ends an override only with a reason, and moves it under Ended', async () => {
    await open('overrideEnd');

    const ask = await screen.findByRole('alertdialog', {
      name: 'End the Live events override now?',
    });
    fireEvent.click(within(ask).getByRole('button', { name: 'End it now' }));
    expect(within(ask).getByText('Enter the reason.')).toBeDefined();
    fireEvent.change(within(ask).getByLabelText('Reason'), {
      target: { value: 'Customer is on Enterprise now' },
    });
    fireEvent.click(within(ask).getByRole('button', { name: 'End it now' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    const card = overrides();
    expect(card.getAllByRole('button', { name: /^End now:/u })).toHaveLength(1);
    expect(
      card.getByText(
        'Ended by Ana Lima · 11 Dec 2026, 10:42 UTC · Reason: Customer is on Enterprise now',
      ),
    ).toBeDefined();
  });

  it('gives staff without billing the web’s not-found page', async () => {
    const router = createMemoryRouter(routes, {
      initialEntries: ['/demo/support/billing?state=overrideNoBilling'],
    });
    render(<RouterProvider router={router} />);
    await screen.findByRole('heading', { level: 1 }, FIRST_LOAD);

    expect(screen.queryByText('Soirely Support')).toBeNull();
  });
});
