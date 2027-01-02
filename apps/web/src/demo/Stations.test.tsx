import { fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { cssRule, mediaBlock, stylesheet } from '../test-styles.ts';
import { LONG_LEAD } from './stations.ts';

const tested = config();

beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
afterEach(() => __setConfig(tested));

async function open(state: string): Promise<void> {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/demo/events/evt-wed-4/staff/stations?state=${state}`],
  });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: 'Staff' }, { timeout: 8000 });
}

const button = (name: string) => screen.queryByRole('button', { name });
const status = () => screen.getAllByRole('status').find((one) => one.classList.contains('mn-said'));

describe('/demo/events/evt-wed-4/staff/stations (sc-3910)', () => {
  it('puts the Pass first with no Rename or Remove, and names sections with their table count', async () => {
    await open('populated');
    const places = screen.getByRole('region', { name: 'Places' });
    expect(within(places).getAllByRole('heading', { level: 3 })[0]?.textContent).toContain('Pass');
    expect(button('Rename Pass')).toBeNull();
    expect(button('Remove Pass…')).toBeNull();
    expect(button('Rename Grill')).toBeTruthy();
    expect(screen.getByText('Section A · 6 tables')).toBeTruthy();
    expect(screen.getByText('Section B · 1 table')).toBeTruthy();
    expect(screen.getByText('Section C · No tables yet')).toBeTruthy();
    expect(screen.getByText('2 people · Serves 3 items')).toBeTruthy();
  });

  it('offers places only for Served from, the Pass first, and joins the walking order', async () => {
    await open('populated');
    const select = screen.getByRole('combobox', { name: 'Served from, Salad, Main' });
    const options = within(select)
      .getAllByRole('option')
      .map((one) => one.textContent);
    expect(options[0]).toBe('Pass');
    expect(options.some((one) => one?.startsWith('Section'))).toBe(false);
    fireEvent.change(select, { target: { value: 'stage' } });
    expect(status()?.textContent).toBe(
      'Salad is served from Stage. Stage joins the walking order at stop 5.',
    );
    const walk = screen.getByRole('list', { name: 'Walking order' });
    expect(within(walk).getAllByRole('listitem').at(-1)?.textContent).toContain('Stage');
  });

  it('moves a stop, announces it, and has no Move up first nor Move down last', async () => {
    await open('populated');
    expect(button('Move up, Kitchen')).toBeNull();
    expect(button('Move down, Pastry')).toBeNull();
    fireEvent.click(button('Move up, Grill') as HTMLElement);
    expect(status()?.textContent).toBe('Grill moved to stop 2 of 4.');
    expect(document.activeElement).toBe(button('Move down, Grill'));
  });

  it('reads the empty states', async () => {
    await open('courseEmpty');
    expect(screen.getByText('No dishes on this course yet.')).toBeTruthy();
  });

  it('reads a menu with no courses and a walking order of the Pass alone', async () => {
    await open('noCourses');
    expect(screen.getByText('This event’s menu has no courses yet.')).toBeTruthy();
    expect(screen.getByText('Every item is served from the Pass.')).toBeTruthy();
  });

  it('asks before removing a place and sends its items to the Pass', async () => {
    await open('removeBoth');
    expect(
      screen.getByText(
        'Remove Grill? 2 people lose their station, and its 3 items go to the Pass.',
      ),
    ).toBeTruthy();
    fireEvent.click(button('Remove Grill') as HTMLElement);
    expect(status()?.textContent).toBe('Grill removed. 2 people have no station now.');
    expect(
      (screen.getByRole('combobox', { name: 'Served from, Chicken, Main' }) as HTMLSelectElement)
        .value,
    ).toBe('pass');
  });

  it('refuses a blank or taken name and sends nothing', async () => {
    await open('addBlank');
    expect(screen.getByText('Enter a name for the station.')).toBeTruthy();
    const name = screen.getByRole('textbox', { name: 'Name' });
    fireEvent.change(name, { target: { value: 'Bar' } });
    fireEvent.click(button('Add place') as HTMLElement);
    expect(screen.getByText('This event already has a place called Bar.')).toBeTruthy();
    expect(document.activeElement).toBe(name);
    fireEvent.change(name, { target: { value: 'Cloakroom' } });
    fireEvent.click(button('Add place') as HTMLElement);
    expect(status()?.textContent).toBe('Cloakroom added. Nobody is on it yet.');
  });

  it('shows everything as text without staff.manage', async () => {
    await open('readOnly');
    expect(screen.queryAllByRole('combobox')).toHaveLength(0);
    expect(button('Move up, Grill')).toBeNull();
    expect(button('People and lead for Grill')).toBeNull();
    expect(button('Add a place')).toBeNull();
  });

  it('has no Stations tonight while planning', async () => {
    await open('populated');
    expect(screen.queryByRole('region', { name: 'Stations tonight' })).toBeNull();
  });

  it('shows who is on each station during service, and Nobody on one with nobody on shift', async () => {
    await open('tonight');
    const tonight = screen.getByRole('region', { name: 'Stations tonight' });
    expect(within(tonight).getByText('Who is on shift at each station now, 21:30.')).toBeTruthy();
    expect(within(tonight).getByText('Nobody on Door')).toBeTruthy();
    expect(within(tonight).getByText('Nobody on Section C')).toBeTruthy();
    const bar = within(tonight).getByRole('list', { name: 'On Bar now' });
    expect(within(bar).getByText('Sade Lawal')).toBeTruthy();
    expect(within(bar).getAllByText('16:00 to 01:00')).toHaveLength(2);
    expect(within(bar).getByText('Lead')).toBeTruthy();
    const places = screen.getByRole('region', { name: 'Places' });
    expect(within(places).queryByText('Nobody on Door')).toBeNull();
  });

  it('shows a person put on a station at once', async () => {
    await open('tonightPeople');
    const tonight = screen.getByRole('region', { name: 'Stations tonight' });
    expect(within(tonight).getByText('Nobody on Door')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Put Emeka Obi on Door' }));
    expect(within(tonight).queryByText('Nobody on Door')).toBeNull();
    const door = within(tonight).getByRole('list', { name: 'On Door now' });
    expect(within(door).getByText('Emeka Obi')).toBeTruthy();
  });

  it('keeps a section’s table count on its heading and names it plainly in a sentence', async () => {
    await open('populated');
    fireEvent.click(button('People and lead for Section A') as HTMLElement);
    expect(screen.getAllByText('Section A · 6 tables').length).toBeGreaterThan(1);
    expect(screen.getAllByText('Waiter · 17:00 to 00:00 · On Section A').length).toBeGreaterThan(0);
    fireEvent.click(button('Move Tolu Bello from Door to Section A') as HTMLElement);
    expect(status()?.textContent).toBe('Tolu Bello moved from Door to Section A.');
  });
});

describe('A course fired during service (sc-4009)', () => {
  it('shows a fired course’s Served from and the walking order as text', async () => {
    await open('fired');
    expect(
      screen.queryByRole('combobox', { name: 'Served from, Canapé selection, Starter' }),
    ).toBeNull();
    expect(screen.getByRole('combobox', { name: 'Served from, Rice, Main' })).toBeTruthy();
    expect(screen.getAllByText('Fired at 19:42. This can’t change during service.')).toHaveLength(
      2,
    );
    expect(button('Move up, Grill')).toBeNull();
    expect(button('Move down, Kitchen')).toBeNull();
  });

  it('dates the walking order from the first fire', async () => {
    await open('firedTwo');
    expect(screen.getAllByText('Fired at 19:42. This can’t change during service.')).toHaveLength(
      2,
    );
    expect(screen.getAllByText('Fired at 20:41. This can’t change during service.')).toHaveLength(
      1,
    );
    expect(screen.queryByRole('combobox', { name: 'Served from, Rice, Main' })).toBeNull();
    expect(screen.getByRole('combobox', { name: 'Served from, Ice cream, Dessert' })).toBeTruthy();
  });
});

describe('Stations at 400% zoom (sc-213934)', () => {
  it('drops Add a place under its text when the two do not fit, as the product does', async () => {
    await open('populated');
    expect(button('Add a place')?.closest('.sn .sn-card-top > .desk-text')).toBeTruthy();

    const narrow = mediaBlock('(width <= 720px)', stylesheet(import.meta.dirname, 'stations.css'));
    expect(cssRule('.sn .sn-card-top', narrow)).toContain('flex-wrap: wrap;');
    expect(cssRule('.sn .sn-card-top > .sn-card-names', narrow)).toContain('flex-basis: 12rem;');
  });
});

describe('The Lead badge on a narrow row (sc-221302)', () => {
  it('names the badge once, on the lead’s row alone, for a name of 50 characters', async () => {
    await open('longLead');
    expect(LONG_LEAD.name).toHaveLength(50);
    const row = screen.getAllByText(LONG_LEAD.name)[0]?.closest('li');
    expect(row?.querySelector('.sn-lead')?.textContent).toBe('Lead');
    const other = screen.getAllByText('Yinka Hassan')[0]?.closest('li');
    expect(other?.querySelector('.sn-lead')).toBeNull();
  });

  it('wraps the badge under the name whole, never inside its word', () => {
    const sheet = stylesheet(import.meta.dirname, 'stations.css');
    expect(cssRule('.sn-person', sheet)).toContain('flex-wrap: wrap;');
    expect(cssRule('.sn-person', sheet)).toContain('max-width: 100%;');
    expect(cssRule('.sn-lead', sheet)).toContain('white-space: nowrap;');
  });

  it('lists a station’s people by shift start, then name, wherever the lead falls', async () => {
    await open('populated');
    const names = (label: string) =>
      [...screen.getByRole('list', { name: label }).querySelectorAll('.sn-person-name')].map(
        (one) => one.textContent,
      );
    expect(names('People on Pass')).toEqual(['Ronke Alade', 'Yinka Hassan']);
    expect(names('People on Bar')).toEqual(['Bola Ajayi', 'Sade Lawal']);
    expect(names('People on Section A')).toEqual(['Chidi Okafor', 'Grace Udo', 'Kunle Ajayi']);
    fireEvent.click(button('People and lead for Bar') as HTMLElement);
    fireEvent.click(button('Move Gbenga Salami from Grill to Bar') as HTMLElement);
    expect(names('People on Bar')).toEqual(['Gbenga Salami', 'Bola Ajayi', 'Sade Lawal']);
  });

  it('names both days of a shift past midnight, and lets that time wrap inside its row', async () => {
    await open('datedShift');
    const row = screen.getAllByText('Ronke Alade')[0]?.closest('li');
    expect(row?.querySelector('.sn-time')?.textContent).toBe(
      'Fri 6 Nov, 16:00 to Sat 7 Nov, 00:00',
    );
    expect(row?.querySelector('.sn-lead')?.textContent).toBe('Lead');
    const sheet = stylesheet(import.meta.dirname, 'stations.css');
    const time = cssRule('.sn-time', sheet);
    expect(time).toContain('font-variant-numeric: tabular-nums;');
    expect(time).not.toContain('nowrap');
  });
});
