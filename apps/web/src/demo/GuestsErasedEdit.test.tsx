import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };

async function edit(state: string) {
  const router = createMemoryRouter(routes, { initialEntries: [`/demo/guests?state=${state}`] });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: 'Guests' }, WAIT);

  return screen.getByRole('spinbutton', { name: 'Places for companions' }) as HTMLInputElement;
}

beforeEach(() => {
  cleanup();
  __setConfig({ ...tested, environment: 'development' });
  resetSample();
});

describe('Edit counts an erased companion as an unnamed place (sc-185659)', () => {
  it('reads 1 of 3 named, and 1 of 4 with a blank place added', SLOW, async () => {
    const places = await edit('erasedPlacesEdit');

    expect(places.value).toBe('3');
    expect(screen.getByText('1 of 3 named')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'More places' }));

    expect(places.value).toBe('4');
    expect(screen.getByText('1 of 4 named')).toBeDefined();
  });

  it('keeps the erased place read-only and empty, labelled Erased guest', SLOW, async () => {
    await edit('erasedPlacesEdit');

    const erased = screen.getByPlaceholderText('Erased guest') as HTMLInputElement;

    expect(erased.readOnly).toBe(true);
    expect(erased.value).toBe('');
    expect(screen.getByText('1 of 3 named')).toBeDefined();

    fireEvent.change(erased, { target: { value: 'Ada' } });

    expect(erased.value).toBe('');
    expect(screen.getByText('1 of 3 named')).toBeDefined();
  });

  it('numbers a new blank place past the erased one as the details do', SLOW, async () => {
    await edit('erasedPlacesEdit');
    fireEvent.click(screen.getByRole('button', { name: 'More places' }));

    expect(screen.getByPlaceholderText('Guest of Tariq Hassan · 2')).toBeDefined();
    expect(screen.queryByPlaceholderText('Guest of Tariq Hassan · 3')).toBeNull();
    expect(screen.getByRole('button', { name: 'Remove Tariq Hassan’s guest · 2' })).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: /^Save/u }));

    expect(await screen.findByText('Guest of Tariq Hassan · 2', {}, WAIT)).toBeDefined();
    expect(screen.queryByText(/Guest of Tariq Hassan · 3/u)).toBeNull();
  });

  it('reads 2 of 3 named while the erasure is only asked for', SLOW, async () => {
    const places = await edit('erasurePendingEdit');

    expect(places.value).toBe('3');
    expect(screen.getByText('2 of 3 named')).toBeDefined();
  });
});
