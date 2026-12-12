import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { atPhoneWidth, atWideWidth } from '../test-widths.ts';
import { areaPath, HW } from './handoff.ts';
import { CW, coursesAt } from './menuCourses.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const WEDDING = 'evt-wed-4';

const EVENT_PAGES = [
  `/demo/events/${WEDDING}`,
  areaPath(WEDDING, 'guests'),
  areaPath(WEDDING, 'budget'),
  areaPath(WEDDING, 'messages'),
  areaPath(WEDDING, 'seating'),
  '/demo/people',
];
const OUTSIDE = ['/demo/menu-library', '/demo/settings/plan-and-billing'];
const MENU_PAGES = [coursesAt('menu'), coursesAt('menuOutside')];

async function open(path: string): Promise<HTMLElement> {
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);
  const main = await screen.findByRole('main', {}, WAIT);
  const shell = main.closest('.today');
  if (!(shell instanceof HTMLElement)) throw new Error(`no shell around the page on ${path}`);

  return shell;
}

function barOf(shell: HTMLElement): HTMLElement {
  const bar = shell.querySelector<HTMLElement>(':scope > .today-side');
  if (bar == null) throw new Error('no bar');

  return bar;
}

function openMenu(shell: HTMLElement): HTMLElement {
  const menu = within(barOf(shell)).getByRole('button', { name: HW.menu, expanded: false });
  menu.focus();
  fireEvent.click(menu);

  return screen.getByRole('dialog', { name: HW.menu });
}

beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
afterEach(() => {
  __setConfig(tested);
  vi.restoreAllMocks();
});

describe('every desk page at a phone’s width is headed by the product’s bar (sc-160238)', () => {
  beforeEach(() => atPhoneWidth());

  it.each([...EVENT_PAGES, ...OUTSIDE])(
    'heads %s with the pill, Menu and the one bell',
    SLOW,
    async (path) => {
      const shell = await open(path);
      const bar = barOf(shell);

      expect(shell.classList.contains('dp-bar')).toBe(true);
      expect(within(bar).getByRole('button', { name: HW.menu, expanded: false })).toBeTruthy();
      expect(within(bar).getByRole('button', { name: /notification/iu })).toBeTruthy();
      const order = [...bar.children].filter((one) =>
        one.matches('.sw, .today-org, .dp-menu, .desk-bell'),
      );
      const classes = order.map((one) => one.className.split(' ')[0]);
      expect(['sw', 'today-org']).toContain(classes[0]);
      expect(classes.slice(1)).toEqual(['dp-menu', 'desk-bell']);
    },
  );

  it(
    'lists the event’s areas in Menu, the current one marked, and an area opens its page',
    SLOW,
    async () => {
      const shell = await open(areaPath(WEDDING, 'budget'));
      const sheet = openMenu(shell);

      expect(within(sheet).getByRole('link', { name: 'Events' })).toBeTruthy();
      const current = within(sheet).getByRole('link', { current: 'page' });
      expect(current.textContent).toBe('Budget');
      expect(within(sheet).getByRole('link', { name: 'Settings' })).toBeTruthy();
      expect(within(sheet).getByRole('combobox', { name: HW.language })).toBeTruthy();

      fireEvent.click(within(sheet).getByRole('link', { name: 'Seating' }));

      expect(await screen.findByRole('main', {}, WAIT)).toBeTruthy();
      expect(screen.queryByRole('dialog', { name: HW.menu })).toBeNull();
      expect(screen.queryByText(HW.anyway)).toBeNull();
    },
  );

  it(
    'lists Menu library’s places in its sidebar’s order, without Search or Your events',
    SLOW,
    async () => {
      const shell = await open('/demo/menu-library');
      const sheet = openMenu(shell);
      const places = within(sheet)
        .getAllByRole('link')
        .map((one) => one.textContent);

      expect(places.slice(0, 5)).toEqual([
        'Today',
        'Events',
        'Enquiries',
        'Calendar',
        'Menu library',
      ]);
      expect(within(sheet).getByRole('link', { current: 'page' }).textContent).toBe('Menu library');
      expect(within(sheet).queryByRole('searchbox')).toBeNull();
      expect(within(sheet).queryByText('Your events')).toBeNull();
    },
  );

  it('marks Settings on Plan and billing', SLOW, async () => {
    const shell = await open('/demo/settings/plan-and-billing');
    const sheet = openMenu(shell);

    expect(within(sheet).getByRole('link', { current: 'page' }).textContent).toBe('Settings');
  });

  it('closes on Escape and gives focus back to Menu', SLOW, async () => {
    const shell = await open(`/demo/events/${WEDDING}`);
    openMenu(shell);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: HW.menu })).toBeNull();
    await act(() => new Promise((done) => window.setTimeout(done, 50)));

    expect(document.activeElement).toBe(
      within(barOf(shell)).getByRole('button', { name: HW.menu, expanded: false }),
    );
  });

  it('closes on ✕ and on the dimmed page', SLOW, async () => {
    const shell = await open('/demo/menu-library');

    fireEvent.click(within(openMenu(shell)).getByRole('button', { name: HW.closeMenu }));
    expect(screen.queryByRole('dialog', { name: HW.menu })).toBeNull();

    openMenu(shell);
    const scrim = document.querySelector('.dialog-scrim');
    if (scrim == null) throw new Error('no scrim');
    fireEvent.click(scrim);
    expect(screen.queryByRole('dialog', { name: HW.menu })).toBeNull();
  });

  it.each(['/demo/events', '/demo/usage-warning'])('keeps %s’s own top', SLOW, async (path) => {
    const shell = await open(path);

    expect(shell.classList.contains('dp-fit')).toBe(true);
    expect(shell.classList.contains('dp-bar')).toBe(false);
  });
});

describe('the event’s Menu keeps its own Navigation at a phone’s width (sc-160238)', () => {
  beforeEach(() => atPhoneWidth());

  it.each(MENU_PAGES)('draws no bar on %s, and Navigation opens the areas', SLOW, async (path) => {
    const shell = await open(path);

    expect(shell.classList.contains('dp-bar')).toBe(false);
    expect(shell.querySelector('.dp-menu')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: CW.navigation }));
    const nav = shell.querySelector<HTMLElement>('.mc-nav.is-open > .today-side');
    if (nav == null) throw new Error('no sidebar behind Navigation');

    expect(nav.querySelector('[aria-current="page"]')?.textContent).toContain('Menu');
  });
});

describe('from 641 px the sidebar stays beside the page (sc-160238)', () => {
  it.each([...EVENT_PAGES, ...OUTSIDE, ...MENU_PAGES])('draws no bar on %s', SLOW, async (path) => {
    atWideWidth();
    const shell = await open(path);

    expect(shell.classList.contains('dp-bar')).toBe(false);
    expect(shell.querySelector('.dp-menu')).toBeNull();
  });
});
