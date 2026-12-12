import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { startSwitcher } from './switcher.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const LINE = 'Soirely isn’t available in Nigeria.';

let fetching: ReturnType<typeof vi.spyOn>;

function open(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);

  return router;
}

function shownLine(): HTMLElement | null {
  return screen.queryByText(LINE);
}

beforeEach(() => {
  __setConfig({ ...tested, environment: 'development' });
  Element.prototype.scrollIntoView = vi.fn();
  resetSample();
  startSwitcher(null);
  fetching = vi.spyOn(globalThis, 'fetch');
});

afterEach(() => {
  cleanup();
  expect(fetching).not.toHaveBeenCalled();
  fetching.mockRestore();
  __setConfig(tested);
});

describe('A few details refuses Nigeria (sc-150613)', () => {
  async function details(path: string) {
    const router = open(path);
    await screen.findByRole('heading', { level: 1, name: 'A few details' }, WAIT);

    return router;
  }

  it(
    'opens on Nigeria in an English (Nigeria) browser with the line, not announced',
    SLOW,
    async () => {
      await details('/demo/create-account?page=details&state=country-not-available');
      const country = screen.getByLabelText('Country') as HTMLSelectElement;

      expect(country.value).toBe('NG');
      expect(country.getAttribute('aria-invalid')).toBe('true');
      expect(country.getAttribute('aria-describedby')).toBe('country-line');
      expect(shownLine()?.getAttribute('role')).toBeNull();
      expect((screen.getByLabelText('Code') as HTMLSelectElement).value).toBe('NG');
    },
  );

  it('shows the line at once on choosing Nigeria, and takes it away on another', SLOW, async () => {
    await details('/demo/create-account?page=details');
    const country = screen.getByLabelText('Country');

    expect(shownLine()).toBeNull();
    fireEvent.change(country, { target: { value: 'NG' } });
    expect(screen.getByRole('alert').textContent).toBe(LINE);
    fireEvent.change(country, { target: { value: 'GB' } });
    expect(shownLine()).toBeNull();
    expect(country.getAttribute('aria-invalid')).toBe('false');
  });

  it('saves nothing with Nigeria, keeps the page filled and focuses Country', SLOW, async () => {
    const router = await details(
      '/demo/create-account?page=details&state=country-not-available-saved',
    );
    const country = screen.getByLabelText('Country');

    await waitFor(() => expect(document.activeElement).toBe(country));
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));

    expect(document.activeElement).toBe(country);
    expect(shownLine()).not.toBeNull();
    expect((screen.getByLabelText('Organisation name') as HTMLInputElement).value).toBe(
      'Ire Events',
    );
    expect(router.state.location.search).toContain('country-not-available-saved');
  });

  it('shows no Country and no line once an invitation is accepted', SLOW, async () => {
    await details('/demo/ways-in?page=details&state=accepted');

    expect(screen.queryByLabelText('Country')).toBeNull();
    expect(shownLine()).toBeNull();
  });
});

describe('General refuses a change to Nigeria (sc-150613)', () => {
  async function general(path: string): Promise<HTMLElement> {
    open(path);

    return screen.findByRole('dialog', { name: 'Organisation details' }, WAIT);
  }

  it('shows the line under Country when the country changes to Nigeria', SLOW, async () => {
    const dialog = await general('/demo/settings/general?state=countryNotAvailable');
    const row = within(dialog).getByRole('button', { name: 'Country, Nigeria' });

    expect(row.getAttribute('aria-describedby')).toBe('country-not-available');
    expect(within(dialog).getByText(LINE)).toBeDefined();
  });

  it('sends nothing on Save and puts focus on the Country row', SLOW, async () => {
    const dialog = await general('/demo/settings/general?state=countryNotAvailableSaved');
    const row = within(dialog).getByRole('button', { name: 'Country, Nigeria' });

    await waitFor(() => expect(document.activeElement).toBe(row));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));

    expect(document.activeElement).toBe(row);
    expect(within(dialog).queryByRole('button', { name: 'Saving…' })).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Organisation details' })).toBeDefined();
  });

  it('keeps an organisation already in Nigeria, with no line, and saves', SLOW, async () => {
    const dialog = await general('/demo/settings/general?state=countryKept');

    expect(within(dialog).getByRole('button', { name: 'Country, Nigeria' })).toBeDefined();
    expect(within(dialog).queryByText(LINE)).toBeNull();

    fireEvent.change(within(dialog).getByLabelText('Contact address'), {
      target: { value: 'events@ire.events' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));

    expect(await within(dialog).findByRole('button', { name: 'Saving…' })).toBeDefined();
  });
});
