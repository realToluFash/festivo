import { fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const tested = config();

beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
afterEach(() => __setConfig(tested));

async function open(state: string): Promise<void> {
  const router = createMemoryRouter(routes, { initialEntries: [`/demo/queue?state=${state}`] });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: 'Service' }, { timeout: 8000 });
}

const queue = () => screen.queryByRole('region', { name: 'Queue' });
const names = () =>
  within(queue() as HTMLElement)
    .getAllByRole('listitem')
    .map((row) => row.querySelector('strong')?.textContent);
const button = (name: string) => screen.queryByRole('button', { name });

describe('/demo/queue (sc-36033)', () => {
  it('numbers the rows in words as well, with no way up from the first or down from the last', async () => {
    await open('populated');
    expect(names()).toEqual([
      'Table 2',
      'Table 4',
      'Table 5',
      'Table 10',
      'Row C',
      'Seats 1 to 10',
    ]);
    expect(within(queue() as HTMLElement).getByText(/1 of 6\./)).toBeTruthy();
    expect(button('Bring Table 2 forward')).toBeNull();
    expect(button('Move Table 2 up')).toBeNull();
    expect(button('Move Seats 1 to 10 down')).toBeNull();
    expect(button('Move Table 2 down')).toBeTruthy();
  });

  it('brings a table forward, says where it went, and keeps focus on its controls', async () => {
    await open('populated');
    fireEvent.click(button('Bring Table 4 forward') as HTMLElement);
    expect(names()[0]).toBe('Table 4');
    expect(screen.getByText('Table 4 moved to 1 of 6').getAttribute('aria-live')).toBe('polite');
    expect(document.activeElement).toBe(button('Move Table 4 down'));
  });

  it('never tells the lead of their own change', async () => {
    await open('waiterNotice');
    expect(names()[0]).toBe('Table 5');
    expect(screen.queryByText(/Moved up by/)).toBeNull();
  });

  it('refuses a change offline with the line, and changes nothing', async () => {
    await open('populated');
    fireEvent.click(screen.getByRole('button', { name: 'Go offline' }));
    fireEvent.click(button('Move Table 4 up') as HTMLElement);
    expect(names()[0]).toBe('Table 2');
    expect(within(queue() as HTMLElement).getByRole('status').textContent).toBe(
      'Changing the queue needs a connection.',
    );
  });

  it('keeps Save shut until a table is placed, then saves the built queue', async () => {
    await open('buildEmpty');
    const shut = screen.getByRole('button', { name: 'Tap a table to start' });
    expect(shut.getAttribute('aria-disabled')).toBe('true');
    expect(shut.previousElementSibling?.textContent).toBe('Cancel');
    fireEvent.click(shut);
    expect(button('Tap a table to start')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Table 19, not placed yet' }));
    expect(
      screen
        .getByRole('button', { name: 'Table 19, number 1 in the new queue' })
        .getAttribute('aria-pressed'),
    ).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Save the queue · Table 19 first' }));
    expect(names()[0]).toBe('Table 19');
    expect(screen.getByText('Section D queue saved · Table 19 is next')).toBeTruthy();
  });

  it('says another lead changed the queue when a save is refused with 412', async () => {
    await open('conflict');
    expect(
      screen.getByText('Tobi Adeyemi changed this queue while you were building it.'),
    ).toBeTruthy();
  });

  it('walks Section A from before Start service to a later course, a queue being built kept', async () => {
    await open('beforeBuild');
    const onIt = () => screen.getByRole('region', { name: 'On it' }).textContent;
    const step = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
    const placed = () => button('Table 5, number 1 in the new queue');
    expect(onIt()).toBe('On itKAKunle Ajayi');
    expect(placed()?.textContent).toBe('1Table 5');

    step('Start service on another device');
    expect(screen.getByText('Connected · up to date at 20:41')).toBeTruthy();
    expect(placed()).toBeTruthy();
    expect(onIt()).toBe('On itKAKunle Ajayi');

    step('Section B gets its first order');
    expect(onIt()).toBe('On itKAKunle Ajayi');
    step('Section A gets its first order');
    expect(onIt()).toBe('On itKAKunle AjayiNext: Table 2');
    step('Section A is all served');
    expect(onIt()).toBe('On itKAKunle AjayiNobody left to serve');
    step('Next course, no orders in Section A');
    expect(onIt()).toBe('On itKAKunle AjayiNobody left to serve');
    expect(screen.getByText('That was the last step.')).toBeTruthy();
    expect(document.activeElement).toBe(button('Start again'));
    expect(placed()).toBeTruthy();
  });

  it('leaves no empty line where a table’s count was', async () => {
    await open('beforeStart');
    const rows = within(queue() as HTMLElement).getAllByRole('listitem');
    expect(rows[1]?.textContent).toBe('22 of 6. Table 4');
    expect(rows.flatMap((row) => [...row.querySelectorAll('.queue-meta')])).toEqual([]);
  });

  it('draws a one-table section with no controls and no Build the queue', async () => {
    await open('oneTable');
    expect(names()).toEqual(['Table 12']);
    expect(within(queue() as HTMLElement).queryAllByRole('button')).toHaveLength(0);
  });

  it('draws no Queue for a section with no tables', async () => {
    await open('noTables');
    expect(queue()).toBeNull();
    expect(
      screen.getByText(
        'No tables in Section E yet. A table added to it joins the end of its queue.',
      ),
    ).toBeTruthy();
  });
});
