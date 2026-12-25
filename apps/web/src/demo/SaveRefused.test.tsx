import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const tested = config();
const SLOW = { timeout: 20000 };
const EVENT = '/demo/events/evt-wed-4';
const REFUSED = 'Not saved. This event’s staff details were erased.';

beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
afterEach(() => __setConfig(tested));

async function open(path: string) {
  render(
    <RouterProvider router={createMemoryRouter(routes, { initialEntries: [`${EVENT}${path}`] })} />,
  );
  await screen.findByRole('heading', { level: 1 }, { timeout: 8000 });
}

const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const words = () => screen.getByRole('main').textContent ?? '';

function refusedIn(form: HTMLElement) {
  const alert = within(form).getByRole('alert');
  expect(alert.textContent).toBe(REFUSED);
  expect(document.activeElement).toBe(alert);
  expect(form.querySelectorAll('input, select, textarea')).toHaveLength(0);
  const names = within(form)
    .getAllByRole('button')
    .map((one) => one.getAttribute('aria-label') ?? one.textContent);
  expect(new Set(names)).toEqual(new Set(['Close']));
}

/** Nothing outside the refusal opens another form, so it can't be left on a row nobody saved. */
function onlyClose(openers: string) {
  const live = [...document.querySelectorAll<HTMLButtonElement>(openers)].filter(
    (one) => !one.disabled,
  );
  expect(live.map((one) => one.getAttribute('aria-label') ?? one.textContent)).toEqual([]);
}

const closeIn = (form: HTMLElement) =>
  fireEvent.click(within(form).getAllByRole('button', { name: 'Close' }).at(-1) as HTMLElement);

describe('a staffing save from a page left open across the erasure (sc-210538)', () => {
  it('Schedule refuses the owner and the title, then edits the title alone', SLOW, async () => {
    await open('/schedule?state=ownersErasedStale');
    press('Save item');

    const form = screen.getByRole('complementary', { name: 'Edit item' });
    refusedIn(form);
    expect(form.textContent).not.toContain('Bisi Adeleke');
    onlyClose('.ro-top button, .ro-tables table button');
    closeIn(form);

    const title = screen.getByRole('heading', { level: 1 });
    await waitFor(() => expect(document.activeElement).toBe(title));
    expect(words()).not.toContain('Speeches and toasts');
    expect(screen.queryByRole('columnheader', { name: 'Owner' })).toBeNull();

    fireEvent.click(document.getElementById('ro-open-speeches') as HTMLElement);
    expect(screen.queryByLabelText(/^Owner/)).toBeNull();
    fireEvent.change(document.getElementById('ro-title') as HTMLElement, {
      target: { value: 'Toasts' },
    });
    press('Save item');
    expect(document.getElementById('ro-open-speeches')?.textContent).toContain('Toasts');
  });

  it(
    'Schedule still checks the form first, and saves an item that names nobody',
    SLOW,
    async () => {
      await open('/schedule?state=ownersErasedStale');
      fireEvent.change(document.getElementById('ro-title') as HTMLElement, {
        target: { value: '' },
      });
      press('Save item');
      expect(words()).not.toContain(REFUSED);

      fireEvent.change(document.getElementById('ro-title') as HTMLElement, {
        target: { value: 'Toasts' },
      });
      fireEvent.change(document.getElementById('ro-owner') as HTMLElement, {
        target: { value: '' },
      });
      press('Save item');
      expect(words()).not.toContain(REFUSED);
      expect(document.getElementById('ro-open-speeches')?.textContent).toContain('Toasts');
      expect(screen.queryByRole('columnheader', { name: 'Owner' })).toBeNull();
    },
  );

  it.each(['Save rate', 'Remove the rate'])(
    'Staff rates refuses %s on a job, and shows the pay erased',
    SLOW,
    async (action) => {
      await open('?area=budget&state=staff_rates_erased_stale');
      press(action);

      const form = document.querySelector<HTMLElement>('[data-srt="job:waiter"]') as HTMLElement;
      refusedIn(form);
      expect(form.textContent).not.toMatch(/£|Julien/);
      onlyClose('main [data-srt]:not([data-srt="job:waiter"]) button, .srt-next button');
      closeIn(form);

      const heading = await screen.findByRole('heading', { name: 'Staff pay was erased' });
      await waitFor(() => expect(document.activeElement).toBe(heading));
      expect(words()).not.toMatch(/£|Kunle/);
    },
  );

  it('Staff rates names nobody once a person’s own rate is refused', SLOW, async () => {
    await open('?area=budget&state=staff_rates_erased_stale');
    press('Cancel');
    fireEvent.click(
      document.querySelector('[data-srt="own:kunle:waiter"] button') as HTMLButtonElement,
    );
    press('Save rate');

    const form = document.querySelector<HTMLElement>('[data-srt="own:kunle:waiter"]');
    refusedIn(form as HTMLElement);
    expect(form?.textContent).not.toMatch(/£|Kunle/);
    onlyClose('main [data-srt]:not([data-srt="own:kunle:waiter"]) button, .srt-next button');
  });

  it('Add a person is refused, and Close shows the roster erased', SLOW, async () => {
    await open('/staff/roster?state=staffErasedStale');
    const add = screen.getByRole('complementary', { name: 'Add a person' });
    await act(async () => {
      fireEvent.click(within(add).getAllByRole('button').at(-1) as HTMLElement);
    });

    const form = screen.getByRole('complementary', { name: 'Add a person' });
    refusedIn(form);
    expect(words()).not.toContain('Funmi Bakare');
    onlyClose('.mn-list button');
    closeIn(form);

    const heading = await screen.findByRole('heading', { name: 'Staff details were erased' });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    expect(words()).not.toMatch(/Kunle|Funmi/);
  });

  it.each([
    ['/schedule?state=editing', 'Save item'],
    ['?area=budget&state=staff_rates_change', 'Save rate'],
  ])('%s still saves', SLOW, async (path, action) => {
    await open(path);
    press(action);

    expect(words()).not.toContain(REFUSED);
    expect(screen.queryByRole('button', { name: action })).toBeNull();
  });
});
