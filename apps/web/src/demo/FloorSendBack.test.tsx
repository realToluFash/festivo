import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';

const tested = config();
const SLOW = { timeout: 20000 };

function openFloor(state: string) {
  render(
    <RouterProvider
      router={createMemoryRouter(routes, { initialEntries: [`/demo/floor?state=${state}`] })}
    />,
  );
}

async function openTable() {
  openFloor('table');
  await screen.findByRole('heading', { level: 1, name: 'Table 6' }, { timeout: 8000 });
}

function pressSendBack(): HTMLElement {
  const button = screen.getAllByRole('button', { name: 'Send back' })[4]!;
  fireEvent.click(button);

  return button;
}

function sendWrongDish() {
  pressSendBack();
  const sheet = within(screen.getByRole('dialog'));
  fireEvent.click(sheet.getByRole('radio', { name: 'Wrong dish' }));
  fireEvent.click(sheet.getByRole('button', { name: 'Send back' }));
}

describe('Floor stays put while Send back is open (sc-216357)', () => {
  beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('gives focus back without scrolling, by Cancel and by a tap outside', SLOW, async () => {
    await openTable();
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');

    const button = pressSendBack();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(button);
    expect(focus).toHaveBeenLastCalledWith({ preventScroll: true });

    pressSendBack();
    fireEvent.click(document.querySelector('.flr-scrim')!);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(focus).toHaveBeenLastCalledWith({ preventScroll: true });
  });

  it('records a return on the plate, and undoes it', SLOW, async () => {
    await openTable();
    pressSendBack();
    const sheet = within(screen.getByRole('dialog', { name: 'Send back Goat curry?' }));
    const send = sheet.getByRole('button', { name: 'Send back' });

    expect((send as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(sheet.getByRole('radio', { name: 'Wrong dish' }));
    fireEvent.click(send);

    expect(screen.getByText('Sent back · Wrong dish · Goat curry')).toBeDefined();
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
    fireEvent.click(screen.getByRole('button', { name: /^Undo Sent back: Kemi Oke/ }));
    expect(screen.queryByText('Sent back · Wrong dish · Goat curry')).toBeNull();
  });

  it('chooses one reason at a time, and Allergy concern from its hint', SLOW, async () => {
    await openTable();
    pressSendBack();
    const sheet = within(screen.getByRole('dialog'));
    const chosen = () =>
      sheet
        .getAllByRole<HTMLInputElement>('radio')
        .filter((radio) => radio.checked)
        .map((radio) => radio.closest('label')?.querySelector('.flr-strong')?.textContent);

    expect(chosen()).toEqual([]);
    fireEvent.click(sheet.getByText('Dropped'));
    expect(chosen()).toEqual(['Dropped']);
    fireEvent.click(sheet.getByText('Also alerts the floor lead, Ngozi Eze.'));
    expect(chosen()).toEqual(['Allergy concern']);
  });

  it('opens on the sheet from its own link', SLOW, async () => {
    openFloor('sendBack');

    expect(
      await screen.findByRole('dialog', { name: 'Send back Goat curry?' }, { timeout: 8000 }),
    ).toBeDefined();
  });

  it('keeps the Undo on the list and on another table', SLOW, async () => {
    await openTable();
    sendWrongDish();

    const undo = { name: /^Undo Sent back: Kemi Oke/ };
    fireEvent.click(screen.getByRole('button', { name: 'Floor' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Floor' })).toBeDefined();
    expect(screen.getByRole('button', undo)).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: /^Table 7/ }));
    expect(screen.getByRole('heading', { level: 1, name: 'Table 7' })).toBeDefined();
    fireEvent.click(screen.getByRole('button', undo));
    expect(screen.queryByRole('button', undo)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Floor' }));
    fireEvent.click(screen.getByRole('button', { name: /^Table 6.*8 of 8 served/ }));
    sendWrongDish();
    fireEvent.click(screen.getByRole('button', { name: 'Floor' }));
    const onList = screen.getByRole('button', undo);
    onList.focus();
    fireEvent.click(onList);
    expect(screen.queryByRole('button', undo)).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'Floor' }));
  });
});
