import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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

  it('has no Move without run_of_show.manage', SLOW, async () => {
    await open('read_only');
    expect(screen.queryAllByRole('button', { name: /^Move/ })).toHaveLength(0);
  });
});
