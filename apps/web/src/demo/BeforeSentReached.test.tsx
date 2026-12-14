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
const linesOf = (name: string) =>
  Array.from(
    rowOf(name).getByText(name).closest('.mg-person')?.querySelectorAll('.mg-person-lines li') ??
      [],
  ).map((line) => line.textContent);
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
    expect(linesOf('Joaquín Ruiz')).toEqual(['SMS · Sent · 09:41', 'No email address']);
  });

  it(
    'switches No email address to Not reached once Try SMS instead has texted all three',
    SLOW,
    async () => {
      await sent('beforeSentEmailOnly');
      filter('No email address · 3');
      for (const name of ['Joaquín Ruiz', 'Chidi Okeke', 'Mei Lin Chen']) {
        fireEvent.click(rowOf(name).getByRole('button', { name: 'Try SMS instead' }));
        fireEvent.click(screen.getByRole('button', { name: 'Send by SMS' }));
      }
      expect(
        await screen.findByRole('heading', { level: 3, name: 'Not reached · 3' }),
      ).toBeTruthy();
      expect(screen.getByRole('region', { name: 'In progress · 3' })).toBeTruthy();
    },
  );

  it('counts a mark in the record’s row under All messages too', SLOW, async () => {
    await sent('beforeSentEmailOnly');
    const row = () =>
      within(document.querySelector<HTMLElement>('.mg-list-body') as HTMLElement).getByRole(
        'link',
        { name: /^Automatic · Before you come/ },
      );
    expect(row().textContent).toContain('Email · Reached 9 of 12');
    fireEvent.click(rowOf('Joaquín Ruiz').getByRole('button', { name: 'Mark as told in person' }));
    expect(row().textContent).toContain('Email · Reached 10 of 12');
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
    expect(screen.queryByRole('button', { name: /^Resend to/ })).toBeNull();
  });

  it('opens the resend check on Email, where none of the 3 can be told yet', SLOW, async () => {
    await sent('beforeSentEmailOnly');
    fireEvent.click(screen.getByRole('button', { name: 'Resend to the 3 not reached' }));
    expect(await screen.findByText('None of the 3 can be told yet')).toBeTruthy();
    expect(screen.getByText('Joaquín Ruiz · No email address')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back to Who it reached' }));
    expect(screen.getByRole('button', { name: 'Filter' })).toBeTruthy();
  });

  it('keeps Resend at the pane’s foot, under the list rather than in it', SLOW, async () => {
    await sent('beforeSentEmailOnly');
    const resend = screen.getByRole('button', { name: 'Resend to the 3 not reached' });
    expect(resend.closest('.mg-reached-body')).toBeNull();
    expect(resend.closest('.mg-in')).toBeTruthy();
  });

  it(
    'sends on SMS once it is ticked, each row In progress and the summary with them',
    SLOW,
    async () => {
      await sent('beforeSentEmailOnly');
      fireEvent.click(screen.getByRole('button', { name: 'Resend to the 3 not reached' }));
      fireEvent.click(await screen.findByRole('checkbox', { name: 'SMS' }));
      const credits = screen.getByText(/^Texts use/).textContent ?? '';
      fireEvent.click(screen.getByRole('button', { name: 'Send to 3 people' }));
      expect(await screen.findByRole('region', { name: 'In progress · 3' })).toBeTruthy();
      expect(sum('Reached 9 of 12 · 3 in progress')).toBeTruthy();
      expect(linesOf('Joaquín Ruiz')).toEqual(['SMS · Sent · 09:41', 'No email address']);
      expect(linesOf('Mei Lin Chen')).toEqual([
        'SMS · Waiting until 09:00, their time',
        'No email address',
      ]);
      expect(credits).toMatch(/Texts use \d+ credits\./);
      expect(screen.queryByRole('button', { name: /^Resend to/ })).toBeNull();
    },
  );
});

describe('Before you come switched off after its send, before the event starts (sc-172092)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
    resetInbox();
  });

  afterEach(cleanup);

  it('offers no send: no Try SMS instead and no Resend, and keeps the rest', SLOW, async () => {
    await sent('beforeSentOff');
    for (const name of ['Joaquín Ruiz', 'Chidi Okeke', 'Mei Lin Chen'])
      expect(buttonsOf(name)).toEqual(['Add an email address', 'Mark as told in person']);
    expect(screen.queryByRole('button', { name: /^Resend to/ })).toBeNull();
    expect(screen.getByRole('region', { name: 'No email address · 3' })).toBeTruthy();
  });

  it('reads Updated · not sent yet straight away after Add an email address', SLOW, async () => {
    await sent('beforeSentOff');
    fireEvent.click(rowOf('Joaquín Ruiz').getByRole('button', { name: 'Add an email address' }));
    const field = await screen.findByRole('textbox', { name: 'Email address' });
    fireEvent.change(field, { target: { value: 'joaquin.ruiz@gmail.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await rowOf('Joaquín Ruiz').findByText('Updated · not sent yet')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Send to Joaquín Ruiz again' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Not now' })).toBeNull();
    expect(buttonsOf('Joaquín Ruiz')).toEqual(['Mark as told in person']);
  });

  it('keeps Mark as told in person and its Undo', SLOW, async () => {
    await sent('beforeSentOff');
    fireEvent.click(rowOf('Mei Lin Chen').getByRole('button', { name: 'Mark as told in person' }));
    expect(screen.getByRole('region', { name: 'Marked as told · 1' })).toBeTruthy();
    fireEvent.click(rowOf('Mei Lin Chen').getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('region', { name: 'No email address · 3' })).toBeTruthy();
  });

  it(
    'refuses Send from a check opened while it was on: nothing sent, and it reads as off',
    SLOW,
    async () => {
      await sent('beforeSentOffStale');
      fireEvent.click(await screen.findByRole('button', { name: 'Send to 3 people' }));
      expect(await screen.findByRole('region', { name: 'No email address · 3' })).toBeTruthy();
      expect(screen.queryByRole('region', { name: /^In progress/ })).toBeNull();
      expect(sum('Reached 9 of 12 · 3 with no email address')).toBeTruthy();
      expect(screen.queryByRole('button', { name: /^Resend to/ })).toBeNull();
      expect(buttonsOf('Joaquín Ruiz')).toEqual(['Add an email address', 'Mark as told in person']);
      expect(said()).not.toContain('Message queued');
    },
  );
});
