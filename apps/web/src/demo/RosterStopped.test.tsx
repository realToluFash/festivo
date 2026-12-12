import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { ISSUE_MS } from './staffLink.ts';

const tested = config();
const LINK =
  'Not sent. Soirely stopped messages from Ire Events, so nothing was queued and no credits were used. Copy link still works.';
const TITLE = 'Messages are stopped';
const BODY =
  'Soirely stopped messages from Ire Events to guests, staff and clients on Tuesday, Nov 3 at 09:20. Nothing goes by email, text or WhatsApp until Soirely lets them go again. Soirely support tells your owners why.';

beforeEach(() => __setConfig({ ...tested, environment: 'development' }));
afterEach(() => {
  __setConfig(tested);
  vi.unstubAllGlobals();
});

async function open(state: string): Promise<void> {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/demo/events/evt-wed-4/staff/roster?state=${state}`],
  });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1 }, { timeout: 8000 });
}

const button = (name: string) => screen.queryByRole('button', { name });
const press = (name: string) => fireEvent.click(button(name) as HTMLElement);
const wait = (ms: number) => act(() => new Promise((done) => setTimeout(done, ms + 50)));
const table = () => screen.getByRole('table', { name: 'Roster' });

async function focused(element: HTMLElement): Promise<void> {
  await vi.waitFor(() => expect(document.activeElement).toBe(element));
}

function clipboard(): void {
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: () => Promise.resolve() } });
  vi.stubGlobal('ClipboardItem', undefined);
}

function noticeShown(): void {
  const note = screen.getByRole('note');
  expect(note.textContent).toContain(TITLE);
  expect(note.textContent).toContain(BODY);
}

describe('a staff link by text while Soirely has stopped messages (sc-156159)', () => {
  it('shows the notice, with Text the link and Text links to 5 still pressable', async () => {
    await open('linkStopped');
    noticeShown();
    expect(button('Text the link: Tolu Bello')?.getAttribute('aria-disabled')).toBeNull();
    expect(button('Text links to 5')?.getAttribute('aria-disabled')).toBeNull();
  });

  it('refuses Text the link under the row: no check, the row unchanged, focus on the refusal', async () => {
    await open('linkStopped');
    const before = within(table()).getAllByText('No link yet').length;
    press('Text the link: Tolu Bello');

    expect(screen.queryByRole('dialog')).toBeNull();
    const said = screen.getByRole('alert');
    expect(said.textContent).toBe(LINK);
    expect(said.querySelector('.bf-mark.is-none')).toBeTruthy();
    await focused(said);
    expect(within(table()).getAllByText('No link yet').length).toBe(before);
    expect(within(table()).queryByText('Sending text…')).toBeNull();
    expect(button('Text the link: Tolu Bello')).toBeTruthy();
  });

  it('refuses Text links to 5 on the card, with no check', async () => {
    await open('linkStopped');
    press('Text links to 5');

    expect(screen.queryByRole('dialog')).toBeNull();
    const said = screen.getByRole('alert');
    expect(said.textContent).toBe(LINK);
    await focused(said);
    expect(button('Text links to 5')).toBeTruthy();
  });

  it('still copies a link', async () => {
    clipboard();
    await open('linkStopped');
    press('Text the link: Tolu Bello');
    press('Copy link: Tolu Bello');
    await wait(ISSUE_MS);
    expect(
      within(table()).getAllByText('Copied by Amara Nwosu · 19:12 · not marked as sent').length,
    ).toBeGreaterThan(0);
  });
});

describe('the staff briefing while Soirely has stopped messages (sc-156159)', () => {
  const BRIEFING =
    'Not sent. Soirely stopped messages from Ire Events, so nothing was queued and no credits were used. Copy link still works.';

  it('shows the notice above the card, with Send the briefing still pressable', async () => {
    await open('briefingStopped');
    noticeShown();
    expect(button('Send the briefing to 3')?.getAttribute('aria-disabled')).toBeNull();
  });

  it.each(['Send the briefing to 3', 'Send to 2 changed', 'Send again: Sade Lawal'])(
    'refuses %s on the card, with no check and nothing changed',
    async (name) => {
      await open('briefingStopped');
      press(name);

      expect(screen.queryByRole('dialog')).toBeNull();
      const said = screen.getByRole('alert');
      expect(said.textContent).toBe(BRIEFING);
      expect(said.querySelector('.bf-mark.is-none')).toBeTruthy();
      await focused(said);
      expect(button('Send the briefing to 3')).toBeTruthy();
      expect(button('Send to 2 changed')).toBeTruthy();
    },
  );

  it('still copies a person’s briefing link', async () => {
    clipboard();
    await open('briefingStopped');
    press('Send the briefing to 3');
    press('Copy link');
    press('Copy link for the briefing: Amina Yusuf');
    await wait(ISSUE_MS);
    expect(screen.getAllByText(/^Copied by Amara Nwosu · 19:12/).length).toBeGreaterThan(0);
  });
});
