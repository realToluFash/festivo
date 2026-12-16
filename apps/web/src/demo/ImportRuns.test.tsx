import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const tested = config();
const FIRST_LOAD = { timeout: 15000 };

async function opened(state: string) {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/demo/guests/import?state=${state}`],
  });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1 }, FIRST_LOAD);
}

function runOf(file: string): HTMLElement {
  const row = screen.getByRole('heading', { level: 3, name: new RegExp(file, 'u') }).closest('li');
  if (row == null) throw new Error(file);

  return row;
}

describe('Imports so far and reversing an import, in the web’s demo (sc-3783)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
  afterEach(() => vi.useRealTimers());

  it('carries sc-3982’s Assistant on the top with ?assistant=, and opens its panel', async () => {
    await opened('runs&assistant=closed');
    const button = screen.getByRole('button', { name: 'Assistant' });

    expect(button.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(button);
    expect(screen.getByRole('complementary', { name: 'Assistant' })).toBeDefined();
    expect(screen.getByRole('heading', { level: 2, name: 'Imports so far' })).toBeDefined();
  });

  it('shows no Assistant without ?assistant=', async () => {
    await opened('runs');

    expect(screen.queryByRole('button', { name: 'Assistant' })).toBeNull();
  });

  it('shows no Imports so far with no runs', async () => {
    await opened('file');

    expect(screen.queryByRole('heading', { name: 'Imports so far' })).toBeNull();
  });

  it('lists every run, a button only on the reversible ones', async () => {
    await opened('runs');

    expect(screen.getByRole('heading', { level: 2, name: 'Imports so far' })).toBeDefined();
    expect(screen.getAllByRole('button', { name: 'Reverse this import' })).toHaveLength(3);
    expect(within(runOf('Work friends')).getByText('Run by a former member')).toBeDefined();
    expect(within(runOf('first go')).queryByRole('button')).toBeNull();
    expect(within(runOf('first go')).getByText(/more than 30 days ago/u)).toBeDefined();
    expect(within(runOf('Plus-ones')).getByText(/Nothing from it is left/u)).toBeDefined();
    expect(within(runOf('Friends v2')).getByText(/Reversed .* 20 guests removed/u)).toBeDefined();
    expect(within(runOf('Friends v2')).getByText(/by a former member: 20 guests/u)).toBeDefined();
  });

  it('opens the dialog on Keep, and Escape closes it with nothing changed', async () => {
    await opened('runs');
    fireEvent.click(within(runOf('Adaeze family')).getByRole('button'));
    const dialog = screen.getByRole('alertdialog');

    expect(within(dialog).getByText(/exactly the 59 guests this run created/u)).toBeDefined();
    expect(within(dialog).queryByText(/have arrived/u)).toBeNull();
    expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Keep' }));
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Reverse this import' })).toHaveLength(3);
  });

  it('reverses, keeps the arrived, and Undo makes it reversible again', async () => {
    await opened('runsReverseArrived');
    const dialog = screen.getByRole('alertdialog');

    expect(
      within(dialog).getByText('2 from this run have arrived and stay on the list.'),
    ).toBeDefined();
    vi.useFakeTimers();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reverse it' }));
    act(() => {
      vi.advanceTimersByTime(1000);
    });

    expect(screen.getByText(/Import reversed: 10 guests removed\. 2 kept/u)).toBeDefined();
    expect(within(runOf('Tunde’s side')).queryByRole('button')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    act(() => {
      vi.advanceTimersByTime(0);
    });

    const again = within(runOf('Tunde’s side')).getByRole('button', {
      name: 'Reverse this import',
    });
    expect(document.activeElement).toBe(again);
    expect(
      screen.getByText('Reverse undone. 10 guests are back, with their replies and seats.'),
    ).toBeDefined();
  });

  it('says a 409 above the list, and nothing was removed', async () => {
    await opened('runsAlreadyReversed');
    const alert = screen.getByRole('alert');

    expect(within(alert).getByText('This import was reversed already')).toBeDefined();
    expect(within(alert).getByText(/Nothing else was removed/u)).toBeDefined();
    expect(within(runOf('Adaeze family')).getByText(/by Tunde Bakare: 59 guests/u)).toBeDefined();
  });

  it('after the event starts, has no button on any run', async () => {
    await opened('runsNotReversible');

    expect(screen.queryAllByRole('button', { name: 'Reverse this import' })).toHaveLength(0);
    expect(within(screen.getByRole('alert')).getByText(/Nothing was removed/u)).toBeDefined();
  });
});
