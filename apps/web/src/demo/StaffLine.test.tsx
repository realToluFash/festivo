import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const tested = config();
const SLOW = { timeout: 8000 };

async function open(state: string) {
  render(
    <RouterProvider
      router={createMemoryRouter(routes, {
        initialEntries: [`/demo/events/evt-wed-4?area=budget&state=${state}`],
      })}
    />,
  );
  await screen.findByRole('heading', { level: 1 }, SLOW);
}

const main = () => screen.getByRole('main');
const staffRow = () => main().querySelector<HTMLElement>('[data-line="staff"]');
const name = () => within(main()).getByRole('button', { name: 'Staff' });
const staffing = () => within(main()).queryByRole('heading', { name: 'Staffing' });
const REMOVED = 'Staff removed. The settled total fell by £1,502.';
const REFUSED = 'Not put back. The budget already has a staff-time cost.';

function range(): [number, number] {
  const figure = main().querySelector('.bud-figure')?.textContent ?? '';
  const ends = (figure.match(/£[\d,]+/g) ?? []).map((one) => Number(one.replace(/[£,]/g, '')));
  const [settled, upper = settled] = ends;
  if (settled == null || upper == null) throw new Error(`no range in "${figure}"`);

  return [settled, upper];
}

describe('The budget’s Staff line opens and is removed (sc-164881)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
  });

  afterEach(() => {
    cleanup();
  });

  it('opens by its name, with no rate and no Save; Staff rates stays a link', SLOW, async () => {
    await open('staff_line');

    expect(name().getAttribute('aria-expanded')).toBe('false');
    const row = staffRow();
    if (row == null) throw new Error('no Staff line');
    expect(within(row).getByRole('link', { name: 'Staff rates' })).toBeTruthy();

    fireEvent.click(name());

    const opened = within(main()).getByRole('group', { name: 'Staff' });
    expect(opened.textContent).toContain(
      'Its cost comes from Staff rates, so it takes no rate here.',
    );
    expect(within(opened).queryByRole('textbox')).toBeNull();
    expect(within(opened).queryByRole('button', { name: 'Save' })).toBeNull();
    expect(document.activeElement?.textContent).toBe('Cancel');
  });

  it('closes on Escape or Cancel, focus back on its name', SLOW, async () => {
    await open('staff_opened');

    fireEvent.keyDown(within(main()).getByRole('button', { name: 'Cancel' }), { key: 'Escape' });
    await waitFor(() => expect(document.activeElement).toBe(name()));

    fireEvent.click(name());
    fireEvent.click(within(main()).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(document.activeElement).toBe(name()));
  });

  it('is removed with every line’s words, Undo focused, and put back by Undo', SLOW, async () => {
    await open('staff_opened');
    const [settled, upper] = range();

    fireEvent.click(within(main()).getByRole('button', { name: 'Remove' }));

    expect(range()).toEqual([settled - 1502, upper - 1502]);
    expect(staffRow()).toBeNull();
    expect(staffing()).toBeNull();
    expect(main().textContent).toContain(REMOVED);
    const undo = within(main()).getByRole('button', { name: 'Undo' });
    await waitFor(() => expect(document.activeElement).toBe(undo));

    fireEvent.click(undo);

    expect(staffRow()?.textContent).toContain('£1,502.00');
    expect(main().textContent).not.toContain(REMOVED);
    expect(range()).toEqual([settled, upper]);
  });

  it('refuses Undo once a staff-time cost has been added since', SLOW, async () => {
    await open('staff_removed_taken');

    fireEvent.click(within(main()).getByRole('button', { name: 'Undo' }));

    expect(main().textContent).toContain(REFUSED);
    expect(within(main()).queryByRole('button', { name: 'Undo' })).toBeNull();
    expect(staffRow()).toBeNull();
    const bar = main().querySelector('.bud-undo');
    await waitFor(() => expect(document.activeElement).toBe(bar));
  });

  it.each(['staff_add_cost', 'staff_add_cost_picked'])(
    'puts the line back when Add a cost is cancelled from %s',
    SLOW,
    async (state) => {
      await open(state);

      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      fireEvent.click(within(main()).getByRole('button', { name: 'Undo' }));

      expect(main().textContent).not.toContain(REFUSED);
      expect(staffRow()?.textContent).toContain('£1,502.00');
    },
  );

  it('offers Per staff hour in Add a cost once the line is removed', SLOW, async () => {
    await open('staff_line');

    fireEvent.click(screen.getByRole('button', { name: 'Add a cost' }));
    expect(
      (screen.getByRole('radio', { name: /^Per staff hour/ }) as HTMLInputElement).disabled,
    ).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    cleanup();

    await open('staff_add_cost');

    const staff = screen.getByRole('radio', { name: /^Per staff hour/ }) as HTMLInputElement;
    expect(staff.disabled).toBe(false);
    expect(screen.queryByText('The budget already has a staff-time cost.')).toBeNull();
  });
});
