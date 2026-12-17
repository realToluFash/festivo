import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { LAST_FOLLOW_UP, RESTORED_AFTER_MS, resetInbox } from './messages.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const REFUSAL = 'There is nobody left to send a follow-up to.';
const COUNT = 'A follow-up goes to the same 1 guest, under the first message on their page.';

async function refused(): Promise<void> {
  const router = createMemoryRouter(routes, {
    initialEntries: ['/demo/events/evt-wed-4/messages?state=followRestored'],
  });

  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: 'Messages' }, WAIT);
  await screen.findByText(REFUSAL, {}, WAIT);
}

function gone(): Promise<void> {
  return waitFor(() => expect(screen.queryByText(REFUSAL)).toBeNull(), WAIT);
}

describe('Undo elsewhere brings a refused follow-up back (sc-187954)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
    resetInbox();
  });

  afterEach(() => cleanup());

  it('moves focus from the refusal to the kept draft, caret at its end', SLOW, async () => {
    await refused();
    await waitFor(() => expect(document.activeElement?.textContent).toBe(REFUSAL), WAIT);

    await gone();

    const field = screen.getByRole('textbox', { name: 'Message' });
    const described = document.getElementById(field.getAttribute('aria-describedby') ?? '');

    await waitFor(() => expect(document.activeElement).toBe(field), WAIT);
    expect(field.textContent).toBe(LAST_FOLLOW_UP);
    expect(field.getAttribute('contenteditable')).toBe('true');
    expect(described?.textContent).toBe(COUNT);
    await waitFor(() => {
      const caret = window.getSelection()?.getRangeAt(0);

      expect(caret?.collapsed).toBe(true);
      expect(caret?.startContainer).toBe(field);
      expect(caret?.startOffset).toBe(field.childNodes.length);
    }, WAIT);
    expect(screen.getByRole('button', { name: 'Send' }).getAttribute('aria-disabled')).toBeNull();
  });

  it('leaves focus on a control the host moved to', SLOW, async () => {
    await refused();
    await waitFor(() => expect(document.activeElement?.textContent).toBe(REFUSAL), WAIT);

    const elsewhere = screen
      .getAllByRole('button')
      .find((button) => button.closest('.mg-pane') == null);

    if (elsewhere == null) throw new Error('no control outside the conversation');
    elsewhere.focus();

    await gone();
    await screen.findByRole('textbox', { name: 'Message' }, WAIT);

    expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toBe(LAST_FOLLOW_UP);
    expect(document.activeElement).toBe(elsewhere);
  });

  it(
    'reaches Messages while another conversation is open, and Parking opens on the draft',
    SLOW,
    async () => {
      await refused();
      await waitFor(() => expect(document.activeElement?.textContent).toBe(REFUSAL), WAIT);

      const rows = within(screen.getByRole('region', { name: 'Messages' })).getAllByRole('link');
      const other = rows.find((row) => row.getAttribute('href')?.endsWith('?c=ines'));
      const parking = rows.find((row) => row.getAttribute('href')?.endsWith('?c=parking'));

      if (other == null || parking == null) throw new Error('no Parking row and another beside it');
      fireEvent.click(other);
      await gone();
      const moved = document.activeElement;

      await new Promise((done) => window.setTimeout(done, RESTORED_AFTER_MS + 500));
      expect(document.activeElement).toBe(moved);

      fireEvent.click(parking);
      const field = await screen.findByRole('textbox', { name: 'Message' }, WAIT);

      expect(field.textContent).toBe(LAST_FOLLOW_UP);
      expect(field.getAttribute('contenteditable')).toBe('true');
      expect(screen.queryByText(REFUSAL)).toBeNull();
      expect(screen.getByRole('button', { name: 'Send' }).getAttribute('aria-disabled')).toBeNull();
    },
  );
});
