import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const AT = '/demo/events/evt-wed-4/seating';
const UNDONE = 'Undone. Everything is back as it was.';
const NONE = 'No other table has room for all 10. Move them one at a time.';

const VIEWS = [
  { view: 'Floor plan', undone: 'undone', none: 'moveAllNone' },
  { view: 'Tables', undone: 'tablesUndone', none: 'tablesMoveAllNone' },
  { view: 'List', undone: 'listUndone', none: 'listMoveAllNone' },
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

function tab(shiftKey = false): void {
  fireEvent.keyDown(document.activeElement!, { key: 'Tab', shiftKey });
}

beforeEach(() => {
  __setConfig({ ...tested, environment: 'development' });
  resetSample();
});

describe('Move everyone to… and Undo keep focus (sc-109521)', () => {
  for (const { view, undone, none } of VIEWS) {
    describe(view, () => {
      it('opens with focus on its first table, and Tab stays inside', SLOW, async () => {
        await seating(undone);
        const { tables } = openChooser(view);
        const first = tables[0]!;
        const last = tables[tables.length - 1]!;

        expect(tables.map((one) => one.textContent)).toEqual(['Table 10Garden side · 10 free']);
        expect(document.activeElement).toBe(first);
        tab(true);
        expect(document.activeElement).toBe(last);
        tab();
        expect(document.activeElement).toBe(first);
      });

      it('puts focus on its line when no table has room, and keeps it there', SLOW, async () => {
        await seating(none);
        const line = within(screen.getByRole('dialog', { name: /^Table 1,/u })).getByText(NONE);

        await waitFor(() => expect(document.activeElement).toBe(line));
        tab();
        expect(document.activeElement).toBe(line);
        tab(true);
        expect(document.activeElement).toBe(line);
      });

      it('gives focus back to Move everyone to… on Esc, and moves nobody', SLOW, async () => {
        await seating(undone);
        const { trigger } = openChooser(view);

        fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
        await waitFor(() => expect(document.activeElement).toBe(opener(view)));
        expect(trigger.isConnected).toBe(true);
        expect(screen.queryByText(/ guests moved to /u)).toBeNull();
      });

      it('puts focus on Undo once everyone moves, then on Undone after it', SLOW, async () => {
        await seating(undone);
        const { tables } = openChooser(view);

        fireEvent.click(tables[0]!);
        await screen.findByText(/^8 guests moved to /u);
        await waitFor(() => expect(document.activeElement?.textContent).toBe('Undo'));
        fireEvent.click(document.activeElement!);
        const message = await screen.findByText(UNDONE);

        await waitFor(() => expect(document.activeElement).toBe(message));
        expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
        expect(message.closest('[role="status"]')).not.toBeNull();
      });
    });
  }
});
