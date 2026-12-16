import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';

import { routes } from '../routes/index.tsx';
import { cssRule, stylesheet } from '../test-styles.ts';
import { resetSample } from './events.ts';
import { SEATING_PAGES } from './seating.ts';
import { UNDO_KEYS } from './floorUndo.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const AT = '/demo/events/evt-wed-4/seating';

async function seating(state: string) {
  cleanup();
  const router = createMemoryRouter(routes, { initialEntries: [`${AT}?state=${state}`] });

  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: 'Seating' }, WAIT);
}

function history(): HTMLElement {
  return screen.getByRole('group', { name: 'Undo and Redo' });
}

function button(name: 'Undo' | 'Redo'): HTMLElement {
  return within(history()).getByRole('button', { name });
}

function line(): string {
  return document.querySelector('.st-bar [data-said="bar"]')?.textContent ?? '';
}

function key(init: KeyboardEventInit, target: Element | Window = window): void {
  act(() => {
    target.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }),
    );
  });
}

beforeEach(() => {
  __setConfig({ ...tested, environment: 'development' });
  resetSample();
});

afterEach(() => cleanup());

describe('Undo and Redo on the Floor plan (sc-5029)', () => {
  it('lists every state on the demo’s home', () => {
    const links = SEATING_PAGES.flatMap((one) => one.states.map((state) => state.to));

    for (const state of UNDO_KEYS) expect(links).toContain(`${AT}?state=${state}`);
  });

  it('has both disabled with nothing to step to, and the keys do nothing', SLOW, async () => {
    await seating('undoNone');
    expect(button('Undo').getAttribute('aria-disabled')).toBe('true');
    expect(button('Redo').getAttribute('aria-disabled')).toBe('true');
    key({ key: 'z', metaKey: true });
    expect(line()).toBe('');
  });

  it('steps back and forward by the buttons and the keys', SLOW, async () => {
    await seating('undoBoth');
    expect(button('Undo').getAttribute('aria-disabled')).toBe('false');
    expect(button('Redo').getAttribute('aria-disabled')).toBe('false');
    key({ key: 'z', metaKey: true, shiftKey: true });
    expect(line()).toBe('Redone.');
    expect(button('Redo').getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(button('Undo'));
    expect(line()).toBe('Undone. Everything is back as it was.');
    key({ key: 'y', ctrlKey: true });
    expect(line()).toBe('Redone.');
  });

  it('does nothing by key while an item is being placed', SLOW, async () => {
    await seating('undoBoth');
    fireEvent.click(screen.getByRole('button', { name: /Add table/u }));
    fireEvent.click(
      within(screen.getByRole('menu', { name: 'Add table' })).getByRole('menuitem', {
        name: /^Round table/u,
      }),
    );
    const placing = line();

    key({ key: 'z', metaKey: true });
    key({ key: 'y', ctrlKey: true });
    expect(line()).toBe(placing);
    expect(button('Undo').getAttribute('aria-disabled')).toBe('false');
    expect(button('Redo').getAttribute('aria-disabled')).toBe('false');
  });

  it('leaves a text field’s own Undo to the browser', SLOW, async () => {
    await seating('undoBoth');
    const field = document.createElement('input');

    document.body.append(field);
    key({ key: 'z', metaKey: true }, field);
    expect(line()).toBe('');
    field.remove();
  });

  it('presses a seating’s Undo on the status line first, then the room’s', SLOW, async () => {
    await seating('undoSeating');
    expect(line()).toBe('Kwame Mensah and 1 guest are at Table 8.');
    key({ key: 'z', metaKey: true });
    expect(line()).toBe('Undone. Everything is back as it was.');
    expect(button('Redo').getAttribute('aria-disabled')).toBe('true');
    key({ key: 'z', metaKey: true });
    expect(button('Redo').getAttribute('aria-disabled')).toBe('false');
  });

  it('asks about kept changes and holds the plan until Restore or Discard', SLOW, async () => {
    await seating('keptAsk');
    expect(line()).toBe('3 changes were not saved.');
    expect(screen.queryByRole('group', { name: 'Add to the room' })).toBeNull();
    expect(button('Undo').getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
    expect(line()).toBe('3 changes restored.');
    fireEvent.click(button('Undo'));
    expect(line()).toBe('Undone. Everything is back as it was.');
  });

  it('drops kept changes on Discard and sends nothing', SLOW, async () => {
    await seating('keptAsk');
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(line()).toBe('');
    expect(button('Undo').getAttribute('aria-disabled')).toBe('true');
  });

  it('has no Undo, Redo or Restore without seating.manage', SLOW, async () => {
    await seating('undoViewOnly');
    expect(screen.queryByRole('group', { name: 'Undo and Redo' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Restore' })).toBeNull();
  });

  it('says what a skipped Undo left, in French and Portuguese too', SLOW, async () => {
    await seating('skipOne');
    expect(line()).toBe('Priya Shah has changed Table 4 since. Undo skipped it.');
    await seating('skipNameless');
    expect(line()).toBe('Table 4 has changed since. Undo skipped it.');
    await seating('skipDeleted');
    expect(line()).toBe('Table 4 was deleted since. Undo skipped it.');
    await seating('keptDroppedFr');
    expect(line()).toContain('3 modifications restaurées.');
    await seating('keptDroppedPt');
    expect(line()).toBe(
      '3 alterações restauradas. 2 não foram guardadas: esses itens mudaram entretanto.',
    );
  });

  it('stands the keys a line above Add to the room, so their second row grows clear of it', () => {
    const seatingSheet = stylesheet(import.meta.dirname, 'seating.css');
    const addSheet = stylesheet(import.meta.dirname, 'roomFeatures.css');

    expect(cssRule('.rf-add', addSheet)).toContain('bottom: 80px;');
    expect(cssRule('.st-keys', seatingSheet)).toContain('bottom: 142px;');
    expect(cssRule('.is-zoom-up .st-keys', seatingSheet)).toBe('');
  });

  it('lets a click through the keys strip to the table under it', () => {
    const seatingSheet = stylesheet(import.meta.dirname, 'seating.css');

    expect(cssRule('.st-keys', seatingSheet)).toContain('pointer-events: none;');
  });
});
