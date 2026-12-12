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

  it(
    'opens with a blank organisation name, Nigeria and a short number: three lines at once',
    SLOW,
    async () => {
      await details('/demo/create-account?page=details&state=country-not-available-three');
      const organisation = screen.getByLabelText('Organisation name') as HTMLInputElement;

      await waitFor(() => expect(document.activeElement).toBe(organisation));
      expect(organisation.value).toBe('');
      expect(organisation.getAttribute('aria-invalid')).toBe('true');
      expect(screen.getByText('Add your organisation’s name to carry on.')).not.toBeNull();
      expect((screen.getByLabelText('Full name') as HTMLInputElement).value).not.toBe('');
      expect(screen.getByLabelText('Full name').getAttribute('aria-invalid')).not.toBe('true');
      expect(screen.getByLabelText('Country').getAttribute('aria-invalid')).toBe('true');
      expect(shownLine()).not.toBeNull();
      expect(screen.getByLabelText('Mobile number').getAttribute('aria-invalid')).toBe('true');
    },
  );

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

describe('Where is it based? refuses Nigeria at a desk (sc-150613)', () => {
  async function walk(state: string): Promise<HTMLElement> {
    open(`/demo/events?create=${state}`);

    return screen.findByRole('dialog', { name: 'Create an organisation' }, WAIT);
  }

  it('puts the line under Search countries, which it describes', SLOW, async () => {
    const panel = await walk('country-not-available');
    const search = within(panel).getByRole('searchbox', { name: 'Search countries' });
    const line = within(panel).getByRole('alert');

    expect(line.textContent).toBe(LINE);
    expect(search.getAttribute('aria-describedby')).toBe(line.id);
    expect(search.parentElement?.nextElementSibling).toBe(line);
    expect(within(panel).getByText('Nigerian Naira (NGN)', { selector: 'dd' })).toBeDefined();
  });

  it('stays on step 2 on Continue and puts focus on Search countries', SLOW, async () => {
    const panel = await walk('country-not-available');

    fireEvent.click(within(panel).getByRole('button', { name: 'Continue' }));

    expect(within(panel).getByRole('heading', { name: 'Where is it based?' })).toBeDefined();
    expect(document.activeElement).toBe(within(panel).getByRole('searchbox'));
    expect(screen.queryByRole('heading', { name: 'Ready to create it?' })).toBeNull();
  });

  it(
    'opens on Nigeria from an English (Nigeria) browser, the line not announced',
    SLOW,
    async () => {
      const panel = await walk('country-not-available-device');

      expect(within(panel).getByText(LINE).getAttribute('role')).toBeNull();
      expect(within(panel).queryByRole('alert')).toBeNull();
    },
  );

  it('takes the line away for another country and goes on to step 3', SLOW, async () => {
    const panel = await walk('country-not-available');

    const portugal = within(panel).getAllByRole('option', { name: /^Portugal/ })[0];
    if (portugal == null) throw new Error('No Portugal in the list');
    fireEvent.click(portugal);
    expect(within(panel).queryByText(LINE)).toBeNull();
    fireEvent.click(within(panel).getByRole('button', { name: 'Continue' }));

    expect(await screen.findByRole('heading', { name: 'Ready to create it?' }, WAIT)).toBeDefined();
  });

  it('opens on the question from an English (Nigeria) browser', SLOW, async () => {
    const panel = await walk('country-not-available-device');

    await waitFor(() =>
      expect(document.activeElement).toBe(
        within(panel).getByRole('heading', { name: 'Where is it based?' }),
      ),
    );
  });

  it('opens on a search for “nig”, the line under it and focus in it', SLOW, async () => {
    const panel = await walk('country-not-available-search');
    const search = within(panel).getByRole('searchbox') as HTMLInputElement;

    expect(search.value).toBe('nig');
    expect(within(panel).getByRole('alert').textContent).toBe(LINE);
    await waitFor(() => expect(document.activeElement).toBe(search));
  });

  it('comes back to this step with the line after Back, then Continue', SLOW, async () => {
    const panel = await walk('country-not-available');

    fireEvent.click(within(panel).getByRole('button', { name: 'Back' }));
    expect(within(panel).getByRole('heading', { name: 'What’s it called?' })).toBeDefined();
    fireEvent.click(within(panel).getByRole('button', { name: 'Continue' }));

    expect(within(panel).getByRole('heading', { name: 'Where is it based?' })).toBeDefined();
    expect(within(panel).getByText(LINE)).toBeDefined();
    expect(
      within(panel)
        .getAllByRole('option', { name: /^Nigeria/ })[0]
        ?.getAttribute('aria-selected'),
    ).toBe('true');
    fireEvent.click(within(panel).getByRole('button', { name: 'Continue' }));
    expect(screen.queryByRole('heading', { name: 'Ready to create it?' })).toBeNull();
  });

  it('comes back to this step, Nigeria in the list, on Back from step 3', SLOW, async () => {
    const panel = await walk('country-not-available');
    const portugal = within(panel).getAllByRole('option', { name: /^Portugal/ })[0];
    if (portugal == null) throw new Error('No Portugal in the list');
    fireEvent.click(portugal);
    fireEvent.click(within(panel).getByRole('button', { name: 'Continue' }));
    const ready = await screen.findByRole('dialog', { name: 'Create an organisation' }, WAIT);
    await within(ready).findByRole('heading', { name: 'Ready to create it?' }, WAIT);

    fireEvent.click(within(ready).getByRole('button', { name: 'Back' }));
    const again = await screen.findByRole('dialog', { name: 'Create an organisation' }, WAIT);
    const nigeria = within(again).getAllByRole('option', { name: /^Nigeria/ })[0];
    if (nigeria == null) throw new Error('No Nigeria in the list');
    fireEvent.click(nigeria);
    fireEvent.click(within(again).getByRole('button', { name: 'Continue' }));

    expect(within(again).getByText(LINE)).toBeDefined();
    expect(screen.queryByRole('heading', { name: 'Ready to create it?' })).toBeNull();
  });

  it('asks Discard before Cancel on step 3 throws the name away', SLOW, async () => {
    const panel = await walk('country-not-available');
    const portugal = within(panel).getAllByRole('option', { name: /^Portugal/ })[0];
    if (portugal == null) throw new Error('No Portugal in the list');
    fireEvent.click(portugal);
    fireEvent.click(within(panel).getByRole('button', { name: 'Continue' }));
    const ready = await screen.findByRole('dialog', { name: 'Create an organisation' }, WAIT);
    await within(ready).findByRole('heading', { name: 'Ready to create it?' }, WAIT);

    fireEvent.click(within(ready).getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByText('Discard this organisation?', {}, WAIT)).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));

    expect(screen.queryByText('Discard this organisation?')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Ready to create it?' })).toBeDefined();
  });

  it('comes back from an older app’s refusal with focus on Search countries', SLOW, async () => {
    const panel = await walk('country-not-available-refused');

    expect(within(panel).getByRole('alert').textContent).toBe(LINE);
    await waitFor(() => expect(document.activeElement).toBe(within(panel).getByRole('searchbox')));
  });
});
