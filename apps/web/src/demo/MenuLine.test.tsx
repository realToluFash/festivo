import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { MW } from './menuLine.ts';

const tested = config();
const SLOW = { timeout: 8000 };

async function open(state: string, extra = '') {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/demo/events/evt-wed-4?area=budget&state=${state}${extra}`],
  });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1 }, SLOW);
  await waitFor(() => expect(document.querySelector('.bt-loading')).toBeNull(), SLOW);
}

const main = () => screen.getByRole('main');
const button = (name: string) => within(main()).getByRole('button', { name });

describe('the budget’s From the menu line (sc-163895)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
  });

  afterEach(() => {
    cleanup();
  });

  it('opens one table per course from How it is costed', SLOW, async () => {
    await open('menu_average');
    const how = button(MW.howCosted);

    expect(how.getAttribute('aria-expanded')).toBe('false');
    expect(main().textContent).toContain(
      'Costed at the course’s average: 20 haven’t chosen, 3 waiting on you to choose, 5 whose dish changed, 2 not yet named.',
    );
    fireEvent.click(how);

    expect(how.getAttribute('aria-expanded')).toBe('true');
    expect(within(main()).getAllByRole('table')).toHaveLength(3);
    expect(within(main()).getAllByRole('columnheader', { name: MW.atAverage })).toHaveLength(3);
    expect(within(main()).getByRole('rowheader', { name: 'Subtotal for Mains' })).toBeTruthy();
  });

  it(
    'says why a course has no average, and offers Set its cost only to who may set it',
    SLOW,
    async () => {
      await open('menu_not_counted', '&costed=open');

      expect(within(main()).getByRole('table', { name: /Desserts/ }).textContent).toContain(
        'No average yet: Vegan tart has no cost.',
      );
      expect(within(main()).getAllByRole('link', { name: MW.setCost })).toHaveLength(1);
      cleanup();
      await open('menu_cannot_set', '&costed=open');

      expect(within(main()).queryAllByRole('link', { name: MW.setCost })).toHaveLength(0);
    },
  );

  it('opens by its name on Cancel, and Escape gives focus back to the name', SLOW, async () => {
    await open('menu_opened');
    const group = within(main()).getByRole('group', { name: 'Wedding breakfast' });

    expect(group.textContent).toContain(MW.opened);
    expect(document.activeElement).toBe(within(group).getByRole('button', { name: 'Cancel' }));
    expect(within(group).queryByRole('button', { name: 'Save' })).toBeNull();
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Escape' });

    await waitFor(() => expect(document.activeElement).toBe(button('Wedding breakfast')));
  });

  it('is removed with Undo focused, and put back', SLOW, async () => {
    await open('menu_average');
    fireEvent.click(button('Wedding breakfast'));
    fireEvent.click(button('Remove'));

    await waitFor(() => expect(document.activeElement).toBe(button('Undo')));
    expect(main().textContent).toContain('Wedding breakfast removed.');
    fireEvent.click(button('Undo'));

    expect(button('Wedding breakfast')).toBeTruthy();
  });

  it('refuses Undo once a menu line has been added since', SLOW, async () => {
    await open('menu_undo_refused');
    fireEvent.click(button('Undo'));

    expect(main().textContent).toContain(MW.notBack);
  });

  it(
    'adds From the menu with no rate field, and offers it again once it is removed',
    SLOW,
    async () => {
      await open('menu_removed');
      fireEvent.click(button('Add a cost'));
      const dialog = await screen.findByRole('dialog');
      fireEvent.click(within(dialog).getByRole('radio', { name: new RegExp(MW.basis) }));

      expect(within(dialog).queryByLabelText('Rate')).toBeNull();
      expect(dialog.textContent).toContain(MW.picked);
      fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), SLOW);

      expect(button('Welcome drinks')).toBeTruthy();
    },
  );

  it('cannot be picked twice in Add a cost', SLOW, async () => {
    await open('add_cost_menu_taken');
    const dialog = await screen.findByRole('dialog');
    const radio = within(dialog).getByRole('radio', { name: new RegExp(MW.basis) });

    expect((radio as HTMLInputElement).disabled).toBe(true);
    expect(dialog.textContent).toContain(MW.taken('Wedding breakfast'));
  });

  it(
    'says a Per head Catering line may count the same guests twice, without refusing',
    SLOW,
    async () => {
      await open('add_cost_menu');
      const dialog = await screen.findByRole('dialog');

      expect(dialog.textContent).toContain(
        'are also on the budget, so the same guests may be counted twice.',
      );
      expect(dialog.textContent).toContain('137 of 165 picks in.');
    },
  );
});
