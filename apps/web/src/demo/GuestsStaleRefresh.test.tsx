import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const LOADING = 'Not saved. Loading the latest version of this guest.';
const FAILED = 'Not saved, and the latest version of this guest did not load.';
const ERASED = 'Not saved. A companion was erased while you were editing.';
const CONFLICT = 'Someone else changed this guest. Here is their version.';
const WAITING = 'Places for companions show again once the latest version loads.';

function column(): HTMLElement {
  return screen.getByRole('main').querySelector<HTMLElement>('.gs-column') as HTMLElement;
}

function field(name: RegExp): HTMLInputElement {
  return within(column()).getByRole('textbox', { name }) as HTMLInputElement;
}

function save(): HTMLButtonElement {
  return within(column()).getByRole('button', { name: /^Save$|^Saving/u }) as HTMLButtonElement;
}

function placesHidden(): void {
  expect(screen.getByText(WAITING)).toBeDefined();
  expect(within(column()).queryByText('Places for companions')).toBeNull();
  expect(screen.queryByText(/of 3 named/u)).toBeNull();
  expect(screen.queryByDisplayValue('Amira N. Hassan')).toBeNull();
  expect(screen.queryByDisplayValue('Bilal O. Hassan')).toBeNull();
  expect(within(column()).queryByRole('button', { name: 'Keep mine' })).toBeNull();
  expect(field(/^Full name/u).value).toBe('Tariq A. Hassan');
}

async function edit(state: string) {
  const router = createMemoryRouter(routes, { initialEntries: [`/demo/guests?state=${state}`] });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: 'Guests' }, WAIT);
}

beforeEach(() => {
  cleanup();
  __setConfig({ ...tested, environment: 'development' });
  resetSample();
});

describe('Edit refreshes after a 412 before saying why (sc-191694)', () => {
  it(
    'holds the draft, hides the places and says nothing of erasure until the read lands',
    SLOW,
    async () => {
      await edit('staleErased');

      fireEvent.click(save());
      const status = (await screen.findByText(LOADING, {}, WAIT)).closest('.gs-amber');
      expect(status?.getAttribute('role')).toBe('status');
      expect(column().textContent).not.toContain('erased');
      placesHidden();
      await waitFor(() => expect(document.activeElement?.textContent).toContain(LOADING), WAIT);
      placesHidden();

      expect(await screen.findByText(ERASED, {}, WAIT)).toBeDefined();
      expect(screen.getByText('1 of 3 named')).toBeDefined();
      expect((screen.getByPlaceholderText('Erased guest') as HTMLInputElement).readOnly).toBe(true);
      expect(screen.queryByDisplayValue('Bilal O. Hassan')).toBeNull();
      expect(screen.getByDisplayValue('Amira N. Hassan')).toBeDefined();
    },
  );

  it('holds the refresh there when the demo opens on it', SLOW, async () => {
    await edit('staleRefreshing');

    expect(screen.getByText(LOADING)).toBeDefined();
    placesHidden();
    fireEvent.click(save());
    expect(save().getAttribute('aria-busy')).toBeNull();
  });

  it('fails the read, retries, fails again, then recovers from the erasure', SLOW, async () => {
    await edit('staleFailed');

    expect(screen.getByRole('alert').textContent).toContain(FAILED);
    placesHidden();

    fireEvent.click(within(column()).getByRole('button', { name: 'Try again' }));
    expect(screen.getByText(LOADING)).toBeDefined();
    placesHidden();

    expect(await screen.findByText(FAILED, {}, WAIT)).toBeDefined();
    fireEvent.click(within(column()).getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText(ERASED, {}, WAIT)).toBeDefined();
    expect(screen.getByText('1 of 3 named')).toBeDefined();
  });

  it('retries into an ordinary conflict when nobody was erased', SLOW, async () => {
    await edit('staleFailedOrdinary');

    fireEvent.click(within(column()).getByRole('button', { name: 'Try again' }));

    const asked = await screen.findByText(CONFLICT, {}, WAIT);
    expect(asked).toBeDefined();
    expect(screen.getByText('2 of 3 named')).toBeDefined();
  });

  it.each([
    ['Use theirs', 'Tariq Al-Hassan', 'Amira Hassan-Ali'],
    ['Keep mine', 'Tariq A. Hassan', 'Amira N. Hassan'],
  ])(
    'compares the holder and the renamed companions; %s settles them',
    SLOW,
    async (choice, name, amira) => {
      await edit('staleOrdinary');

      fireEvent.click(save());
      expect(await screen.findByText(LOADING, {}, WAIT)).toBeDefined();
      placesHidden();

      const head = await screen.findByText(CONFLICT, {}, WAIT);
      const asked = head.closest('.gs-amber') as HTMLElement;
      expect(within(asked).getByText('Full name')).toBeDefined();
      expect(within(asked).getByText('Companions')).toBeDefined();
      expect(asked.textContent).toContain('Amira Hassan-Ali, Bilal Hassan');
      expect(asked.textContent).toContain('Amira N. Hassan, Bilal O. Hassan');
      expect(screen.getByText('2 of 3 named')).toBeDefined();

      fireEvent.click(within(asked).getByRole('button', { name: choice }));

      if (choice === 'Use theirs') {
        expect(field(/^Full name/u).value).toBe(name);
        expect(screen.getByDisplayValue(amira)).toBeDefined();
        return;
      }
      expect(await screen.findByText('Saved', {}, WAIT)).toBeDefined();
    },
  );

  it('hides the places again when Keep mine is refused 412, then recovers', SLOW, async () => {
    await edit('staleKeepMine');

    fireEvent.click(save());
    const head = await screen.findByText(CONFLICT, {}, WAIT);
    fireEvent.click(
      within(head.closest('.gs-amber') as HTMLElement).getByRole('button', { name: 'Keep mine' }),
    );

    expect(await screen.findByText(LOADING, {}, WAIT)).toBeDefined();
    expect(within(column()).queryByText('Places for companions')).toBeNull();
    expect(await screen.findByText(ERASED, {}, WAIT)).toBeDefined();
    expect(screen.getByText('1 of 3 named')).toBeDefined();
  });

  it('closes Edit with nothing to ask when the latest guest has every change', SLOW, async () => {
    await edit('staleAlready');

    fireEvent.click(save());
    expect(await screen.findByText(LOADING, {}, WAIT)).toBeDefined();
    await waitFor(
      () => expect(within(column()).queryByRole('button', { name: /^Save$/u })).toBeNull(),
      WAIT,
    );
    expect(screen.queryByText(CONFLICT)).toBeNull();
  });
});
