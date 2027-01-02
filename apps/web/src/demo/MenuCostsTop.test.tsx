import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { atWideWidth } from '../test-widths.ts';
import { AW } from './assistantPanel.ts';
import { CW, coursesAt } from './menuCourses.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const MENU = '/demo/events/evt-wed-4/menu';
const COSTS = `${MENU}/costs`;

async function open(path: string): Promise<HTMLElement> {
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);

  return screen.findByRole('main', {}, { timeout: 8000 });
}

const crumbRow = (main: HTMLElement): HTMLElement => {
  const row = main.querySelector<HTMLElement>('.ev-crumb-row');
  if (row == null) throw new Error('no crumb row');

  return row;
};

describe('Menu and Costs headed as the product heads them at a desk (sc-171925)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    atWideWidth();
  });
  afterEach(() => {
    cleanup();
    __setConfig(tested);
  });

  it.each([
    coursesAt('menu', '&assistant=closed'),
    `${MENU}?assistant=closed`,
    `${COSTS}?assistant=closed`,
  ])(
    'ends %s’s crumb row with Assistant and the bell, and Escape closes the panel back to it',
    SLOW,
    async (path) => {
      const main = await open(path);
      const row = crumbRow(main);
      const ends = [...row.children].slice(-2).map((one) => one.className.split(' ')[0]);
      expect(ends).toEqual(['ap-button', 'desk-bell']);

      const button = within(row).getByRole('button', { name: AW.assistant });
      fireEvent.click(button);
      const panel = screen.getByRole('complementary', { name: AW.assistant });
      fireEvent.keyDown(within(panel).getByRole('textbox'), { key: 'Escape' });
      expect(screen.queryByRole('complementary', { name: AW.assistant })).toBeNull();
      expect(document.activeElement).toBe(button);
    },
  );

  it.each([coursesAt('menu'), MENU, COSTS])(
    'draws no Assistant on %s without ?assistant=',
    SLOW,
    async (path) => {
      const main = await open(path);
      expect(within(main).queryByRole('button', { name: AW.assistant })).toBeNull();
      expect(within(main).queryByRole('button', { name: CW.navigation })).toBeNull();
    },
  );

  it.each([
    coursesAt('offline'),
    `${COSTS}?state=costsOffline`,
    `${COSTS}?state=costsOffline&assistant=closed`,
  ])('puts %s’s offline box above the crumb row', SLOW, async (path) => {
    const main = await open(path);
    const box = main.querySelector('.ev-offline');
    if (box == null) throw new Error('no offline box');

    expect(
      box.compareDocumentPosition(crumbRow(main)) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(main.querySelectorAll('.ev-offline')).toHaveLength(1);
  });
});
