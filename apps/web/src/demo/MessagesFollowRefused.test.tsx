import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { LAST_FOLLOW_UP, resetInbox } from './messages.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const LINE = 'No recipients remain on the guest list';
const REFUSAL = 'There is nobody left to send a follow-up to.';

async function messages(state: string): Promise<void> {
  const router = createMemoryRouter(routes, {
    initialEntries: [`/demo/events/evt-wed-4/messages?state=${state}`],
  });

  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { level: 1, name: 'Messages' }, WAIT);
}

function refusedComposer(): void {
  const field = screen.getByRole('textbox', { name: 'Write a follow-up' });

  expect(screen.getByRole('alert').textContent).toBe(REFUSAL);
  expect((field as HTMLTextAreaElement).disabled).toBe(true);
  expect((field as HTMLTextAreaElement).value).toBe(LAST_FOLLOW_UP);
  expect(field.getAttribute('aria-describedby')).toBe('mg-follow-gone');
  expect(document.getElementById('mg-follow-gone')?.textContent).toBe(LINE);
  expect(screen.getByRole('button', { name: 'Send' }).getAttribute('aria-disabled')).toBe('true');
  expect(screen.queryByText(/A follow-up goes to the same/u)).toBeNull();
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(screen.queryByText(/Message queued/u)).toBeNull();
}

describe('a follow-up whose last guest goes as it is sent (sc-184409)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
    resetInbox();
  });

  afterEach(() => cleanup());

  it('refuses Send with the reason and keeps the draft', SLOW, async () => {
    await messages('followLastSend');

    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    await screen.findByText(REFUSAL, {}, WAIT);
    refusedComposer();
    expect(document.activeElement?.textContent).toBe(REFUSAL);
  });

  it('closes the check on its refused Send, with no countdown', SLOW, async () => {
    await messages('followLastCheck');

    fireEvent.click(screen.getByRole('button', { name: 'Send to 1 person' }));

    await screen.findByText(REFUSAL, {}, WAIT);
    refusedComposer();
    expect(screen.queryByRole('button', { name: /^Cancel/u })).toBeNull();
  });

  it('opens on the settled refusal', SLOW, async () => {
    await messages('followRefused');

    refusedComposer();
  });
});
