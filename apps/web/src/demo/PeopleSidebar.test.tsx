import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { atDeskWidth, atPhoneWidth } from '../test-widths.ts';
import { areaPath, HW } from './handoff.ts';
import { startSwitcher } from './switcher.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const WEDDING = 'evt-wed-4';
const NAMES = [
  'Overview',
  'Guests',
  'Menu',
  'Service',
  'Seating',
  'Messages',
  'Schedule',
  'Staff',
  'People',
  'Budget',
  'Reports',
];

function open(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);

  return router;
}

async function sideOf(): Promise<HTMLElement> {
  const main = await screen.findByRole('main', {}, WAIT);
  const side = main.closest('.today')?.querySelector<HTMLElement>(':scope > .today-side');
  if (side == null) throw new Error('no sidebar');

  return side;
}

function areasIn(scope: HTMLElement): HTMLAnchorElement[] {
  const list = scope.querySelector(':scope .today-places');
  if (list == null) throw new Error('no areas');

  return within(list as HTMLElement).getAllByRole('link') as HTMLAnchorElement[];
}

beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
afterEach(() => {
  cleanup();
  __setConfig(tested);
  startSwitcher(null);
});

describe('People’s event sidebar opens each area, as the event’s sidebar does (sc-178429)', () => {
  beforeEach(() => atDeskWidth());

  it(
    'lists the event’s areas with People marked, each opening as from the event',
    SLOW,
    async () => {
      open('/demo/people');
      const links = areasIn(await sideOf());

      expect(links.map((one) => one.textContent)).toEqual(NAMES);
      expect(links.filter((one) => one.getAttribute('aria-current') === 'page')).toHaveLength(1);
      expect(links.find((one) => one.textContent === 'People')?.getAttribute('aria-current')).toBe(
        'page',
      );
      expect(links.find((one) => one.textContent === 'Service')?.getAttribute('href')).toBe(
        `/demo/events/${WEDDING}/service`,
      );
      expect(links.find((one) => one.textContent === 'Budget')?.getAttribute('href')).toBe(
        areaPath(WEDDING, 'budget'),
      );
    },
  );

  it('matches the event page’s own sidebar, href for href', SLOW, async () => {
    open(`/demo/events/${WEDDING}`);
    const fromEvent = areasIn(await sideOf()).map((one) => one.getAttribute('href'));
    cleanup();
    open('/demo/people');
    const fromPeople = areasIn(await sideOf()).map((one) => one.getAttribute('href'));

    expect(fromPeople).toEqual(fromEvent);
  });

  it('opens Service from People, with no stand-in toast, and People comes back', SLOW, async () => {
    const router = open('/demo/people');
    fireEvent.click(within(await sideOf()).getByRole('link', { name: 'Service' }));

    expect(router.state.location.pathname).toBe(`/demo/events/${WEDDING}/service`);
    expect(screen.queryByText(/has its own design/u)).toBeNull();
  });
});

describe('People’s sidebar on the door code’s event (sc-178429)', () => {
  beforeEach(() => atDeskWidth());

  it('keeps the stand-in rather than sending an area to the Events list', SLOW, async () => {
    const router = open('/demo/people?state=code');
    const side = await sideOf();

    expect(within(side).queryAllByRole('link', { name: 'Overview' })).toHaveLength(0);
    fireEvent.click(within(side).getByRole('button', { name: 'Overview' }));

    expect(router.state.location.pathname).toBe('/demo/people');
    expect(router.state.location.search).toBe('?state=code');
    expect(await screen.findByText('Overview has its own design.')).toBeTruthy();
    expect(within(side).getByRole('button', { name: 'People' }).getAttribute('aria-current')).toBe(
      'page',
    );
  });
});

describe('People’s Menu sheet at a phone’s width opens each area (sc-178429)', () => {
  beforeEach(() => atPhoneWidth());

  it('lists the same areas and an area opens and closes the sheet', SLOW, async () => {
    const router = open('/demo/people');
    const side = await sideOf();
    fireEvent.click(within(side).getByRole('button', { name: HW.menu, expanded: false }));
    const sheet = screen.getByRole('dialog', { name: HW.menu });
    const links = areasIn(sheet);

    expect(links.map((one) => one.textContent)).toEqual(NAMES);
    fireEvent.click(within(sheet).getByRole('link', { name: 'Seating' }));

    expect(router.state.location.pathname).toBe(`/demo/events/${WEDDING}/seating`);
    expect(screen.queryByRole('dialog', { name: HW.menu })).toBeNull();
    expect(screen.queryByText(/has its own design/u)).toBeNull();
  });
});
