import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };

function open(state: string) {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/demo/events/evt-wed-4?state=${state}`],
  });
  render(<RouterProvider router={router} />);
}

async function address(): Promise<HTMLInputElement> {
  return (await screen.findByRole(
    'combobox',
    { name: /Address|Adresse/ },
    WAIT,
  )) as HTMLInputElement;
}

function logo() {
  return screen.queryByRole('img', { name: 'Google Maps' });
}

describe('Address suggestions credit Google Maps (sc-141232)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
  });
  afterEach(cleanup);

  it('ends the list with Google’s logo, outside the listbox, at 18 px', SLOW, async () => {
    open('venueSuggestions');
    await address();
    const list = await screen.findByRole('listbox', {}, WAIT);
    await waitFor(() => expect(logo()).not.toBeNull(), WAIT);
    const shown = logo();

    expect(within(list).getAllByRole('option')).toHaveLength(3);
    expect(list.contains(shown)).toBe(false);
    expect(list.parentElement?.contains(shown)).toBe(true);
    expect(shown?.getAttribute('height')).toBe('18');
    expect(shown?.getAttribute('width')).toBe('98');
    expect(shown?.getAttribute('translate')).toBe('no');
    expect(screen.getByText(/^3 suggestions/).getAttribute('role')).toBe('status');
  });

  it('carries no link and no words beside the logo', SLOW, async () => {
    open('venueSuggestions');
    await address();
    await screen.findByRole('listbox', {}, WAIT);
    await waitFor(() => expect(logo()).not.toBeNull(), WAIT);

    const credit = logo()?.parentElement;

    expect(credit?.querySelectorAll('a')).toHaveLength(0);
    expect(credit?.textContent).toBe('');
  });

  it('keeps the logo with one suggestion', SLOW, async () => {
    open('venueOne');
    await address();

    expect(
      within(await screen.findByRole('listbox', {}, WAIT)).getAllByRole('option'),
    ).toHaveLength(1);
    await waitFor(() => expect(logo()).not.toBeNull(), WAIT);
  });

  it.each(['venueShort', 'venueNoMatch', 'venueDown'])(
    'shows no logo in %s',
    SLOW,
    async (state) => {
      open(state);
      await address();

      expect(screen.queryByRole('listbox')).toBeNull();
      expect(logo()).toBeNull();
    },
  );

  it('names the logo Google Maps in French too', SLOW, async () => {
    open('venueFrench');
    await address();

    await waitFor(() => expect(logo()).not.toBeNull(), WAIT);
    expect(logo()?.getAttribute('alt')).toBe('Google Maps');
  });

  it('opens and picks nothing when the logo is pressed', SLOW, async () => {
    open('venueSuggestions');
    const field = await address();
    await waitFor(() => expect(logo()).not.toBeNull(), WAIT);
    const shown = logo();
    if (shown == null) throw new Error('no logo');
    field.focus();

    const press = fireEvent.pointerDown(shown);
    fireEvent.click(shown);

    expect(press).toBe(false);
    expect(field.value).toBe('Savoy Pl');
    expect(screen.queryByRole('listbox')).not.toBeNull();
  });

  it(
    'never makes the logo the active option: the arrows stop at the last suggestion',
    SLOW,
    async () => {
      open('venueSuggestions');
      const field = await address();
      await screen.findByRole('listbox', {}, WAIT);

      for (let press = 0; press < 5; press += 1) fireEvent.keyDown(field, { key: 'ArrowDown' });
      const active = field.getAttribute('aria-activedescendant');

      expect(active).not.toBeNull();
      expect(document.getElementById(active ?? '')?.getAttribute('role')).toBe('option');
    },
  );

  it('closes the list and the logo on Escape in Address', SLOW, async () => {
    open('venueSuggestions');
    const field = await address();
    await screen.findByRole('listbox', {}, WAIT);

    fireEvent.keyDown(field, { key: 'Escape' });

    await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
    expect(logo()).toBeNull();
  });
});
