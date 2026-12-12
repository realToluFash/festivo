import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { DW } from './dietaryNeeds.ts';
import { resetSample } from './events.ts';
import { CW, type CoursesStateName, coursesAt } from './menuCourses.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };

async function menu(state: CoursesStateName) {
  cleanup();
  const router = createMemoryRouter(routes, { initialEntries: [coursesAt(state)] });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: CW.title }, WAIT);
}

const section = (): HTMLElement => screen.getByRole('region', { name: DW.title });
const card = (name: string): HTMLElement => screen.getByRole('listitem', { name });

beforeEach(() => {
  __setConfig({ ...tested, environment: 'development' });
  resetSample();
});

describe('Dietary needs on the Menu (sc-3916)', () => {
  it(
    'lists the needs with a tie, the top line and each warned course’s warnings',
    SLOW,
    async () => {
      await menu('dietary');

      const rows = within(section()).getAllByText(/^\d+ /u, { selector: '.dn-need' });
      expect(rows.map((one) => one.textContent)).toEqual([
        '6 vegetarian',
        '3 gluten (coeliac)',
        '2 milk',
        '2 peanuts',
        '2 vegan',
        '1 sesame',
        '1 kosher',
      ]);
      expect(screen.getByText('2 courses have nothing for someone.')).toBeTruthy();
      expect(
        within(card('Dessert')).getByText('Dessert has nothing for 3 guests who can’t eat gluten.'),
      ).toBeTruthy();
      expect(within(card('Main')).getByText('Main has nothing kosher for 1 guest.')).toBeTruthy();
      expect(within(section()).getAllByText('Catfish pepper soup does not suit').length).toBe(3);
    },
  );

  it('moves focus to the section’s heading with See dietary needs', SLOW, async () => {
    await menu('dietaryOneCourse');

    expect(screen.getByText('1 course has nothing for someone.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: DW.see }));
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: DW.title }));
  });

  it('shows and hides names with guests.manage', SLOW, async () => {
    await menu('dietary');

    const show = screen.getByRole('button', { name: 'Show names, 3 gluten (coeliac)' });
    expect(show.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(show);
    const hide = screen.getByRole('button', { name: 'Hide names, 3 gluten (coeliac)' });
    expect(hide.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('Oliver Grant')).toBeTruthy();
  });

  it('gives counts only without guests.manage', SLOW, async () => {
    await menu('dietaryCountsOnly');

    expect(within(section()).queryByRole('button', { name: /^Show names/u })).toBeNull();
    expect(within(section()).getByText(DW.countsOnly)).toBeTruthy();
    expect(within(section()).getByText('3 other needs')).toBeTruthy();
    expect(within(section()).queryByText('Ngozi Eze')).toBeNull();
  });

  it('lists Other last with each person’s words', SLOW, async () => {
    await menu('dietaryOther');

    expect(within(section()).getByText(DW.notChecked)).toBeTruthy();
    expect(within(section()).getByText('Kiwi; No mushrooms')).toBeTruthy();
  });

  it('has no top line when all suit, and says when nothing is recorded', SLOW, async () => {
    await menu('dietaryAllSuit');
    expect(screen.queryByRole('button', { name: DW.see })).toBeNull();

    await menu('dietaryNone');
    expect(within(section()).getByText(DW.none)).toBeTruthy();
  });

  it('waits to warn until the section has loaded', SLOW, async () => {
    await menu('dietaryLoading');

    expect(within(section()).getByRole('heading', { name: DW.title })).toBeTruthy();
    expect(within(section()).getByText(DW.loading)).toBeTruthy();
    expect(screen.queryByRole('button', { name: DW.see })).toBeNull();
    expect(within(card('Dessert')).queryByText(/has nothing for/u)).toBeNull();
  });

  it(
    'says the needs did not load, warns nothing, and loads them with Try again',
    SLOW,
    async () => {
      await menu('dietaryFailed');

      expect(within(section()).getByRole('alert').textContent).toBe(DW.failed);
      expect(within(section()).queryByText(DW.sub(48))).toBeNull();
      expect(screen.queryByRole('button', { name: DW.see })).toBeNull();
      expect(within(card('Dessert')).queryByText(/has nothing for/u)).toBeNull();
      fireEvent.click(within(section()).getByRole('button', { name: DW.retry }));
      expect(document.activeElement).toBe(screen.getByRole('heading', { name: DW.title }));
      expect(within(section()).getByText(DW.loading)).toBeTruthy();
      expect(await within(section()).findByText('3 gluten (coeliac)', {}, WAIT)).toBeTruthy();
      expect(screen.getByRole('button', { name: DW.see })).toBeTruthy();
      expect(within(section()).queryByText(DW.failed)).toBeNull();
    },
  );

  it(
    'keeps the last figures when a later read fails, and says when they are from',
    SLOW,
    async () => {
      await menu('dietaryStale');

      expect(within(section()).getByText(DW.stale('19:42'))).toBeTruthy();
      expect(within(section()).getByText('3 gluten (coeliac)')).toBeTruthy();
      expect(screen.getByText('2 courses have nothing for someone.')).toBeTruthy();
      const retry = within(section()).getByRole('button', { name: DW.retry });
      fireEvent.click(retry);
      expect(retry.getAttribute('aria-busy')).toBe('true');
      expect(retry.querySelector('.dn-spin')).not.toBeNull();
      await waitFor(
        () => expect(within(section()).queryByText(DW.stale('19:42'))).toBeNull(),
        WAIT,
      );
      expect(within(section()).getByText('3 gluten (coeliac)')).toBeTruthy();
    },
  );

  it('drops the old time when a reply comes in on stale figures', SLOW, async () => {
    await menu('dietaryStale');

    fireEvent.click(screen.getByRole('button', { name: DW.replyComes }));
    expect(within(section()).getByText('3 vegan')).toBeTruthy();
    expect(within(section()).queryByText(DW.stale('19:42'))).toBeNull();
  });

  it('counts a reply that comes in without reloading', SLOW, async () => {
    await menu('dietary');

    fireEvent.click(screen.getByRole('button', { name: DW.replyComes }));
    expect(within(section()).getByText('3 vegan')).toBeTruthy();
  });
});
