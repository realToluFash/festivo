import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const AT = '/demo/events/evt-wed-4/seating';

async function seating(state: string) {
  cleanup();
  render(
    <RouterProvider
      router={createMemoryRouter(routes, { initialEntries: [`${AT}?state=${state}`] })}
    />,
  );
  await screen.findByRole('heading', { level: 1, name: 'Seating' }, WAIT);
}

function panel(): HTMLElement {
  return screen.getByRole('complementary', { name: 'Panel' });
}

function cancel() {
  const bar = screen.getByText(/^Now pick a table for /u).closest('.st-bar');

  expect(bar).not.toBeNull();
  fireEvent.click(within(bar as HTMLElement).getByRole('button', { name: 'Cancel' }));
}

async function focusOn(check: (at: Element) => boolean) {
  await waitFor(() => {
    expect(screen.queryByText(/^Now pick a table for /u)).toBeNull();
    expect(document.activeElement).not.toBe(document.body);
    expect(check(document.activeElement!)).toBe(true);
  });
}

const onChair = (at: string) => (one: Element) => one.getAttribute('data-chair') === at;
const onParty = (id: string) => (one: Element) =>
  one.getAttribute('data-party') === id && panel().contains(one);
const onSeatTab = (one: Element) => one.id === 'st-tab-seat';
const onTable = (id: string) => (one: Element) => one.getAttribute('data-item') === id;
const onListTable = (id: string) => (one: Element) =>
  one.getAttribute('data-table') === id && one.closest('.st-table') != null;

function hideFromTray() {
  fireEvent.change(within(panel()).getByRole('searchbox', { name: 'Search by name' }), {
    target: { value: 'Nobody by this name' },
  });
}

beforeEach(() => {
  __setConfig({ ...tested, environment: 'development' });
  resetSample();
});

describe('Cancel on a pick puts focus on the guest it named (sc-112706)', () => {
  it('on the Floor plan', SLOW, async () => {
    await seating('tableGuests');
    fireEvent.click(within(panel()).getByRole('button', { name: /^Seat 3 Funmi Adeyemi/u }));
    cancel();
    await focusOn(onChair('t4:2'));

    await seating('picked');
    cancel();
    await focusOn(onParty('kwame'));

    await seating('picked');
    hideFromTray();
    cancel();
    await focusOn(onSeatTab);
  });

  it('on the Floor plan below 50%, where the chair is not drawn: their table', SLOW, async () => {
    await seating('tableGuests');
    fireEvent.click(within(panel()).getByRole('button', { name: /^Seat 3 Funmi Adeyemi/u }));
    const zoomOut = screen.getByRole('button', { name: 'Zoom out' });

    while (zoomOut.getAttribute('aria-disabled') !== 'true') fireEvent.click(zoomOut);
    expect(document.querySelector('[data-chair="t4:2"]')).toBeNull();
    cancel();
    await focusOn(onTable('t4'));
  });

  it('on Tables', SLOW, async () => {
    await seating('tablesMoving');
    cancel();
    await focusOn(onChair('t4:2'));

    await seating('tablesPicked');
    cancel();
    await focusOn(onParty('kwame'));

    await seating('tablesPicked');
    hideFromTray();
    cancel();
    await focusOn(onSeatTab);
  });

  it('on the List, and from the Cancel beside Swap with', SLOW, async () => {
    await seating('listMoving');
    cancel();
    await focusOn(onChair('t7:0'));

    await seating('listMoving');
    fireEvent.click(document.querySelector('.st-table [data-table="t7"]')!);
    expect(document.querySelector('[data-chair="t7:0"]')).toBeNull();
    cancel();
    await focusOn(onListTable('t7'));

    await seating('listOpen');
    cancel();
    await focusOn(onParty('kwame'));

    await seating('listOpen');
    hideFromTray();
    cancel();
    await focusOn(onSeatTab);

    await seating('listSwap');
    const swap = screen.getAllByRole('button', { name: /^Swap with /u })[0]!.closest('td');

    fireEvent.click(within(swap!).getByRole('button', { name: 'Cancel' }));
    await focusOn(onParty('lucia'));
  });

  it('keeps Esc as it was: the pick drops and focus stays put', SLOW, async () => {
    await seating('tablesMoving');
    const chair = screen.getByRole('button', { name: 'Table 4, Seat 3, Funmi Adeyemi' });

    chair.focus();
    fireEvent.keyDown(chair, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByText(/^Now pick a table for /u)).toBeNull());
    expect(document.activeElement).toBe(chair);
  });
});
