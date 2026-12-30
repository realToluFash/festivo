import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const tested = config();
const SLOW = { timeout: 15000 };

describe('the night at a desk (sc-3895)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
  afterEach(() => {
    cleanup();
    __setConfig(tested);
  });

  it('draws only the title and the skeleton while the run of show loads', SLOW, async () => {
    const router = createMemoryRouter(routes, {
      initialEntries: ['/demo/events/evt-wed-4/night?state=loading'],
    });
    render(<RouterProvider router={router} />);

    await screen.findByRole('progressbar', { name: 'Loading the run of show' }, SLOW);
    expect(screen.getByRole('heading', { level: 1, name: 'Run of show' })).toBeDefined();
    expect(document.querySelector('.nt-head-line')).toBeNull();
    expect(document.querySelector('.nt-head-end')).toBeNull();
    expect(document.querySelector('.nt-strip')).toBeNull();
  });

  it('shows a linked item’s course beside its title, and none on the others', SLOW, async () => {
    const router = createMemoryRouter(routes, {
      initialEntries: ['/demo/events/evt-wed-4/night?state=course_now'],
    });
    render(<RouterProvider router={router} />);

    await screen.findByRole('heading', { level: 2, name: 'Dinner is served' }, SLOW);
    expect(screen.getByText('Course · Starter')).toBeDefined();
    expect(screen.getByText('Course · Dessert')).toBeDefined();
    expect(document.querySelectorAll('.nt-course')).toHaveLength(2);
  });

  it.each([
    ['?locale=fr-FR', 'Programme', 'Déroulé'],
    ['', 'Schedule', 'Run of show'],
  ])('keeps the language to the Schedule and back at "%s"', SLOW, async (query, name, run) => {
    const router = createMemoryRouter(routes, {
      initialEntries: [`/demo/events/evt-wed-4/night${query}`],
    });
    render(<RouterProvider router={router} />);

    await waitFor(() => expect(document.querySelector('.nt-switch')).not.toBeNull(), SLOW);
    const views = document.querySelector('.nt-switch') as HTMLElement;
    const there = within(views).getByRole('link', { name });
    expect(there.getAttribute('href')).toBe(`/demo/events/evt-wed-4/schedule${query}`);
    fireEvent.click(there);
    const back = await screen.findByRole('link', { name: run }, SLOW);
    expect(back.getAttribute('href')).toBe(`/demo/events/evt-wed-4/night${query}`);
  });
});

describe('Move on the night at a desk (sc-3894)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
  afterEach(() => {
    cleanup();
    __setConfig(tested);
  });

  async function open(state: string): Promise<void> {
    const router = createMemoryRouter(routes, {
      initialEntries: [`/demo/events/evt-wed-4/night?state=${state}`],
    });
    render(<RouterProvider router={router} />);
    await screen.findByRole('heading', { level: 1, name: 'Run of show' }, SLOW);
  }

  it('leads with what Move does, lists the places and offers Leave it', SLOW, async () => {
    await open('move_places');
    expect(
      screen.getByText(
        'Move ‘Cake cutting’. Everything after it shifts with it. Nothing starts on its own.',
      ),
    ).toBeDefined();
    expect(screen.getByRole('button', { name: 'After Speeches' })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Leave it' }));
    expect(screen.getByRole('button', { name: 'Move: Cake cutting' })).toBeDefined();
  });

  it('moves on Move, then offers Undo', SLOW, async () => {
    await open('move_changes');
    expect(screen.getByText('Moves 2 items:')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Move' }));
    expect(screen.getByText('2 items moved.')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDefined();
  });

  it('shows the list again after a 412', SLOW, async () => {
    await open('move_stale_next');
    fireEvent.click(screen.getByRole('button', { name: 'Move' }));
    expect(screen.getByRole('alert').textContent).toContain('Nothing was moved.');
    expect(screen.getByRole('button', { name: 'Move' })).toBeDefined();
  });

  it('refuses past 05:00 with Cancel · Esc only, and Esc leaves it', SLOW, async () => {
    await open('move_outside');
    expect(screen.getByRole('alert').textContent).toContain('Breakfast rolls');
    expect(screen.queryByRole('button', { name: 'Move' })).toBeNull();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'Move: Sunrise set' })).toBeDefined();
  });

  it('says Undo restored nothing after a later change', SLOW, async () => {
    await open('move_undo_refused');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('alert').textContent).toContain(
      'Not undone. Cake cutting changed after the move, so the move stands.',
    );
  });

  it('refuses Undo once the moved item is skipped, when no time changed', SLOW, async () => {
    await open('move_no_times');
    fireEvent.click(screen.getByRole('button', { name: 'Move' }));
    const lights = screen
      .getAllByRole('button', { name: /Lights down/ })
      .find((one) => one.classList.contains('nt-later-row'));
    fireEvent.click(lights as HTMLElement);
    fireEvent.click(screen.getByRole('button', { name: 'Skip: Lights down' }));
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('alert').textContent).toContain(
      'Not undone. Lights down changed after the move, so the move stands.',
    );
  });

  it('takes Undo away once the move is undone', SLOW, async () => {
    await open('move_no_times');
    fireEvent.click(screen.getByRole('button', { name: 'Move' }));
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getAllByText(/Move undone\./).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  });

  it('takes Undo away once it is refused', SLOW, async () => {
    await open('move_undo_deleted');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('alert').textContent).toContain('so the move stands.');
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  });

  it.each(['move_changes', 'move_moved'])(
    'puts focus on the moved item’s row once Undo goes through, at %s',
    SLOW,
    async (state) => {
      await open(state);
      const move = screen.queryByRole('button', { name: 'Move' });
      if (move != null) fireEvent.click(move);
      const undo = screen.getByRole('button', { name: 'Undo' });
      undo.focus();
      fireEvent.click(undo);
      await waitFor(() => {
        expect(document.activeElement?.classList.contains('nt-later-row')).toBe(true);
        expect(document.activeElement?.textContent).toContain('Cake cutting');
      });
    },
  );

  it.each(['move_undo_deleted', 'move_undo_refused'])(
    'puts focus on why Undo was refused, at %s',
    SLOW,
    async (state) => {
      await open(state);
      const undo = screen.getByRole('button', { name: 'Undo' });
      undo.focus();
      fireEvent.click(undo);
      await waitFor(() => {
        expect(document.activeElement).toBe(screen.getByRole('alert'));
      });
    },
  );

  it('goes back to the places under the amber line after a 409', SLOW, async () => {
    await open('move_gone_next');
    fireEvent.click(screen.getByRole('button', { name: 'Move' }));
    expect(screen.getByRole('alert').textContent).toContain('These are the places now.');
    expect(screen.queryByRole('button', { name: 'After Speeches' })).toBeNull();
    expect(screen.getByRole('button', { name: 'To the end' })).toBeDefined();
  });

  it('says no place is left, with Leave it', SLOW, async () => {
    await open('move_none_left');
    expect(screen.getByText('No place is left for it now.')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Leave it' })).toBeDefined();
  });

  it('leaves no place left for the item’s title, its Move being gone', SLOW, async () => {
    await open('move_none_left');
    fireEvent.click(screen.getByRole('button', { name: 'Leave it' }));
    const title = screen.getByRole('heading', { level: 2, name: 'Cake cutting' });
    await waitFor(() => expect(document.activeElement).toBe(title));
    expect(screen.queryByRole('button', { name: 'Move: Cake cutting' })).toBeNull();
  });

  it(
    'keeps Move open with the amber line when its item was deleted, and leaves to the next row',
    SLOW,
    async () => {
      await open('move_deleted_next');
      fireEvent.click(screen.getByRole('button', { name: 'Move' }));
      const line = screen.getByRole('alert');
      expect(line.textContent).toBe(
        'Cake cutting was deleted after Move was opened. Nothing was moved.',
      );
      expect(screen.getByRole('heading', { level: 2, name: 'Move: Cake cutting' })).toBeDefined();
      await waitFor(() => expect(document.activeElement).toBe(line));
      expect(screen.queryByRole('button', { name: 'Move' })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Leave it' }));
      await waitFor(() => {
        expect(document.activeElement?.classList.contains('nt-later-row')).toBe(true);
        expect(document.activeElement?.textContent).toContain('The band’s first set');
      });
      expect(screen.queryByText(/was deleted after Move/)).toBeNull();
    },
  );

  it('opens on the deleted item’s line, with Leave it only', SLOW, async () => {
    await open('move_deleted');
    expect(screen.getByRole('alert').textContent).toBe(
      'Cake cutting was deleted after Move was opened. Nothing was moved.',
    );
    expect(screen.getByRole('button', { name: 'Leave it' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'To the end' })).toBeNull();
  });

  it('closes the deleted item’s Move when the host switches track', SLOW, async () => {
    await open('move_deleted');
    fireEvent.click(screen.getByRole('button', { name: /^Track: / }));
    fireEvent.click(screen.getByRole('button', { name: 'Foyer' }));
    expect(screen.getByRole('button', { name: 'Track: Foyer' })).toBeDefined();
    expect(screen.queryByRole('heading', { level: 2, name: 'Move: Cake cutting' })).toBeNull();
    expect(screen.queryByText(/was deleted after Move/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Leave it' })).toBeNull();
  });

  it('keeps the list when Move never reaches the API', SLOW, async () => {
    await open('move_offline_next');
    fireEvent.click(screen.getByRole('button', { name: 'Move' }));
    expect(screen.getByRole('alert').textContent).toBe(
      'Not moved. Check your connection and try again.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Move' }));
    expect(screen.getByText('2 items moved.')).toBeDefined();
  });

  it('flags a fixed-time item the move runs into', SLOW, async () => {
    await open('move_collision');
    expect(screen.getByText('Cake cutting would run into First dance at 20:30')).toBeDefined();
  });

  it(
    'judges the move at the clock read as the place is chosen, and holds it (#198385)',
    SLOW,
    async () => {
      await open('move_clock');
      expect(screen.getByText('Moves 2 items:')).toBeDefined();
      expect(document.querySelector('.mv-collision')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Ten minutes later' }));
      expect(document.querySelector('.mv-collision')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Cancel · Esc' }));
      fireEvent.click(screen.getByRole('button', { name: 'Move: Cake' }));
      fireEvent.click(screen.getByRole('button', { name: 'After Dinner' }));
      expect(screen.getByText('Speeches would run into First dance at 20:00')).toBeDefined();
      expect(screen.getByRole('button', { name: 'Move' })).toBeDefined();
    },
  );

  it('draws the list held at 19:40 and chosen again at 19:50', SLOW, async () => {
    await open('move_clock_held');
    expect(document.querySelector('.mv-collision')).toBeNull();
    cleanup();
    await open('move_clock_again');
    expect(screen.getByText('Speeches would run into First dance at 20:00')).toBeDefined();
  });

  it('moves a cue with no length among cues at its start, no time changing', SLOW, async () => {
    await open('move_no_times');
    expect(screen.getByText('No times change.')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Move' }));
    expect(screen.getByText('1 item moved.')).toBeDefined();
  });

  it('says Undo never reached the API, and the second Undo goes through', SLOW, async () => {
    await open('move_undo_offline');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('alert').textContent).toContain(
      'Not undone. Check your connection and try again.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.queryByText('Not undone. Check your connection and try again.')).toBeNull();
  });

  it('names a deleted item when Undo is refused', SLOW, async () => {
    await open('move_undo_deleted');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('alert').textContent).toContain(
      'Not undone. Cake cutting was deleted after the move, so the move stands.',
    );
  });

  it('has no Move without run_of_show.manage', SLOW, async () => {
    await open('read_only');
    expect(screen.queryAllByRole('button', { name: /^Move/ })).toHaveLength(0);
  });
});
