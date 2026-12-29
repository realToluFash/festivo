import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { ONE_PANE } from '../phoneWidth.ts';
import { focusTarget } from './messagesFocus.ts';
import { resetInbox } from './messages.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 15000 };
const AT = '/demo/events/evt-wed-4/messages';

function between(one: boolean): void {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query) =>
      ({
        matches: one && query === ONE_PANE,
        media: query,
        addEventListener() {},
        removeEventListener() {},
      }) as never,
  );
}

async function messages(path = AT) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });

  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: 'Messages' }, WAIT);

  return router;
}

function frame(): HTMLElement {
  return document.querySelector<HTMLElement>('.mg')!;
}

function bells(): HTMLElement[] {
  return screen.queryAllByRole('button', { name: /^Notifications/ });
}

function row(id: string): HTMLElement {
  return document.querySelector<HTMLElement>(`[data-row="${id}"]`)!;
}

describe('From 641 to 1023 px Messages is one pane beside the sidebar (sc-131250)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
    resetInbox();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('shows the list with the bell at its top, and no ‹ Messages', SLOW, async () => {
    between(true);
    await messages();

    expect(frame().classList.contains('is-one')).toBe(true);
    expect(frame().classList.contains('is-open')).toBe(false);
    expect(bells()).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Messages' })).toBeNull();
  });

  it(
    'opens a conversation in the list’s place, and ‹ Messages comes back to its row',
    SLOW,
    async () => {
      between(true);
      await messages();

      fireEvent.click(row('ines'));
      await waitFor(() => expect(frame().classList.contains('is-open')).toBe(true));
      expect(bells()).toHaveLength(1);
      await waitFor(() =>
        expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Inês Duarte' })),
      );

      fireEvent.click(screen.getByRole('button', { name: 'Messages' }));
      await waitFor(() => expect(frame().classList.contains('is-open')).toBe(false));
      await waitFor(() => expect(document.activeElement).toBe(row('ines')));
    },
  );

  it('comes back to the list scrolled where it was left', SLOW, async () => {
    between(true);
    await messages();
    const body = document.querySelector<HTMLElement>('.mg-list-body')!;

    body.scrollTop = 120;
    fireEvent.click(row('ines'));
    await waitFor(() => expect(frame().classList.contains('is-open')).toBe(true));
    body.scrollTop = 0;

    fireEvent.click(screen.getByRole('button', { name: 'Messages' }));
    await waitFor(() => expect(frame().classList.contains('is-open')).toBe(false));
    expect(body.scrollTop).toBe(120);
  });

  it('puts focus on the Messages title when what was opened came from the bell', SLOW, async () => {
    between(true);
    await messages();

    fireEvent.click(row('ines'));
    await waitFor(() => expect(frame().classList.contains('is-open')).toBe(true));
    fireEvent.click(screen.getByRole('button', { name: 'Messages' }));
    await waitFor(() => expect(document.activeElement).toBe(row('ines')));

    fireEvent.click(bells()[0]!);
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Notifications' })).getByRole('button', {
        name: /^Parking[^,]*: 11 people didn’t get it/u,
      }),
    );
    await screen.findByRole('heading', { level: 2, name: 'Reached 131 of 142' }, WAIT);
    fireEvent.click(screen.getByRole('button', { name: /^Parking/u }));
    fireEvent.click(await screen.findByRole('button', { name: 'Messages' }, WAIT));

    await waitFor(() => expect(frame().classList.contains('is-open')).toBe(false));
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('heading', { level: 1, name: 'Messages' }),
      ),
    );
  });

  it('opens New in the pane, and ‹ Messages comes back to New', SLOW, async () => {
    between(true);
    await messages();

    fireEvent.click(screen.getByRole('button', { name: 'New' }));
    await waitFor(() => expect(frame().classList.contains('is-open')).toBe(true));
    expect(bells()).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Messages' }));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'New' })),
    );
  });

  it('takes Automatic messages back to the Messages address', SLOW, async () => {
    between(true);
    const router = await messages(`${AT}/automatic`);

    expect(frame().classList.contains('is-open')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Messages' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(AT));
    await waitFor(() => expect(frame().classList.contains('is-open')).toBe(false));
  });

  it('keeps Who it reached’s own way back to its message, with no ‹ Messages', SLOW, async () => {
    between(true);
    await messages(`${AT}?state=sentReached`);

    expect(frame().classList.contains('is-open')).toBe(true);
    expect(screen.queryByRole('button', { name: 'Messages' })).toBeNull();
    expect(bells()).toHaveLength(1);
  });

  it('opens what it arrives with straight in the pane', SLOW, async () => {
    between(true);
    await messages(`${AT}?state=inviteWrite`);

    expect(frame().classList.contains('is-open')).toBe(true);
    expect(screen.getByRole('button', { name: 'Messages' })).toBeTruthy();
  });

  it('is the three columns from 1024 px, as on main', SLOW, async () => {
    between(false);
    await messages();

    expect(frame().classList.contains('is-one')).toBe(false);
    expect(screen.queryByRole('button', { name: 'Messages' })).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Write to your guests' })).toBeTruthy();
  });
});

describe('‹ Messages finds what it comes back to (sc-131250)', () => {
  function list(): HTMLElement {
    const root = document.createElement('div');

    root.innerHTML =
      '<h1 data-focus="title" tabindex="-1">Messages</h1><a data-focus="row:ines">Inês</a>';

    return root;
  }

  it('is the row that was opened while it is still listed', () => {
    const root = list();

    expect(focusTarget(root, 'row:ines')?.textContent).toBe('Inês');
  });

  it('is the Messages title once the row that was opened is gone', () => {
    const root = list();

    expect(focusTarget(root, 'row:lucia')?.textContent).toBe('Messages');
  });

  it('is nothing for a key that is not a row and is not there', () => {
    expect(focusTarget(list(), 'subject')).toBeNull();
  });
});
