import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { resetInbox } from './messages.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const AT = '/demo/events/evt-wed-4/messages';

async function sent(state: string): Promise<void> {
  render(
    <RouterProvider
      router={createMemoryRouter(routes, { initialEntries: [`${AT}?state=${state}`] })}
    />,
  );
  await screen.findByRole(
    'heading',
    { level: 2, name: 'Automatic · Before you come' },
    { timeout: 8000 },
  );
}

const rowOf = (name: string) =>
  within(
    within(document.querySelector('.mg-reached-body') as HTMLElement)
      .getByText(name)
      .closest('.mg-person') as HTMLElement,
  );
const buttonsOf = (name: string) =>
  rowOf(name)
    .queryAllByRole('button')
    .map((button) => button.textContent);
const said = () =>
  screen
    .getAllByRole('status')
    .map((one) => one.textContent ?? '')
    .join(' | ');
const sum = (name: string) => screen.getByRole('heading', { level: 3, name });

function filter(option: string): void {
  fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
  fireEvent.click(screen.getByRole('menuitemradio', { name: option }));
}

describe('Before you come’s guests with no email address, in Who it reached (sc-159881)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
    resetInbox();
  });

  afterEach(() => cleanup());

  it(
    'opens on Everyone, its Filter offering No email address just before Reached',
    SLOW,
    async () => {
      await sent('beforeSentEmailOnly');
      expect(sum('Everyone · 12')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
      expect(
        screen.getAllByRole('menuitemradio').map((item) => item.getAttribute('aria-label')),
      ).toEqual([
        'Everyone · 12',
        'Not reached · 3',
        'No email address · 3',
        'Reached · 9',
        'Marked as told · 0',
      ]);
    },
  );

  it('gives each row sc-3966’s actions by its rules, and no Add a phone number', SLOW, async () => {
    await sent('beforeSentEmailOnly');
    for (const name of ['Joaquín Ruiz', 'Chidi Okeke', 'Mei Lin Chen'])
      expect(buttonsOf(name)).toEqual([
        'Try SMS instead',
        'Add an email address',
        'Mark as told in person',
      ]);
    expect(buttonsOf('Kwame Mensah')).toEqual([]);
    expect(screen.getByRole('button', { name: 'Resend to the 3 not reached' })).toBeTruthy();
  });

  it('counts a mark in Marked as told, and the summary with it', SLOW, async () => {
    await sent('beforeSentEmailOnly');
    fireEvent.click(rowOf('Joaquín Ruiz').getByRole('button', { name: 'Mark as told in person' }));
    expect(sum('Reached 10 of 12 · 2 with no email address')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'No email address · 2' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Marked as told · 1' })).toBeTruthy();
    expect(said()).toContain('Joaquín Ruiz is marked as told.');
  });

  it('moves a guest Try SMS instead texts to In progress', SLOW, async () => {
    await sent('beforeSentEmailOnly');
    fireEvent.click(rowOf('Joaquín Ruiz').getByRole('button', { name: 'Try SMS instead' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send by SMS' }));
    expect(await screen.findByRole('region', { name: 'In progress · 1' })).toBeTruthy();
    expect(sum('Reached 9 of 12 · 1 in progress · 2 with no email address')).toBeTruthy();
    expect(buttonsOf('Joaquín Ruiz')).toEqual(['Mark as told in person']);
  });

  it('leaves No email address once it is empty, for Everyone with nobody left', SLOW, async () => {
    await sent('beforeSentEmailOnly');
    filter('No email address · 3');
    expect(sum('No email address · 3')).toBeTruthy();
    for (const name of ['Joaquín Ruiz', 'Chidi Okeke', 'Mei Lin Chen'])
      fireEvent.click(rowOf(name).getByRole('button', { name: 'Mark as told in person' }));
    expect(sum('Everyone · 12')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Filter' }));
    expect(screen.queryByRole('menuitemradio', { name: /^No email address/ })).toBeNull();
  });

  it('offers a Held or too-late row only Mark as told in person', SLOW, async () => {
    await sent('beforeSentHeld');
    expect(buttonsOf('Joaquín Ruiz')).toEqual(['Mark as told in person']);
    expect(screen.getByRole('region', { name: 'Held · 3' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Resend to/ })).toBeNull();
    cleanup();
    resetInbox();
    await sent('beforeSentTooLate');
    expect(buttonsOf('Mei Lin Chen')).toEqual(['Mark as told in person']);
    expect(screen.getByRole('button', { name: 'Resend to the 3 not reached' })).toBeTruthy();
  });

  it('opens the resend check on Email, where none of the 3 can be told yet', SLOW, async () => {
    await sent('beforeSentEmailOnly');
    fireEvent.click(screen.getByRole('button', { name: 'Resend to the 3 not reached' }));
    expect(await screen.findByText('None of the 3 can be told yet')).toBeTruthy();
    expect(screen.getByText('Joaquín Ruiz · No email address')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back to Who it reached' }));
    expect(screen.getByRole('button', { name: 'Filter' })).toBeTruthy();
  });
});
