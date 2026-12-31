import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import es from '../i18n/locales/es.json';
import fr from '../i18n/locales/fr.json';
import pt from '../i18n/locales/pt.json';
import { routes } from '../routes/index.tsx';
import { UPDATE_MS, UPDATE_WORDS } from './rosterErasure.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const NOTICE = 'Not saved. This event’s staff details were erased.';
const ERASED = 'Staff details were erased';

beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
afterEach(() => {
  vi.useRealTimers();
  __setConfig(tested);
});

async function open(query: string): Promise<void> {
  render(
    <RouterProvider
      router={createMemoryRouter(routes, {
        initialEntries: [`/demo/events/evt-wed-4/staff/roster?state=${query}`],
      })}
    />,
  );
  await screen.findByRole('heading', { level: 1 }, { timeout: 8000 });
}

const words = () => screen.getByRole('main').textContent ?? '';
const field = (id: string) => document.getElementById(id) as HTMLInputElement;
const type = (id: string, value: string) => fireEvent.change(field(id), { target: { value } });
const form = (name = 'Add a person') => screen.getByRole('complementary', { name });

/** Sends the update, puts the focus where the test wants it, and lets the update arrive. */
function arrive(focus: HTMLElement): void {
  vi.useFakeTimers();
  fireEvent.click(screen.getByRole('button', { name: UPDATE_WORDS.send }));
  focus.focus();
  act(() => {
    vi.advanceTimersByTime(UPDATE_MS);
  });
  // The focus moves on a timer of its own, once the erased page is drawn.
  act(() => {
    vi.advanceTimersByTime(100);
  });
  vi.useRealTimers();
}

async function erasedWithFocus(): Promise<void> {
  const heading = await screen.findByRole('heading', { name: ERASED });
  await waitFor(() => expect(document.activeElement).toBe(heading));
}

describe('the staffing erased while the Roster is open (sc-213640)', () => {
  it('puts the notice and the focus where a changed draft was, then Close', SLOW, async () => {
    await open('staffErasedDraft');
    expect(document.activeElement).toBe(field('rs-f-name'));
    arrive(field('rs-f-email'));

    const notice = within(form()).getByRole('alert');
    expect(notice.textContent).toBe(NOTICE);
    expect(document.activeElement).toBe(notice);
    expect(notice.getAttribute('aria-live')).toBe('off');
    expect(form().querySelectorAll('input, select')).toHaveLength(0);
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('heading', { name: ERASED })).toBeNull();
    expect(words()).not.toMatch(/Funmi|funmi|07700|Kunle/);

    fireEvent.click(within(form()).getAllByRole('button', { name: 'Close' }).at(-1)!);
    await erasedWithFocus();
    expect(words()).not.toContain(NOTICE);
  });

  it('leaves the focus on what the update does not take', SLOW, async () => {
    await open('staffErasedDraft');
    const stays = screen
      .getAllByRole('link')
      .find((one) => one.closest('.desk-page') == null) as HTMLElement;
    arrive(stays);

    expect(within(form()).getByRole('alert').textContent).toBe(NOTICE);
    expect(document.activeElement).toBe(stays);
  });

  it.each([
    ['staffErasedDraft', 'Add a person'],
    ['staffErasedEdit', 'Edit'],
  ])('leaves the focus on a Staff tab under %s, the notice live', SLOW, async (state, title) => {
    await open(state);
    const tab = screen.getByRole('link', { name: 'Stations' });
    arrive(tab);

    const notice = within(form(title)).getByRole('alert');
    expect(notice.textContent).toBe(NOTICE);
    expect(notice.hasAttribute('aria-live')).toBe(false);
    expect(tab.isConnected).toBe(true);
    expect(document.activeElement).toBe(tab);
  });

  it('shows the erased Roster and no notice for an untouched form', SLOW, async () => {
    await open('staffErasedUntouched');
    arrive(field('rs-f-name'));

    await erasedWithFocus();
    expect(words()).not.toContain(NOTICE);
  });

  it('takes a draft typed and cleared again as untouched', SLOW, async () => {
    await open('staffErasedUntouched');
    type('rs-f-name', 'Funmi');
    type('rs-f-name', '');
    arrive(field('rs-f-name'));

    await erasedWithFocus();
    expect(words()).not.toContain(NOTICE);
  });

  it('puts the same notice under Edit where a changed edit was', SLOW, async () => {
    await open('staffErasedEdit');
    arrive(field('rs-f-name'));

    const edit = form('Edit');
    const notice = within(edit).getByRole('alert');
    expect(notice.textContent).toBe(NOTICE);
    expect(document.activeElement).toBe(notice);
    expect(edit.querySelectorAll('input, select')).toHaveLength(0);
    expect(screen.queryByRole('table')).toBeNull();
    expect(words()).not.toMatch(/Kunle|Ajayi/);

    fireEvent.click(within(edit).getAllByRole('button', { name: 'Close' }).at(-1)!);
    await erasedWithFocus();
    expect(words()).not.toContain(NOTICE);
  });

  it('shows the erased Roster and no notice for an untouched Edit', SLOW, async () => {
    await open('staffErasedEditUntouched');
    expect(field('rs-f-name').value).toBe('Kunle Ajayi');
    arrive(field('rs-f-name'));

    await erasedWithFocus();
    expect(words()).not.toContain(NOTICE);
  });

  it('takes an Edit changed and put back as untouched', SLOW, async () => {
    await open('staffErasedEdit');
    type('rs-f-name', 'Kunle Ajayi');
    arrive(field('rs-f-name'));

    await erasedWithFocus();
    expect(words()).not.toContain(NOTICE);
  });

  it('shows the erased Roster and no notice with no form open', SLOW, async () => {
    await open('staffErasedNoForm');
    arrive(field('rs-add'));

    await erasedWithFocus();
    expect(words()).not.toContain(NOTICE);
  });

  it('refuses Add before the update, and keeps that refusal until Close', SLOW, async () => {
    await open('staffErasedDraft');
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole('button', { name: UPDATE_WORDS.send }));
    fireEvent.click(within(form()).getByRole('button', { name: /^Add/ }));
    const notice = within(form()).getByRole('alert');
    expect(notice.textContent).toBe(NOTICE);
    expect(screen.getByRole('table')).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(UPDATE_MS);
    });
    vi.useRealTimers();

    expect(within(form()).getByRole('alert')).toBe(notice);
    expect(document.activeElement).toBe(notice);
    expect(screen.queryByRole('table')).toBeNull();
    fireEvent.click(within(form()).getAllByRole('button', { name: 'Close' }).at(-1)!);
    await erasedWithFocus();
  });

  it.each([
    ['staffErasedDraft', 'Add a person', 'Add a person', /^Add/],
    ['staffErasedEdit', 'Edit Kunle Ajayi', 'Edit', /^Save/],
  ])(
    'keeps the refusal under %s closed when the update arrives after Close',
    SLOW,
    async (state, draft, title, save) => {
      await open(state);
      vi.useFakeTimers();
      fireEvent.click(screen.getByRole('button', { name: UPDATE_WORDS.send }));
      fireEvent.click(within(form(draft)).getByRole('button', { name: save }));
      expect(within(form(title)).getByRole('alert').textContent).toBe(NOTICE);
      fireEvent.click(within(form(title)).getAllByRole('button', { name: 'Close' }).at(-1)!);
      act(() => {
        vi.advanceTimersByTime(100);
      });
      const heading = screen.getByRole('heading', { name: ERASED });
      expect(document.activeElement).toBe(heading);
      act(() => {
        vi.advanceTimersByTime(UPDATE_MS);
      });

      expect(words()).not.toContain(NOTICE);
      expect(heading.isConnected).toBe(true);
      expect(document.activeElement).toBe(heading);
    },
  );

  it('still adds the person when no erasure ran', SLOW, async () => {
    await open('staffErasedDraft');
    fireEvent.click(within(form()).getByRole('button', { name: /^Add/ }));

    expect(within(screen.getByRole('table')).getByText('Funmi Bakare')).toBeTruthy();
    expect(words()).not.toContain(NOTICE);
  });

  it.each([
    ['add', 'es-ES', es],
    ['add', 'fr-FR', fr],
    ['add', 'pt-BR', pt],
    ['edit', 'es-ES', es],
    ['edit', 'fr-FR', fr],
    ['edit', 'pt-BR', pt],
  ] as const)('says it under %s in %s, then the erased Roster', SLOW, async (title, locale, L) => {
    await open(`${title === 'add' ? 'staffErasedDraftLost' : 'staffErasedEdit'}&locale=${locale}`);
    if (title === 'edit') arrive(field('rs-f-name'));
    const panel = form(L.roster[title]);
    const notice = within(panel).getByRole('alert');
    expect(notice.textContent).toBe(L.staffErased.notSaved);
    expect(document.activeElement).toBe(notice);

    fireEvent.click(within(panel).getAllByRole('button', { name: L.roster.close }).at(-1)!);
    const heading = await screen.findByRole('heading', { name: L.staffErased.title });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    expect(words()).toContain(L.staffErased.line);
  });
});
