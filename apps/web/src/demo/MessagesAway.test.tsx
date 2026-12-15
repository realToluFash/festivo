import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { resetInbox } from './messages.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const AT = '/demo/events/evt-wed-4/messages';
const LINE = 'Cancelled. Nothing was sent; your message is back in the box.';

async function messages(state: string) {
  render(
    <RouterProvider
      router={createMemoryRouter(routes, { initialEntries: [`${AT}?state=${state}`] })}
    />,
  );
  await screen.findByRole('heading', { level: 1, name: 'Messages' }, WAIT);
}

function list(): HTMLElement {
  return screen.getByRole('region', { name: 'Messages' });
}

function said(): string {
  return screen
    .getAllByRole('status')
    .map((one) => one.textContent ?? '')
    .join(' | ');
}

function subject(): string {
  return (screen.getByRole('textbox', { name: 'Subject' }) as HTMLInputElement).value;
}

describe('a New message’s Cancel answered elsewhere, at a desk (ux #172989 on sc-172489)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
    resetInbox();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it(
    'keeps the second New as it was, says Cancelled. once, and lists the Cancelled row',
    SLOW,
    async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      await messages('newCancelledInNew');
      await act(() => vi.advanceTimersByTime(200));

      expect(subject()).toBe('Reply by Friday');
      expect(screen.queryByText(LINE)).toBeNull();
      expect(said()).toContain('Cancelled.');

      const row = within(list()).getByRole('link', { name: /^Band call at five, / });

      expect(row.getAttribute('aria-label')).toContain('not sent yet');
      expect(row.getAttribute('aria-label')).toContain('Cancelled');
    },
  );

  it(
    'says Cancelled. once when the Cancel is answered in another New, and leaves focus in its box',
    SLOW,
    async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      await messages('countdown');
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      fireEvent.click(screen.getByRole('button', { name: 'New' }));

      const box = await screen.findByRole('textbox', { name: 'Subject' }, WAIT);

      fireEvent.change(box, { target: { value: 'Coats' } });
      box.focus();
      expect(said().match(/Cancelled\./g)).toBeNull();
      await act(() => vi.advanceTimersByTime(2500));

      expect(said().match(/Cancelled\./g)).toHaveLength(1);
      expect(document.activeElement).toBe(box);
      expect(subject()).toBe('Coats');
      expect(screen.queryByText(LINE)).toBeNull();
      expect(within(list()).getByRole('link', { name: /Cancelled/ })).toBeDefined();
    },
  );

  it(
    'keeps the open New above the Cancelled row once its Send is pressed on the screen',
    SLOW,
    async () => {
      await messages('newCancelledInNew');
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));

      await screen.findByRole('alertdialog', { name: 'Check it before it goes' }, WAIT);
      const rows = within(list())
        .getAllByRole('link')
        .map((row) => row.getAttribute('aria-label') ?? '');
      const cancelled = rows.findIndex((label) => label.startsWith('Band call at five, '));
      const open = rows.findIndex((label) => label.startsWith('New message, '));

      expect(open).toBeGreaterThan(-1);
      expect(cancelled).toBe(open + 1);
    },
  );

  it(
    'opens New from the row with its words and the cancelled line, the other New set aside',
    SLOW,
    async () => {
      await messages('newCancelledInNew');
      fireEvent.click(within(list()).getByRole('link', { name: /^Band call at five, / }));

      expect(subject()).toBe('Band call at five');
      expect(screen.getByText(LINE)).toBeDefined();
      expect(
        within(list()).getAllByRole('link', { name: /^New message, .*not sent yet/ }),
      ).toHaveLength(2);
    },
  );
});
