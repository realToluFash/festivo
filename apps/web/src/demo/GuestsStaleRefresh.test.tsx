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

function focused(): HTMLElement {
  return document.activeElement as HTMLElement;
}

/** The heading of the panel that holds `words`, which is where focus should be. */
function headingOf(words: string): HTMLElement {
  return screen.getByRole('heading', { name: words });
}

/** The next Tab stop after the focused element, in the column's reading order. */
function nextTabStop(): HTMLElement | undefined {
  const stops = [
    ...column().querySelectorAll<HTMLElement>('button, a[href], input, select, textarea'),
  ];

  return stops.find(
    (one) => focused().compareDocumentPosition(one) & Node.DOCUMENT_POSITION_FOLLOWING,
  );
}

async function focusOn(words: string): Promise<void> {
  await waitFor(() => expect(focused()).toBe(headingOf(words)), WAIT);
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

      save().focus();
      fireEvent.click(save());
      const status = (await screen.findByRole('heading', { name: LOADING }, WAIT)).closest(
        '.gs-amber',
      );
      expect(status?.getAttribute('role')).toBe('status');
      expect(column().textContent).not.toContain('erased');
      placesHidden();
      expect(focused()).toBe(save());
      expect(save().textContent).toBe('Saving…');
      expect(save().getAttribute('aria-disabled')).toBe('true');

      expect(await screen.findByText(ERASED, {}, WAIT)).toBeDefined();
      await focusOn(CONFLICT);
      expect(screen.getByText('1 of 3 named')).toBeDefined();
      expect((screen.getByPlaceholderText('Erased guest') as HTMLInputElement).readOnly).toBe(true);
      expect(screen.queryByDisplayValue('Bilal O. Hassan')).toBeNull();
      expect(screen.getByDisplayValue('Amira N. Hassan')).toBeDefined();
    },
  );

  it('holds the refresh there when the demo opens on it', SLOW, async () => {
    await edit('staleRefreshing');

    expect(screen.getByRole('heading', { name: LOADING })).toBeDefined();
    placesHidden();
    expect(save().textContent).toBe('Saving…');
    expect(save().getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(save());
    expect(screen.getByRole('heading', { name: LOADING })).toBeDefined();
  });

  it('fails the read, retries, fails again, then recovers from the erasure', SLOW, async () => {
    await edit('staleFailed');

    expect(screen.getByRole('alert').textContent).toContain(FAILED);
    placesHidden();
    expect(save().getAttribute('aria-disabled')).toBe('true');

    const retry = within(column()).getByRole('button', { name: 'Try again' });
    retry.focus();
    fireEvent.click(retry);
    expect(screen.getByRole('heading', { name: LOADING })).toBeDefined();
    placesHidden();
    await focusOn(LOADING);
    expect(save().textContent).toBe('Saving…');

    expect(await screen.findByText(FAILED, {}, WAIT)).toBeDefined();
    await focusOn(FAILED);
    expect(nextTabStop()?.textContent).toBe('Try again');
    nextTabStop()?.focus();
    fireEvent.click(within(column()).getByRole('button', { name: 'Try again' }));
    await focusOn(LOADING);

    expect(await screen.findByText(ERASED, {}, WAIT)).toBeDefined();
    expect(screen.getByText('1 of 3 named')).toBeDefined();
    await focusOn(CONFLICT);
  });

  it('retries into an ordinary conflict when nobody was erased', SLOW, async () => {
    await edit('staleFailedOrdinary');

    fireEvent.click(within(column()).getByRole('button', { name: 'Try again' }));
    await focusOn(LOADING);

    const asked = await screen.findByText(CONFLICT, {}, WAIT);
    expect(asked).toBeDefined();
    expect(screen.getByText('2 of 3 named')).toBeDefined();
    await focusOn(CONFLICT);
  });

  it.each([
    ['Use theirs', 'Tariq Al-Hassan', 'Amira Hassan-Ali'],
    ['Keep mine', 'Tariq A. Hassan', 'Amira N. Hassan'],
  ])(
    'compares the holder and the renamed companions; %s settles them',
    SLOW,
    async (choice, name, amira) => {
      await edit('staleOrdinary');

      save().focus();
      fireEvent.click(save());
      expect(await screen.findByRole('heading', { name: LOADING }, WAIT)).toBeDefined();
      placesHidden();
      expect(focused()).toBe(save());

      const head = await screen.findByText(CONFLICT, {}, WAIT);
      await focusOn(CONFLICT);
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
    const keep = within(head.closest('.gs-amber') as HTMLElement).getByRole('button', {
      name: 'Keep mine',
    });
    keep.focus();
    fireEvent.click(keep);

    expect(await screen.findByRole('heading', { name: LOADING }, WAIT)).toBeDefined();
    expect(within(column()).queryByText('Places for companions')).toBeNull();
    await focusOn(LOADING);
    expect(save().textContent).toBe('Saving…');
    expect(await screen.findByText(ERASED, {}, WAIT)).toBeDefined();
    expect(screen.getByText('1 of 3 named')).toBeDefined();
    expect(screen.getByDisplayValue('The Hassans')).toBeDefined();
    await focusOn(ERASED);
  });

  it('closes Edit with nothing to ask when the latest guest has every change', SLOW, async () => {
    await edit('staleAlready');

    fireEvent.click(save());
    expect(await screen.findByRole('heading', { name: LOADING }, WAIT)).toBeDefined();
    await waitFor(
      () => expect(within(column()).queryByRole('button', { name: /^Save$/u })).toBeNull(),
      WAIT,
    );
    expect(screen.queryByText(CONFLICT)).toBeNull();
  });
});
