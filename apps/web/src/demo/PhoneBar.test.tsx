import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { atPhoneWidth, atWideWidth } from '../test-widths.ts';
import { areaPath, HW } from './handoff.ts';
import { AW } from './assistantPanel.ts';
import { DOOR_ORG } from './doorCode.ts';
import { sampleEvent } from './events.ts';
import { CW, coursesAt } from './menuCourses.ts';
import { startSwitcher } from './switcher.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const WEDDING = 'evt-wed-4';
const WEDDING_NAME = sampleEvent(WEDDING)?.name ?? '';

const EVENT_PAGES = [
  `/demo/events/${WEDDING}`,
  areaPath(WEDDING, 'guests'),
  areaPath(WEDDING, 'budget'),
  areaPath(WEDDING, 'messages'),
  areaPath(WEDDING, 'seating'),
  '/demo/people',
];
const OUTSIDE = ['/demo/menu-library', '/demo/settings/plan-and-billing'];
const COSTS = `/demo/events/${WEDDING}/menu/costs`;
const MENU_PAGES = [coursesAt('menu'), COSTS];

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
  startSwitcher(null);
  vi.restoreAllMocks();
});

describe('every desk page at a phone’s width is headed by the product’s bar (sc-160238)', () => {
  beforeEach(() => atPhoneWidth());

  it.each([...EVENT_PAGES, ...OUTSIDE, ...MENU_PAGES])(
    'heads %s with the pill, Menu and the one bell',
    SLOW,
    async (path) => {
      const shell = await open(path);
      const bar = barOf(shell);

      expect(shell.classList.contains('dp-bar')).toBe(true);
      expect(within(bar).getByRole('button', { name: HW.menu, expanded: false })).toBeTruthy();
      expect(within(bar).getByRole('button', { name: /notification/iu })).toBeTruthy();
      const order = [...bar.children].filter((one) => one.matches('.sw, .dp-menu, .desk-bell'));
      expect(order.map((one) => one.className.split(' ')[0])).toEqual([
        'sw',
        'dp-menu',
        'desk-bell',
      ]);
    },
  );

  it.each([
    `/demo/events/${WEDDING}?assistant=overviewSummary`,
    `${areaPath(WEDDING, 'guests')}?assistant=empty`,
    coursesAt('menu', '&assistant=closed'),
    `${COSTS}?assistant=closed`,
  ])(
    'puts Assistant on the bar before the bell on %s, and none in the page’s top',
    SLOW,
    async (path) => {
      const shell = await open(path);
      const bar = barOf(shell);
      const order = [...bar.children].filter((one) =>
        one.matches('.sw, .dp-menu, .ap-button, .desk-bell'),
      );

      expect(order.map((one) => one.className.split(' ')[0])).toEqual([
        'sw',
        'dp-menu',
        'ap-button',
        'desk-bell',
      ]);
      const main = within(shell).getByRole('main');
      expect(within(main).queryByRole('button', { name: AW.assistant })).toBeNull();
    },
  );

  it(
    'puts the unavailable line under the bar, describing the disabled Assistant',
    SLOW,
    async () => {
      const bar = barOf(await open(`${areaPath(WEDDING, 'guests')}?assistant=unavailable`));
      const assistant = within(bar).getByRole('button', { name: AW.assistant });
      const line = within(bar).getByText(AW.unavailable);

      expect(assistant.hasAttribute('disabled')).toBe(true);
      expect(assistant.getAttribute('aria-describedby')).toBe(line.id);
      expect(line.getAttribute('tabindex')).toBe('-1');
    },
  );

  it.each(['/demo/people?code=open', '/demo/people?code=failed'])(
    'names the door code’s own organisation on %s’s pill',
    SLOW,
    async (path) => {
      render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);

      expect(
        await screen.findByRole(
          'button',
          { name: `${DOOR_ORG}. Switch organisation`, hidden: true },
          WAIT,
        ),
      ).toBeTruthy();
      expect(screen.queryByRole('button', { name: /Ire Events/u, hidden: true })).toBeNull();
    },
  );

  it.each([`/demo/events/${WEDDING}`, '/demo/people'])(
    'draws the event’s card under Events in %s’s Menu, and Events opens Events',
    SLOW,
    async (path) => {
      const shell = await open(path);
      const sheet = openMenu(shell);

      expect(within(sheet).getByText(WEDDING_NAME)).toBeTruthy();
      expect(within(sheet).getByRole('link', { name: 'Events' }).getAttribute('href')).toBe(
        '/demo/events',
      );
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

describe('Menu held from outside keeps its own Navigation at a phone’s width (sc-95116)', () => {
  beforeEach(() => atPhoneWidth());

  it('draws no bar, and Navigation opens the areas', SLOW, async () => {
    const shell = await open(coursesAt('menuOutside'));

    expect(shell.classList.contains('dp-bar')).toBe(false);
    expect(shell.querySelector('.dp-menu')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: CW.navigation }));
    const nav = shell.querySelector<HTMLElement>('.mc-nav.is-open > .today-side');
    if (nav == null) throw new Error('no sidebar behind Navigation');

    expect(nav.querySelector('[aria-current="page"]')?.textContent).toContain('Menu');
  });
});

describe('Menu and Costs take the bar, not Navigation (sc-171925)', () => {
  beforeEach(() => atPhoneWidth());

  it.each(MENU_PAGES)('marks Menu as current in %s’s sheet', SLOW, async (path) => {
    const shell = await open(path);
    const main = within(shell).getByRole('main');

    expect(within(main).queryByRole('button', { name: CW.navigation })).toBeNull();
    expect(within(main).queryByRole('button', { name: AW.assistant })).toBeNull();
    const sheet = openMenu(shell);
    expect(within(sheet).getByRole('link', { current: 'page' }).textContent).toContain('Menu');
  });
});

describe('from 641 px the sidebar stays beside the page (sc-160238)', () => {
  it.each([...EVENT_PAGES, ...OUTSIDE, ...MENU_PAGES, coursesAt('menuOutside')])(
    'draws no bar on %s',
    SLOW,
    async (path) => {
      atWideWidth();
      const shell = await open(path);

      expect(shell.classList.contains('dp-bar')).toBe(false);
      expect(shell.querySelector('.dp-menu')).toBeNull();
    },
  );

  it(
    'names the door code’s own organisation on People’s pill, and the switcher otherwise',
    SLOW,
    async () => {
      atWideWidth();
      const door = render(
        <RouterProvider
          router={createMemoryRouter(routes, { initialEntries: ['/demo/people?code=open'] })}
        />,
      );

      expect(
        await screen.findByRole(
          'button',
          { name: `${DOOR_ORG}. Switch organisation`, hidden: true },
          WAIT,
        ),
      ).toBeTruthy();
      door.unmount();

      await open('/demo/people');
      expect(screen.getByRole('button', { name: /^Organisation: Ire Events, / })).toBeTruthy();
    },
  );

  it(
    'keeps the switcher on People after switching, its pill naming the pick, and switches back',
    SLOW,
    async () => {
      atWideWidth();
      await open('/demo/people?switcher=closed');
      fireEvent.click(screen.getByRole('button', { name: /^Organisation: Ire Events, / }));
      fireEvent.click(screen.getByRole('option', { name: /^Atelier Céleste/ }));

      const pill = await screen.findByRole(
        'button',
        { name: /^Organisation: Atelier Céleste Réceptions et Mariages, / },
        WAIT,
      );
      expect(screen.queryByRole('button', { name: 'Ire Events. Switch organisation' })).toBeNull();

      fireEvent.click(pill);
      fireEvent.click(screen.getByRole('option', { name: /^Ire Events/ }));

      expect(
        await screen.findByRole('button', { name: /^Organisation: Ire Events, / }, WAIT),
      ).toBeTruthy();
    },
  );
});

/** The name's room grows by what each step frees: Assistant's word 76, Menu's word 42, the mark 15. The estimate gives "Ire Events" 70 px whole and 49 px as "Ire Ev…". */
let bare = 0;

function stepsShown(): { tight: boolean; icon: boolean; markless: boolean } {
  const menu = document.querySelector('.today-side > .dp-menu');

  return {
    tight: menu?.classList.contains('is-tight') ?? false,
    icon: menu?.classList.contains('is-icon') ?? false,
    markless: menu?.classList.contains('is-markless') ?? false,
  };
}

function laidOut(): void {
  const sizes = (element: HTMLElement): Record<string, number> => {
    const { tight, icon, markless } = stepsShown();
    const assisted = document.querySelector('.today-side .ap-button') != null;
    const name = bare + (tight && assisted ? 76 : 0) + (icon ? 42 : 0) + (markless ? 15 : 0);

    return (
      {
        'dp-menu': { offsetWidth: icon ? 44 : 86, offsetHeight: 44 },
        'ap-button': { offsetWidth: tight ? 44 : 120, offsetHeight: 44 },
        'sw-opener-name': { clientWidth: name },
      }[element.classList[0] ?? ''] ?? {}
    );
  };

  for (const key of ['offsetWidth', 'offsetHeight', 'clientWidth'] as const)
    vi.spyOn(HTMLElement.prototype, key, 'get').mockImplementation(function (this: HTMLElement) {
      return sizes(this)[key] ?? 0;
    });
  vi.spyOn(SVGElement.prototype, 'getBoundingClientRect').mockReturnValue({
    width: 15,
  } as DOMRect);
}

describe('the demo’s bar gives the name room in the product’s three steps (sc-171004)', () => {
  beforeEach(() => {
    atPhoneWidth();
    laidOut();
  });

  const ASSISTED = `${areaPath(WEDDING, 'guests')}?assistant=closed`;

  it.each([
    [100, { tight: false, icon: false, markless: false }],
    [30, { tight: true, icon: false, markless: false }],
    [-66, { tight: true, icon: true, markless: false }],
    [-50, { tight: true, icon: true, markless: true }],
    [-80, { tight: true, icon: true, markless: true }],
  ])(
    'with %i px for the name before any step, takes only the steps it needs, in order',
    SLOW,
    async (room, taken) => {
      bare = room;
      await open(ASSISTED);

      await waitFor(() => expect(stepsShown()).toEqual(taken), WAIT);
    },
  );

  it.each([
    [100, { icon: false, markless: false }],
    [10, { icon: true, markless: false }],
    [20, { icon: true, markless: true }],
    [-5, { icon: true, markless: true }],
  ])(
    'with no Assistant and %i px for the name, gives up Menu’s word and then the mark',
    SLOW,
    async (room, taken) => {
      bare = room;
      await open(areaPath(WEDDING, 'guests'));

      await waitFor(() => {
        const { icon, markless } = stepsShown();
        expect({ icon, markless }).toEqual(taken);
      }, WAIT);
    },
  );

  it(
    'keeps every name and control as it was, Assistant as its sparkle and Menu as its icon',
    SLOW,
    async () => {
      bare = -80;
      const shell = await open(`/demo/events/${WEDDING}/assistant?area=overview`);
      const bar = barOf(shell);

      await waitFor(() => expect(stepsShown().markless).toBe(true), WAIT);
      const menu = within(bar).getByRole('button', { name: HW.menu, expanded: false });
      expect(menu.getAttribute('aria-haspopup')).toBe('dialog');
      expect(within(bar).getByRole('button', { name: AW.assistant })).toBeTruthy();
      const pill = within(bar).getByRole('button', { name: /^Organisation: Ire Events, / });
      expect(pill.getAttribute('aria-haspopup')).toBe('listbox');

      fireEvent.click(menu);
      expect(menu.getAttribute('aria-expanded')).toBe('true');
      expect(menu.getAttribute('aria-controls')).toBe(
        screen.getByRole('dialog', { name: HW.menu }).id,
      );
      fireEvent.keyDown(document, { key: 'Escape' });
      await act(() => new Promise((done) => window.setTimeout(done, 50)));
      expect(document.activeElement).toBe(menu);
    },
  );

  it('names Assistant in the language asked while it shows its sparkle alone', SLOW, async () => {
    bare = 30;
    const bar = barOf(await open(`${areaPath(WEDDING, 'guests')}?assistant=closed&locale=pt`));

    await waitFor(() => expect(stepsShown().tight).toBe(true), WAIT);
    expect(within(bar).getByRole('button', { name: 'Assistente' })).toBeTruthy();
  });
});
