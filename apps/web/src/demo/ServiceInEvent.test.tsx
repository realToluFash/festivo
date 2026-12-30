import { fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { atPhoneWidth, atWideWidth } from '../test-widths.ts';
import { HW } from './handoff.ts';
import { sampleEvent } from './events.ts';

const tested = config();
const WAIT = { timeout: 8000 };
const WEDDING = 'evt-wed-4';
const NAME = sampleEvent(WEDDING)?.name ?? '';
const ORDER = [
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

function open(path: string): ReturnType<typeof createMemoryRouter> {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);

  return router;
}

const sidebar = () => document.querySelector<HTMLElement>('.today-side')!;
const areasIn = (list: HTMLElement) =>
  within(list)
    .getAllByRole('link')
    .map((link) => ORDER.find((name) => (link.textContent ?? '').startsWith(name)))
    .filter((name) => name != null);

beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
afterEach(() => __setConfig(tested));

describe('the demo event lists Service between Menu and Seating (sc-174312)', () => {
  it('lists the product’s areas in its order at 1280 × 800, and Service opens inside the event', async () => {
    atWideWidth();
    const router = open(`/demo/events/${WEDDING}`);
    await screen.findByRole('main', {}, WAIT);
    expect(areasIn(sidebar())).toEqual(ORDER);

    fireEvent.click(within(sidebar()).getByRole('link', { name: 'Service' }));
    await screen.findByRole('heading', { level: 1, name: 'Service' }, WAIT);
    expect(router.state.location.pathname).toBe(`/demo/events/${WEDDING}/service`);
    expect(
      within(sidebar()).getByRole('link', { name: 'Service' }).getAttribute('aria-current'),
    ).toBe('page');
    expect(screen.getByRole('button', { name: 'Start service' })).toBeTruthy();
    expect(document.querySelector('.hig-side')).toBeNull();

    fireEvent.click(within(sidebar()).getByRole('link', { name: 'Menu' }));
    expect(router.state.location.pathname).not.toBe(`/demo/events/${WEDDING}/service`);
    fireEvent.click(within(sidebar()).getByRole('link', { name: 'Service' }));
    expect(router.state.location.pathname).toBe(`/demo/events/${WEDDING}/service`);
  });

  it('names the event it opened from in Service’s header', async () => {
    atWideWidth();
    const other = 'evt-ireti-2';
    const name = sampleEvent(other)?.name ?? '';
    expect(name).not.toBe(NAME);
    open(`/demo/events/${other}/service`);
    const header = (await screen.findByRole('heading', { level: 1, name: 'Service' }, WAIT))
      .parentElement!;
    expect(within(header).getByText(name)).toBeTruthy();
    expect(within(header).queryByText(NAME)).toBeNull();
  });

  it('draws the event’s top band above Service’s header, as the product’s Service page', async () => {
    atWideWidth();
    open(`/demo/events/${WEDDING}/service`);
    await screen.findByRole('heading', { level: 1, name: 'Service' }, WAIT);
    const crumb = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(crumb).getByRole('link', { name: 'Events' }).getAttribute('href')).toBe(
      '/demo/events',
    );
    expect(within(crumb).getByRole('link', { name: NAME }).getAttribute('href')).toBe(
      `/demo/events/${WEDDING}`,
    );
    expect(within(crumb).getByText('Service').closest('li')?.getAttribute('aria-current')).toBe(
      'page',
    );
    expect(screen.getByRole('button', { name: /^Notifications/u })).toBeTruthy();
  });

  it('lists Service in the Menu sheet at 390 px, and closes the sheet on the way in', async () => {
    atPhoneWidth();
    const router = open(`/demo/events/${WEDDING}`);
    await screen.findByRole('main', {}, WAIT);
    fireEvent.click(within(sidebar()).getByRole('button', { name: HW.menu, expanded: false }));
    const sheet = screen.getByRole('dialog', { name: HW.menu });
    expect(areasIn(within(sheet).getByRole('navigation', { name: NAME }))).toEqual(ORDER);

    fireEvent.click(within(sheet).getByRole('link', { name: 'Service' }));
    await screen.findByRole('heading', { level: 1, name: 'Service' }, WAIT);
    expect(router.state.location.pathname).toBe(`/demo/events/${WEDDING}/service`);
    expect(screen.queryByRole('dialog', { name: HW.menu })).toBeNull();

    fireEvent.click(within(sidebar()).getByRole('button', { name: HW.menu, expanded: false }));
    const again = screen.getByRole('dialog', { name: HW.menu });
    expect(within(again).getByRole('link', { name: 'Service' }).getAttribute('aria-current')).toBe(
      'page',
    );
  });
});
