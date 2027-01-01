import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { cssRule, stylesheet } from '../test-styles.ts';

const tested = config();

beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
afterEach(() => __setConfig(tested));

async function open(state: string): Promise<void> {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/demo/service-room?state=${state}`],
  });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: 'Service' }, { timeout: 8000 });
}

const button = (name: string | RegExp) => screen.queryByRole('button', { name });
const panel = () => screen.getByRole('complementary', { name: /^Table/ });
const NINE =
  'Table 9, Behind, 22 minutes, request open, 10 covers, 2 flagged guests still to serve';

describe('/demo/service-room (sc-4026)', () => {
  it('opens on the plan with Behind, no Late, and the long flagged phrase as the tile’s name', async () => {
    await open('populated');
    expect(button('Plan')?.getAttribute('aria-pressed')).toBe('true');
    expect(button(NINE)).toBeTruthy();
    expect(screen.queryByText(/\blate\b/i)).toBeNull();
    expect(screen.getByText('Section C · Nobody on it')).toBeTruthy();
    expect(screen.getByText('Section B · Funmi Bakare, Grace Udo')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Alerts' })).toBeTruthy();
  });

  it('opens a table’s panel in the AC’s order from Go to table', async () => {
    await open('populated');
    const alerts = screen.getByRole('region', { name: 'Alerts' });
    fireEvent.click(
      within(alerts).getAllByRole('button', { name: 'Go to table' })[0] as HTMLElement,
    );
    const p = panel();
    const headings = within(p)
      .getAllByRole('heading', { level: 3 })
      .map((h) => h.textContent);
    expect(headings).toEqual([
      'Flagged guests',
      'Requests · 4',
      'Trays',
      'Seats',
      'Closed at this table',
    ]);
    expect(
      within(p).getAllByText('Could the blind behind them come down a little?')[0],
    ).toBeTruthy();
    expect(document.activeElement?.id).toBe('sr-panel-title');
  });

  it('closes the panel on Escape and puts focus back on the table', async () => {
    await open('populated');
    const alerts = screen.getByRole('region', { name: 'Alerts' });
    fireEvent.click(
      within(alerts).getAllByRole('button', { name: 'Go to table' })[0] as HTMLElement,
    );
    const title = within(panel()).getByRole('heading', { level: 2 }).textContent ?? '';
    fireEvent.keyDown(panel(), { key: 'Escape' });
    expect(screen.queryByRole('complementary', { name: /^Table/ })).toBeNull();
    expect(document.activeElement?.getAttribute('data-table')).toBe(title.replace('Table ', ''));
  });

  it('sorts the list by Wait, then reverses it, with aria-sort', async () => {
    await open('list');
    const wait = screen.getByRole('columnheader', { name: /Wait/ });
    fireEvent.click(within(wait).getByRole('button'));
    expect(wait.getAttribute('aria-sort')).toBe('descending');
    const first = () => screen.getAllByRole('row')[1];
    expect(within(first() as HTMLElement).getByText('Table 9')).toBeTruthy();
    fireEvent.click(within(wait).getByRole('button'));
    expect(wait.getAttribute('aria-sort')).toBe('ascending');
    expect(within(first() as HTMLElement).getByText('Nothing waiting')).toBeTruthy();
  });

  it('names each List value by its column to a screen reader once, in blocks or in a table (sc-215199)', async () => {
    await open('list');
    const row = screen.getAllByRole('row')[1] as HTMLElement;
    expect(within(row).getAllByRole('cell')).toHaveLength(6);
    expect(
      [...row.querySelectorAll('.sr-label')].map((l) => [
        l.textContent,
        l.getAttribute('aria-hidden'),
      ]),
    ).toEqual(['Section', 'Covers', 'State', 'Wait', 'On it'].map((word) => [word, 'true']));
  });

  it('writes List’s table roles out, which stacked rows would otherwise lose (sc-215199)', async () => {
    await open('list');
    const table = screen.getByRole('table');
    const roles = (selector: string) => [
      ...new Set([...table.querySelectorAll(selector)].map((e) => e.getAttribute('role'))),
    ];
    expect(table.getAttribute('role')).toBe('table');
    expect(roles('thead, tbody')).toEqual(['rowgroup']);
    expect(roles('tr')).toEqual(['row']);
    expect(roles('th')).toEqual(['columnheader']);
    expect(roles('td')).toEqual(['cell']);
  });

  it('brings an opened table’s panel into view only where it stands under the room (sc-215199)', async () => {
    const seen: string[] = [];
    const before = Element.prototype.scrollIntoView;
    const side = document.createElement('style');
    document.head.append(side);
    Element.prototype.scrollIntoView = function (this: Element) {
      seen.push(this.className);
    };
    try {
      await open('populated');
      side.textContent = '.sr-side { position: sticky; }';
      fireEvent.click(button(NINE) as HTMLElement);
      expect(seen).toEqual([]);
      expect(document.activeElement?.id).toBe('sr-panel-title');

      fireEvent.click(button('Close') as HTMLElement);
      side.textContent = '.sr-side { position: static; }';
      fireEvent.click(button(NINE) as HTMLElement);
      expect(seen).toEqual(['hig-card sr-side sr-panel']);
    } finally {
      Element.prototype.scrollIntoView = before;
      side.remove();
    }
  });

  it('takes a request nobody has, which also offers Done', async () => {
    await open('reqNobody');
    const card = within(panel())
      .getByText('A high chair for seat 6, please.')
      .closest('li') as HTMLElement;
    expect(
      within(card)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['I’ll do it', 'Done', 'Decline']);
    fireEvent.click(within(card).getByRole('button', { name: 'I’ll do it' }));
    expect(within(card).getByText(/You’re on it/)).toBeTruthy();
    expect(within(card).getByRole('button', { name: 'Done' })).toBeTruthy();
  });

  it('refuses a blank decline and moves focus to the field', async () => {
    await open('reqNobody');
    const card = within(panel())
      .getByText('A high chair for seat 6, please.')
      .closest('li') as HTMLElement;
    fireEvent.click(within(card).getByRole('button', { name: 'Decline' }));
    expect(within(card).getByLabelText('Why it can’t be done').getAttribute('maxlength')).toBe(
      '200',
    );
    fireEvent.click(within(card).getByRole('button', { name: 'Decline request' }));
    expect(within(card).getByText('Say why it can’t be done')).toBeTruthy();
    expect(document.activeElement?.getAttribute('aria-invalid')).toBe('true');
  });

  it('focuses the notice of an I’ll do it refused by a close, under Closed at this table (sc-215491)', async () => {
    await open('reqNobody');
    fireEvent.click(button('Someone closed it first') as HTMLElement);
    fireEvent.click(within(panel()).getByRole('button', { name: 'I’ll do it' }));
    const line = 'Not taken. Grace Udo closed this request at 20:23.';
    expect(document.activeElement?.textContent).toBe(line);
    const part = within(panel())
      .getByRole('heading', { name: 'Closed at this table' })
      .closest('section') as HTMLElement;
    expect(within(part).getByText(line)).toBeTruthy();
    expect(within(panel()).queryByRole('button', { name: 'I’ll do it' })).toBeNull();
  });

  it('moves a request closed first to Closed, with the notice focused', async () => {
    await open('reqOther');
    fireEvent.click(button('Someone closed it first') as HTMLElement);
    const card = within(panel())
      .getAllByText('Could the blind behind them come down a little?')[0]
      ?.closest('li') as HTMLElement;
    fireEvent.click(within(card).getByRole('button', { name: 'Done' }));
    expect(document.activeElement?.textContent).toBe(
      'Not closed. Grace Udo closed this request at 20:23.',
    );
  });

  it('says Someone in the closed rows whose closer’s name was erased, with the reason kept', async () => {
    await open('closedUnnamed');
    const p = within(panel());
    expect(p.getByText('Done · Someone · 20:09')).toBeTruthy();
    const declined = p.getByText('Declined · Someone · 20:11').closest('li') as HTMLElement;
    expect(within(declined).getByText('Why: The band’s level is set by the couple.')).toBeTruthy();
  });

  it('says Someone in the focused notice when the closer’s name was erased', async () => {
    await open('reqOther');
    fireEvent.click(button('Closed first, the closer’s name erased') as HTMLElement);
    const card = within(panel())
      .getAllByText('Could the blind behind them come down a little?')[0]
      ?.closest('li') as HTMLElement;
    fireEvent.click(within(card).getByRole('button', { name: 'Done' }));
    expect(document.activeElement?.textContent).toBe(
      'Not closed. Someone closed this request at 20:23.',
    );
    expect(within(panel()).getByText('Done · Someone · 20:23')).toBeTruthy();
  });

  it('keeps the notice’s warning icon its own size, however long the words beside it (sc-215200)', () => {
    const css = stylesheet(import.meta.dirname, 'serviceRoom.css');
    expect(cssRule('.sr-notice > svg', css)).toContain('flex: none;');
  });

  it('refuses every request button offline', async () => {
    await open('offline');
    const card = within(panel())
      .getByText('A high chair for seat 6, please.')
      .closest('li') as HTMLElement;
    fireEvent.click(within(card).getByRole('button', { name: 'I’ll do it' }));
    const refused =
      'Taking, finishing and declining a request need a connection. Nothing is kept to send later.';
    expect(screen.getAllByText(refused).length).toBeGreaterThan(0);
  });

  it('shows no buttons and no Alerts without service.manage', async () => {
    await open('noManage');
    expect(within(panel()).queryByRole('button', { name: /I’ll do it|Done|Decline/ })).toBeNull();
    expect(
      screen.getByText('Only someone who can run the floor handles requests on any table.'),
    ).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Alerts' })).toBeNull();
  });

  it('opens on the list when the venue has no floor plan', async () => {
    await open('noPlan');
    expect(button('List')?.getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('list', { name: 'Sections' })).toBeNull();
    expect(
      screen.getByText('Tables show here once they’re added to the event’s seating plan.'),
    ).toBeTruthy();
    fireEvent.click(button('Plan') as HTMLElement);
    expect(screen.getByText('No floor plan for this venue')).toBeTruthy();
    fireEvent.click(button('Show the list') as HTMLElement);
    expect(button('List')?.getAttribute('aria-pressed')).toBe('true');
  });

  it('puts the not-started bar in the header, Start service for a manager only, dashed offline', async () => {
    await open('notStarted');
    const header = () =>
      screen.getByRole('heading', { level: 1, name: 'Service' }).closest('header') as HTMLElement;
    expect(within(header()).getByText('Service hasn’t started')).toBeTruthy();
    const start = () => within(header()).queryByRole('button', { name: 'Start service' });
    expect(start()?.hasAttribute('aria-disabled')).toBe(false);

    fireEvent.click(button('Go offline') as HTMLElement);
    expect(start()?.getAttribute('aria-disabled')).toBe('true');
    expect(within(header()).getByText('Starting service needs a connection.')).toBeTruthy();

    fireEvent.click(button('View without service.manage') as HTMLElement);
    expect(within(header()).getByText('Service hasn’t started')).toBeTruthy();
    expect(start()).toBeNull();
  });

  it('draws every state', async () => {
    for (const state of [
      'notStarted',
      'loading',
      'panelHeld',
      'panelPaused',
      'earlier',
      'refusedStage',
      'refusedDish',
      'alertsEmpty',
    ]) {
      await open(state);
      expect(screen.getByRole('heading', { level: 1, name: 'Service' })).toBeTruthy();
      cleanup();
    }
  });

  it('makes the plan one Tab stop that the arrow keys, Home and End move through', async () => {
    await open('populated');
    const tile = (n: number) =>
      document.querySelector<HTMLButtonElement>(
        `.sr-plan [data-table="${n}"]`,
      ) as HTMLButtonElement;
    const stops = [...document.querySelectorAll('.sr-plan button')].filter(
      (b) => b.getAttribute('tabindex') !== '-1',
    );
    expect(stops).toEqual([tile(1)]);

    tile(1).focus();
    fireEvent.keyDown(tile(1), { key: 'ArrowUp' });
    expect(document.activeElement).toBe(tile(1));
    fireEvent.keyDown(tile(1), { key: 'ArrowRight' });
    expect(document.activeElement).toBe(tile(2));
    fireEvent.keyDown(tile(2), { key: 'End' });
    expect(document.activeElement).toBe(tile(18));
    fireEvent.keyDown(tile(18), { key: 'ArrowDown' });
    expect(document.activeElement).toBe(tile(18));
    fireEvent.keyDown(tile(18), { key: 'Home' });
    expect(document.activeElement).toBe(tile(1));
    fireEvent.keyDown(tile(1), { key: 'ArrowDown' });
    fireEvent.keyDown(tile(2), { key: 'ArrowDown' });
    expect(document.activeElement).toBe(tile(3));

    const alerts = screen.getByRole('region', { name: 'Alerts' });
    (within(alerts).getAllByRole('button')[0] as HTMLElement).focus();
    expect(tile(3).getAttribute('tabindex')).toBe('0');
    expect(tile(1).getAttribute('tabindex')).toBe('-1');

    fireEvent.click(tile(9));
    expect(tile(9).getAttribute('tabindex')).toBe('0');
    expect(tile(3).getAttribute('tabindex')).toBe('-1');
  });
});
