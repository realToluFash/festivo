import { act, fireEvent, render, screen } from '@testing-library/react';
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
const FAILED = 'The guest list did not load.';
const NOBODY = 'No guests chosen yet, so there is nobody to preview it as.';

async function messages(state: string): Promise<void> {
  render(
    <RouterProvider
      router={createMemoryRouter(routes, { initialEntries: [`${AT}?state=${state}`] })}
    />,
  );
  await screen.findByRole('heading', { level: 1, name: 'Messages' }, WAIT);
}

function preview(): HTMLElement {
  return screen.getByRole('button', { name: 'Preview' });
}

function retry(): HTMLElement {
  return screen.getByRole('button', { name: 'Try again' });
}

async function ms(count: number): Promise<void> {
  await act(() => vi.advanceTimersByTime(count));
}

async function seconds(count: number): Promise<void> {
  for (let second = 0; second < count; second += 1) await act(() => vi.advanceTimersByTime(1000));
}

function pressRetry(): void {
  retry().focus();
  fireEvent.click(retry());
}

describe('Write it once when the guest list did not load (sc-182975)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
    resetInbox();
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it(
    'says the list did not load, not that nobody is chosen, and leaves focus in Message',
    SLOW,
    async () => {
      await messages('composeListFailed');

      expect(screen.getByRole('alert').textContent).toContain(FAILED);
      expect(screen.queryByText(NOBODY)).toBeNull();
      expect(retry()).toBeDefined();
      expect(preview().getAttribute('aria-disabled')).toBe('true');
      await vi.waitFor(() =>
        expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Message' })),
      );
    },
  );

  it('asks once while busy, then Preview opens with focus on it', SLOW, async () => {
    await messages('composeListFailed');
    pressRetry();
    fireEvent.click(retry());

    expect(retry().getAttribute('aria-busy')).toBe('true');
    await seconds(2);

    expect(screen.queryByText(FAILED)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    await vi.waitFor(() => expect(document.activeElement).toBe(preview()));
    expect(preview().getAttribute('aria-disabled')).toBe('false');
    fireEvent.click(preview());
    expect(await screen.findByRole('heading', { level: 3, name: /will see it$/u })).toBeDefined();
  });

  it('a second press while busy neither asks again nor starts the ask over', SLOW, async () => {
    await messages('composeListFailedAgain');
    pressRetry();
    await ms(500);
    fireEvent.click(retry());
    await ms(500);

    expect(retry().getAttribute('aria-busy')).not.toBe('true');
    expect(screen.getByRole('alert').textContent).toContain(FAILED);
    pressRetry();
    await seconds(2);
    expect(screen.queryByText(FAILED)).toBeNull();
  });

  it('keeps the line and focus on Try again when it fails once more', SLOW, async () => {
    await messages('composeListFailedAgain');
    pressRetry();
    await seconds(2);

    expect(screen.getByRole('alert').textContent).toContain(FAILED);
    await vi.waitFor(() => expect(document.activeElement).toBe(retry()));
    pressRetry();
    await seconds(2);
    expect(screen.queryByText(FAILED)).toBeNull();
  });

  it('says nobody is chosen when the list loads with nobody, focus on To', SLOW, async () => {
    await messages('composeListFailedNobody');
    pressRetry();
    await seconds(2);

    expect(screen.queryByText(FAILED)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.getByText(NOBODY)).toBeDefined();
    expect(preview().getAttribute('aria-disabled')).toBe('true');
    await vi.waitFor(() =>
      expect(document.activeElement?.getAttribute('data-focus')).toBe('to-chip'),
    );
  });

  it('keeps the Subject and Message the host typed while it asks', SLOW, async () => {
    await messages('composeListFailed');
    const subject = screen.getByRole('textbox', { name: 'Subject' });

    fireEvent.click(retry());
    fireEvent.change(subject, { target: { value: 'Parking on Saturday' } });
    await seconds(2);

    expect(screen.queryByText(FAILED)).toBeNull();
    expect((screen.getByRole('textbox', { name: 'Subject' }) as HTMLInputElement).value).toBe(
      'Parking on Saturday',
    );
    expect(document.activeElement).not.toBe(preview());
  });

  it('sends nothing to the API', SLOW, async () => {
    const fetched = vi.spyOn(globalThis, 'fetch');

    await messages('composeListFailedAgain');
    pressRetry();
    await seconds(2);
    pressRetry();
    await seconds(2);

    expect(fetched).not.toHaveBeenCalled();
    fetched.mockRestore();
  });
});
