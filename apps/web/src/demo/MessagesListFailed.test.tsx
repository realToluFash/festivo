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

async function seconds(count: number): Promise<void> {
  for (let second = 0; second < count; second += 1) await act(() => vi.advanceTimersByTime(1000));
}

describe('The invitation’s Preview when the guest list did not load (sc-178811)', () => {
  beforeEach(() => {
    __setConfig({ ...tested, environment: 'development' });
    resetSample();
    resetInbox();
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('says the list did not load, not that nobody is chosen, focus on Preview', SLOW, async () => {
    await messages('inviteListFailed');

    expect(screen.getByRole('alert').textContent).toContain(FAILED);
    expect(screen.queryByText(NOBODY)).toBeNull();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeDefined();
    await vi.waitFor(() => expect(document.activeElement).toBe(preview()));
  });

  it('fills in after Preview, and the line comes back with focus on Preview', SLOW, async () => {
    await messages('inviteListFailed');
    fireEvent.click(preview());
    expect(screen.queryByText(FAILED)).toBeNull();
    await seconds(2);

    expect(screen.getByRole('alert').textContent).toContain(FAILED);
    await vi.waitFor(() => expect(document.activeElement).toBe(preview()));
  });

  it('loads the list with Try again, and Preview shows the first guest', SLOW, async () => {
    await messages('inviteListFailed');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await seconds(2);

    expect(screen.queryByText(FAILED)).toBeNull();
    await vi.waitFor(() => expect(document.activeElement).toBe(preview()));
    fireEvent.click(preview());
    expect(
      await screen.findByRole('heading', { level: 3, name: 'As Bisi Adewale will see it' }),
    ).toBeDefined();
  });

  it('keeps the line and Try again when it fails once more', SLOW, async () => {
    await messages('inviteListFailedAgain');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await seconds(2);

    expect(screen.getByRole('alert').textContent).toContain(FAILED);
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Try again' })),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await seconds(2);
    expect(screen.queryByText(FAILED)).toBeNull();
  });

  it('lets Try again answer when Preview is pressed while it asks', SLOW, async () => {
    await messages('inviteListFailedAgain');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    fireEvent.click(preview());
    await seconds(4);

    const retry = screen.getByRole('button', { name: 'Try again' });

    expect(retry.getAttribute('aria-busy')).not.toBe('true');
    expect(screen.getByRole('alert').textContent).toContain(FAILED);
    fireEvent.click(retry);
    await seconds(2);
    expect(screen.queryByText(FAILED)).toBeNull();
  });

  it('keeps the list Try again loaded while Preview was filling in', SLOW, async () => {
    await messages('inviteListFailed');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    fireEvent.click(preview());
    await seconds(4);

    expect(screen.queryByText(FAILED)).toBeNull();
    expect(
      await screen.findByRole('heading', { level: 3, name: 'As Bisi Adewale will see it' }),
    ).toBeDefined();
  });

  it('sends nothing to the API', SLOW, async () => {
    const fetched = vi.spyOn(globalThis, 'fetch');

    await messages('inviteListFailedAgain');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await seconds(2);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await seconds(2);

    expect(fetched).not.toHaveBeenCalled();
    fetched.mockRestore();
  });
});
