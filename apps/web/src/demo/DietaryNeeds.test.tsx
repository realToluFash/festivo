import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import i18next from 'i18next';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { DW } from './dietaryNeeds.ts';
import { resetSample } from './events.ts';
import { CW, type CoursesStateName, coursesAt } from './menuCourses.ts';

const t = i18next.getFixedT('en');
const NO_GLUTEN = t('dietaryNeeds.allergyWarning', {
  course: 'Dessert',
  count: 3,
  allergen: 'gluten',
});

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const FAILED =
  'Dietary needs did not load. The courses are not checked against them until they do.';
const STALE = 'Not up to date. These figures are from 19:42.';

async function menu(state: CoursesStateName) {
  cleanup();
  const router = createMemoryRouter(routes, { initialEntries: [coursesAt(state)] });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: CW.title }, WAIT);
}

const section = (): HTMLElement => screen.getByRole('region', { name: 'Dietary needs' });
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
      expect(within(card('Dessert')).getByText(NO_GLUTEN)).toBeTruthy();
      expect(within(card('Main')).getByText('Main has nothing kosher for 1 guest.')).toBeTruthy();
      expect(within(section()).getAllByText('Catfish pepper soup does not suit').length).toBe(3);
    },
  );

  it('moves focus to the section’s heading with See dietary needs', SLOW, async () => {
    await menu('dietaryOneCourse');

    expect(screen.getByText('1 course has nothing for someone.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'See dietary needs' }));
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Dietary needs' }));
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
    expect(
      within(section()).getByText('Counts only. Names are shown to people who can manage guests.'),
    ).toBeTruthy();
    expect(within(section()).getByText('3 other needs')).toBeTruthy();
    expect(within(section()).queryByText('Ngozi Eze')).toBeNull();
  });

  it('lists Other last with each person’s words', SLOW, async () => {
    await menu('dietaryOther');

    expect(within(section()).getByText('Not checked against the menu.')).toBeTruthy();
    expect(within(section()).getByText('Kiwi; No mushrooms')).toBeTruthy();
  });

  it('has no top line when all suit, and says when nothing is recorded', SLOW, async () => {
    await menu('dietaryAllSuit');
    expect(screen.queryByRole('button', { name: 'See dietary needs' })).toBeNull();

    await menu('dietaryNone');
    expect(within(section()).getByText('No dietary needs recorded')).toBeTruthy();
  });

  it('waits to warn until the section has loaded', SLOW, async () => {
    await menu('dietaryLoading');

    expect(within(section()).getByRole('heading', { name: 'Dietary needs' })).toBeTruthy();
    expect(within(section()).getByText('Loading dietary needs…')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'See dietary needs' })).toBeNull();
    expect(within(card('Dessert')).queryByText(/has nothing for/u)).toBeNull();
  });

  it(
    'says the needs did not load, warns nothing, and loads them with Try again',
    SLOW,
    async () => {
      await menu('dietaryFailed');

      expect(within(section()).getByRole('alert').textContent).toBe(FAILED);
      expect(section().querySelector('.dn-sub')).toBeNull();
      expect(screen.queryByRole('button', { name: 'See dietary needs' })).toBeNull();
      expect(within(card('Dessert')).queryByText(/has nothing for/u)).toBeNull();
      fireEvent.click(within(section()).getByRole('button', { name: 'Try again' }));
      expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Dietary needs' }));
      expect(within(section()).getByText('Loading dietary needs…')).toBeTruthy();
      expect(await within(section()).findByText('3 gluten (coeliac)', {}, WAIT)).toBeTruthy();
      expect(screen.getByRole('button', { name: 'See dietary needs' })).toBeTruthy();
      expect(within(section()).queryByText(FAILED)).toBeNull();
    },
  );

  it(
    'keeps the last figures when a later read fails, and says when they are from',
    SLOW,
    async () => {
      await menu('dietaryStale');

      expect(within(section()).getByText(STALE)).toBeTruthy();
      expect(within(section()).getByText('3 gluten (coeliac)')).toBeTruthy();
      expect(screen.getByText('2 courses have nothing for someone.')).toBeTruthy();
      const retry = within(section()).getByRole('button', { name: 'Try again' });
      fireEvent.click(retry);
      expect(retry.getAttribute('aria-busy')).toBe('true');
      expect(retry.querySelector('.dn-spin')).not.toBeNull();
      await waitFor(() => expect(within(section()).queryByText(STALE)).toBeNull(), WAIT);
      expect(within(section()).getByText('3 gluten (coeliac)')).toBeTruthy();
    },
  );

  it('drops the old time when a reply comes in on stale figures', SLOW, async () => {
    await menu('dietaryStale');

    fireEvent.click(screen.getByRole('button', { name: DW.replyComes }));
    expect(within(section()).getByText('3 vegan')).toBeTruthy();
    expect(within(section()).queryByText(STALE)).toBeNull();
  });

  it('counts a reply that comes in without reloading', SLOW, async () => {
    await menu('dietary');

    fireEvent.click(screen.getByRole('button', { name: DW.replyComes }));
    expect(within(section()).getByText('3 vegan')).toBeTruthy();
  });
});
