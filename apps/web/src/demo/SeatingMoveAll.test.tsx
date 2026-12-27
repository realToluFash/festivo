import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { cssRule, stylesheet } from '../test-styles.ts';
import { resetSample } from './events.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const AT = '/demo/events/evt-wed-4/seating';
const UNDONE = 'Undone. Everything is back as it was.';
const SHEET = stylesheet(import.meta.dirname, 'seating.css');
const NONE = 'No other table has room for all 10. Move them one at a time.';

const VIEWS = [
  {
    view: 'Floor plan',
    undone: 'undone',
    none: 'moveAllNone',
    three: 'moveAllThree',
    lots: 'moveAllMany',
  },
  {
    view: 'Tables',
    undone: 'tablesUndone',
    none: 'tablesMoveAllNone',
    three: 'tablesMoveAllThree',
    lots: 'tablesMoveAllMany',
  },
  {
    view: 'List',
    undone: 'listUndone',
    none: 'listMoveAllNone',
    three: 'listMoveAllThree',
    lots: 'listMoveAllMany',
  },
] as const;

async function seating(state: string) {
  cleanup();
  render(
    <RouterProvider
      router={createMemoryRouter(routes, { initialEntries: [`${AT}?state=${state}`] })}
    />,
  );
  await screen.findByRole('heading', { level: 1, name: 'Seating' }, WAIT);
}

function panel(): HTMLElement {
  return screen.getByRole('complementary', { name: 'Panel' });
}

function opener(view: string): HTMLElement {
  const all = screen.getAllByRole('button', { name: 'Move everyone to…' });
  const found = view === 'List' ? all.find((one) => !panel().contains(one)) : all[0];

  expect(found).toBeDefined();
  return found!;
}

function openChooser(view: string): { trigger: HTMLElement; tables: HTMLElement[] } {
  const trigger = opener(view);

  trigger.focus();
  fireEvent.click(trigger);
  const tables = within(screen.getByRole('dialog', { name: /^Table 4,/u })).getAllByRole('button');

  return { trigger, tables };
}

function tab(from: HTMLElement, shiftKey = false): boolean {
  from.focus();
  return fireEvent.keyDown(from, { key: 'Tab', shiftKey });
}

beforeEach(() => {
  __setConfig({ ...tested, environment: 'development' });
  resetSample();
});

describe('Move everyone to… leaves the Seat panel on what it showed (sc-109521)', () => {
  for (const { view, undone } of VIEWS) {
    it(view, SLOW, async () => {
      await seating(undone);
      const before = within(panel()).getAllByRole('heading')[0]?.textContent;
      const { tables } = openChooser(view);

      fireEvent.click(tables[0]!);
      await screen.findByText(/^8 guests moved to /u);
      expect(within(panel()).getAllByRole('heading')[0]?.textContent).toBe(before);
      fireEvent.click(screen.getByRole('button', { name: 'Undo', description: '' }));
      await screen.findByText(UNDONE);
      expect(within(panel()).getAllByRole('heading')[0]?.textContent).toBe(before);
    });
  }
});

describe('Move everyone to… and Undo keep focus (sc-109521)', () => {
  for (const { view, undone, none, three } of VIEWS) {
    describe(view, () => {
      it('opens with focus on its first table', SLOW, async () => {
        await seating(undone);
        const { tables } = openChooser(view);

        expect(tables.map((one) => one.textContent)).toEqual(['Table 10Garden side · 10 free']);
        expect(document.activeElement).toBe(tables[0]);
      });

      it('wraps Tab from its last table and Shift+Tab from its first', SLOW, async () => {
        await seating(three);
        const tables = within(screen.getByRole('dialog', { name: /^Table 4,/u })).getAllByRole(
          'button',
        );
        const [first, middle, last] = tables;

        expect(tables.map((one) => one.querySelector('.st-row-name')?.textContent)).toEqual([
          'Table 2',
          'Table 8',
          'Table 10',
        ]);
        expect(tab(last!)).toBe(false);
        expect(document.activeElement).toBe(first);
        expect(tab(first!, true)).toBe(false);
        expect(document.activeElement).toBe(last);
        expect(tab(middle!)).toBe(true);
        expect(tab(middle!, true)).toBe(true);
        expect(document.activeElement).toBe(middle);
      });

      it(
        'puts focus on its line when no table has room, and Tab cannot leave it',
        SLOW,
        async () => {
          await seating(none);
          const line = within(screen.getByRole('dialog', { name: /^Table 1,/u })).getByText(NONE);

          await waitFor(() => expect(document.activeElement).toBe(line));
          expect(tab(line)).toBe(false);
          expect(tab(line, true)).toBe(false);
          expect(document.activeElement).toBe(line);
        },
      );

      it('gives focus back to Move everyone to… on Esc, and moves nobody', SLOW, async () => {
        await seating(undone);
        const { trigger } = openChooser(view);

        fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
        await waitFor(() => expect(document.activeElement).toBe(opener(view)));
        expect(trigger.isConnected).toBe(true);
        expect(screen.queryByText(/ guests moved to /u)).toBeNull();
      });

      it(
        'gives focus back to Move everyone to… on Esc when a click left focus on the page, as in Safari',
        SLOW,
        async () => {
          await seating(undone);
          const trigger = opener(view);

          (document.activeElement as HTMLElement | null)?.blur();
          fireEvent.click(trigger);
          await screen.findByRole('dialog', { name: /^Table 4,/u });
          fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
          await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
          await waitFor(() => expect(document.activeElement).toBe(opener(view)));
        },
      );

      it(
        'gives focus back to Move everyone to… on Esc when its state link opened it',
        SLOW,
        async () => {
          await seating(three);
          await screen.findByRole('dialog', { name: /^Table 4,/u });

          fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
          await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
          await waitFor(() => expect(document.activeElement).toBe(opener(view)));
        },
      );

      it('puts focus on Undo once everyone moves, then on Undone after it', SLOW, async () => {
        await seating(undone);
        const { tables } = openChooser(view);

        fireEvent.click(tables[0]!);
        await screen.findByText(/^8 guests moved to /u);
        await waitFor(() => expect(document.activeElement?.textContent).toBe('Undo'));
        fireEvent.click(document.activeElement!);
        const message = await screen.findByText(UNDONE);

        await waitFor(() => expect(document.activeElement).toBe(message));
        expect(screen.queryByRole('button', { name: 'Undo', description: '' })).toBeNull();
        expect(message.closest('[role="status"]')).not.toBeNull();
      });
    });
  }
});

describe('Move everyone to… offers every table with room, however many (sc-110324, #110977)', () => {
  for (const { view, lots } of VIEWS) {
    it(view, SLOW, async () => {
      await seating(lots);
      const dialog = screen.getByRole('dialog', { name: /^Table 4,/u });
      const tables = within(dialog).getAllByRole('button');
      const last = tables[tables.length - 1]!;

      expect(tables).toHaveLength(17);
      expect(last.querySelector('.st-row-name')?.textContent).toBe('Table 18');
      expect(tab(tables[tables.length - 2]!)).toBe(true);
      expect(tab(last)).toBe(false);
      expect(document.activeElement).toBe(tables[0]);
      fireEvent.click(last);
      await screen.findByText('8 guests moved to Table 18.');
    });
  }
});

describe('the chooser’s list stops at four and a half rows and scrolls inside itself (#110977)', () => {
  it('caps the list, keeps the wheel in it, and keeps the focus ring inside it', () => {
    const rows = cssRule('.st-pop.is-move-all .st-rows', SHEET);

    expect(rows).toContain('max-height: 288px;');
    expect(rows).toContain('overflow: hidden auto;');
    expect(rows).toContain('overscroll-behavior: contain;');
    expect(rows).toContain('padding: 0 10px;');
    expect(cssRule('.st-pop.is-move-all .st-party:focus-visible', SHEET)).toContain(
      'outline-offset: -2px;',
    );
  });

  it('stops the Floor plan’s box 16 px above the zoom bar, wherever the zoom bar stands (#111748)', () => {
    expect(cssRule('.st-float.st-pop.is-move-all', SHEET)).toContain(
      'max-height: calc(100% - 220px);',
    );
    expect(cssRule('.is-zoom-up .st-float.st-pop.is-move-all', SHEET)).toContain(
      'max-height: calc(100% - 288px);',
    );
  });
});

describe('on the List, the Seat panel stays on Without a seat (qa5 #110278)', () => {
  for (const state of ['listMoveAll', 'listMoveAllThree', 'listMoveAllNone', 'listUndone']) {
    it(state, SLOW, async () => {
      await seating(state);

      expect(within(panel()).getByText('Without a seat')).toBeDefined();
      expect(within(panel()).queryByRole('button', { name: 'Move everyone to…' })).toBeNull();
    });
  }
});
