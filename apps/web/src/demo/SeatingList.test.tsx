import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const AT = '/demo/events/evt-wed-4/seating';

async function seating(state: string) {
  cleanup();
  render(
    <RouterProvider
      router={createMemoryRouter(routes, { initialEntries: [`${AT}?state=${state}`] })}
    />,
  );
  await screen.findByRole('heading', { level: 1, name: 'Seating' }, WAIT);
}

function seat(n: number): HTMLElement {
  const found = screen
    .getAllByRole('row')
    .find((row) => row.textContent?.startsWith(`Seat ${n}`) === true);

  expect(found).toBeDefined();
  return found!;
}

function table(name: string): HTMLElement {
  const found = screen
    .getAllByRole('row')
    .find((row) => row.querySelector('th')?.textContent?.startsWith(name) === true);

  expect(found).toBeDefined();
  return found!;
}

async function focusOnUndo() {
  await waitFor(() => expect(document.activeElement?.textContent).toBe('Undo'));
}

beforeEach(() => {
  __setConfig({ ...tested, environment: 'development' });
  resetSample();
});

describe('the List moves, swaps and unseats a seated guest (sc-108939)', () => {
  it('picks a guest from their chair and moves them to another row', SLOW, async () => {
    await seating('listSeated');
    const tola = within(seat(1)).getByRole('button', { name: 'Tola Bakare' });

    fireEvent.click(tola);
    expect(screen.getByText('Now pick a table for Tola Bakare.')).toBeDefined();
    expect(
      within(seat(1)).getByRole('button', { name: 'Tola Bakare' }).getAttribute('aria-pressed'),
    ).toBe('true');
    expect(within(table('Table 7')).queryByRole('button', { name: 'Seat here' })).toBeNull();
    fireEvent.click(within(table('Table 10')).getByRole('button', { name: 'Seat here' }));
    expect(await screen.findByText('Tola Bakare is at Table 10.')).toBeDefined();
    expect(within(seat(2)).getByText('Femi Bakare')).toBeDefined();
    await focusOnUndo();
  });

  it('moves a picked guest to another chair at their own row', SLOW, async () => {
    await seating('listMoving');
    fireEvent.click(within(seat(9)).getByRole('button', { name: 'Seat here' }));
    expect(await screen.findByText('Tola Bakare is at Table 7.')).toBeDefined();
    expect(within(seat(9)).getByText('Tola Bakare')).toBeDefined();
    expect(within(seat(1)).getByText('Empty')).toBeDefined();
    await focusOnUndo();
  });

  it('swaps two seated guests', SLOW, async () => {
    await seating('listMoving');
    expect(within(seat(1)).queryByRole('button', { name: /^Swap with/u })).toBeNull();
    fireEvent.click(within(seat(2)).getByRole('button', { name: 'Swap with Femi Bakare' }));
    expect(await screen.findByText('Tola Bakare is at Table 7.')).toBeDefined();
    expect(within(seat(1)).getByText('Femi Bakare')).toBeDefined();
    expect(within(seat(2)).getByText('Tola Bakare')).toBeDefined();
    await focusOnUndo();
  });

  it(
    'swaps a guest from Without a seat into a taken chair, and Cancel drops the pick',
    SLOW,
    async () => {
      await seating('listSwap');
      fireEvent.click(within(seat(2)).getByRole('button', { name: 'Swap with Femi Bakare' }));
      expect(await screen.findByText('Lucía Ortega is at Table 7.')).toBeDefined();
      expect(within(seat(2)).getByText('Lucía Ortega')).toBeDefined();
      await focusOnUndo();

      await seating('listSwap');
      fireEvent.click(within(seat(3)).getByRole('button', { name: 'Cancel' }));
      expect(within(seat(3)).queryByRole('button', { name: /^Swap with/u })).toBeNull();
      expect(within(seat(3)).getByRole('button', { name: 'Ronke Bakare' })).toBeDefined();
    },
  );

  it('unseats one Taken chair, keeping the rest, and Undo puts them back', SLOW, async () => {
    await seating('listSeated');
    fireEvent.click(within(seat(2)).getByRole('button', { name: 'Unseat' }));
    expect(await screen.findByText('Femi Bakare no longer has a seat.')).toBeDefined();
    expect(within(seat(2)).getByText('Empty')).toBeDefined();
    expect(within(seat(1)).getByText('Tola Bakare')).toBeDefined();
    expect(within(seat(3)).getByText('Ronke Bakare')).toBeDefined();
    await focusOnUndo();
    fireEvent.click(screen.getByRole('button', { name: 'Undo', description: '' }));
    await waitFor(() => expect(within(seat(2)).getByText('Femi Bakare')).toBeDefined());
  });

  it('neither picks nor unseats a chair held for a companion', SLOW, async () => {
    await seating('listSeated');
    expect(within(seat(8)).getByText('Held for a companion')).toBeDefined();
    expect(within(seat(8)).queryByRole('button')).toBeNull();

    await seating('listMoving');
    expect(within(seat(8)).getByText('Held for a companion')).toBeDefined();
    expect(within(seat(8)).queryByRole('button')).toBeNull();
  });

  it(
    'refuses Undo once the chair has been taken since, with focus on the refusal',
    SLOW,
    async () => {
      await seating('listUndoRefused');
      fireEvent.click(screen.getByRole('button', { name: 'Undo', description: '' }));
      const refused = await screen.findByText('These seats changed since. Nothing was undone.');

      await waitFor(() => expect(document.activeElement).toBe(refused));
    },
  );

  it('empties a row with Unseat everyone, its Held chair too', SLOW, async () => {
    await seating('listSeated');
    fireEvent.click(screen.getByRole('button', { name: 'Unseat everyone' }));
    expect(await screen.findByText('Table 7 is empty now.')).toBeDefined();
    expect(within(seat(8)).getByText('Empty')).toBeDefined();
    expect(screen.queryByText('Held for a companion')).toBeNull();
    await focusOnUndo();
    expect(screen.queryByRole('button', { name: 'Unseat everyone' })).toBeNull();
  });

  it('moves a row, its Held chair too, offering only rows with room', SLOW, async () => {
    await seating('listSeated');
    fireEvent.click(screen.getByRole('button', { name: 'Move everyone to…' }));
    const dialog = screen.getByRole('dialog', { name: /^Table 7/u });

    expect(within(dialog).queryByRole('button', { name: /^Table 1\b/u })).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: /^Table 10/u }));
    expect(await screen.findByText('8 guests moved to Table 10.')).toBeDefined();
    expect(within(table('Table 7')).getByText('0 of 10')).toBeDefined();
    expect(within(seat(8)).getByText('Empty')).toBeDefined();
    expect(within(table('Table 10')).getByText('8 of 10')).toBeDefined();
    await focusOnUndo();
  });

  it('puts focus on Undo after Seat here from Without a seat', SLOW, async () => {
    await seating('listOpen');
    fireEvent.click(within(seat(10)).getByRole('button', { name: 'Seat here' }));
    await screen.findByText(/^Kwame Mensah and 1 guest are at Table 8/u);
    await focusOnUndo();
  });

  it('shows a Can view member none of these actions', SLOW, async () => {
    await seating('listReadOnly');
    expect(within(seat(1)).getByText('Tola Bakare').tagName).not.toBe('BUTTON');
    expect(screen.queryByRole('button', { name: 'Unseat' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Unseat everyone' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Move everyone to…' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Swap with/u })).toBeNull();
  });
});
