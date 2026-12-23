import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { __setConfig, config } from '../config.ts';
import { routes } from '../routes/index.tsx';
import { resetSample } from './events.ts';
import { resetInbox } from './messages.ts';
import { COUNTING_MS, COUNT_TIMES_OUT_MS } from './messagesCount.ts';

const tested = config();
const SLOW = { timeout: 20000 };
const WAIT = { timeout: 8000 };
const NOBODY = 'No guests chosen yet, so there is nobody to preview it as.';

async function messages(query: string): Promise<void> {
  render(
    <RouterProvider
      router={createMemoryRouter(routes, {
        initialEntries: [`/demo/events/evt-wed-4/messages?${query}`],
      })}
    />,
  );
  await screen.findByRole('heading', { level: 1, name: 'Messages' }, WAIT);
}

const chip = (): HTMLElement => document.querySelector('[data-focus="to-chip"]') as HTMLElement;
const preview = (): HTMLElement => screen.getByRole('button', { name: 'Preview' });
const off = (): string | null => preview().getAttribute('aria-disabled');

async function ms(count: number): Promise<void> {
  await act(() => vi.advanceTimersByTime(count));
}

async function letThrough(): Promise<void> {
  fireEvent.click(screen.getByRole('button', { name: 'Let it through' }));
  await ms(COUNTING_MS);
}

function pick(name: string): void {
  fireEvent.click(chip());
  fireEvent.click(
    within(screen.getByRole('dialog', { name: 'To' })).getByRole('radio', {
      name: new RegExp(`^${name}\\s*\\d*$`, 'u'),
    }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Close To' }));
}

function waiting(): void {
  expect(chip().textContent).toBe('Hasn’t replied');
  expect(screen.queryByText(NOBODY)).toBeNull();
  expect(off()).toBe('true');
  expect(preview().getAttribute('aria-describedby')).toBeNull();
  expect(screen.queryByText(/^SMS reaches/u)).toBeNull();
}

function nobody(): void {
  expect(chip().textContent).toBe('Hasn’t replied · 0');
  expect(screen.getByText(NOBODY)).toBeDefined();
  expect(off()).toBe('true');
  expect(screen.queryByText(/^SMS reaches/u)).toBeNull();
}

describe('New message while its guests are counted (sc-203614)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
    resetInbox();
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('names To and says nothing of nobody until 25 guests come back', SLOW, async () => {
    await messages('state=countPending');
    await ms(COUNT_TIMES_OUT_MS);
    waiting();

    await letThrough();
    expect(chip().textContent).toBe('Hasn’t replied · 25');
    expect(off()).toBe('false');
    fireEvent.click(preview());
    expect(await screen.findByRole('heading', { level: 3, name: /will see it$/u })).toBeDefined();
  });

  it('waits the same way after Use this draft, with focus in Subject', SLOW, async () => {
    await messages('assistant=beside&state=countPending');
    expect(chip().textContent).toBe('Coming · 96');
    fireEvent.click(screen.getByRole('button', { name: 'Use this draft' }));
    await ms(COUNTING_MS);
    waiting();
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Subject' })),
    );

    await letThrough();
    expect(off()).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await ms(COUNTING_MS);
    expect(chip().textContent).toBe('Coming · 96');
    expect(off()).toBe('false');
  });

  it('says nobody only once the count comes back with nobody', SLOW, async () => {
    await messages('assistant=beside&state=countPendingNobody');
    fireEvent.click(screen.getByRole('button', { name: 'Use this draft' }));
    await ms(COUNTING_MS);
    waiting();

    await letThrough();
    nobody();
  });

  it('opens already counted, with nobody (countNobody)', SLOW, async () => {
    await messages('state=countNobody');
    nobody();
  });

  it('keeps Coming when the earlier count of nobody comes back after it', SLOW, async () => {
    await messages('state=countPendingNobody');
    waiting();
    pick('Coming');
    expect(chip().textContent).toBe('Coming');
    expect(screen.queryByText(NOBODY)).toBeNull();
    await ms(COUNTING_MS);
    expect(chip().textContent).toBe('Coming · 96');
    expect(off()).toBe('false');

    await letThrough();
    expect(chip().textContent).toBe('Coming · 96');
    expect(screen.queryByText(NOBODY)).toBeNull();
    expect(off()).toBe('false');
  });

  it.each([
    ['countFailed', COUNTING_MS],
    ['countTimedOut', COUNT_TIMES_OUT_MS],
  ])('keeps To and claims nothing when the count is lost (%s)', SLOW, async (state, after) => {
    await messages(`state=${state}`);
    waiting();
    await ms(after);
    waiting();

    pick('Coming');
    await ms(COUNTING_MS);
    pick('Hasn’t replied');
    waiting();
    await ms(COUNTING_MS);
    nobody();
  });
});
