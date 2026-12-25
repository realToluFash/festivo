// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { jsx } from 'react/jsx-runtime';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { PushedConversationFocus } from './PushedConversationFocus.tsx';
import { PushFinished } from './pushFinished.ts';

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('waits for the push and moves once across reads of the same conversation', () => {
  const root = createRoot(document.createElement('div'));
  const move = vi.fn();
  const render = (finished: boolean) =>
    act(() =>
      root.render(
        jsx(PushFinished.Provider, {
          value: finished,
          children: jsx(PushedConversationFocus, { move }),
        }),
      ),
    );

  try {
    render(false);
    vi.runAllTimers();
    expect(move).not.toHaveBeenCalled();

    render(true);
    expect(move).not.toHaveBeenCalled();
    vi.runAllTimers();
    render(true);
    vi.runAllTimers();
    expect(move).toHaveBeenCalledTimes(1);
  } finally {
    act(() => root.unmount());
  }
});

it('cancels before the native mount and invalidates a move already in flight', () => {
  const root = createRoot(document.createElement('div'));
  const move = vi.fn<(cancelled: () => boolean) => void>();
  const render = (key: string) =>
    act(() => root.render(jsx(PushedConversationFocus, { move }, key)));

  try {
    render('previous');
    render('current');
    vi.runAllTimers();
    expect(move).toHaveBeenCalledTimes(1);

    const cancelled = move.mock.calls[0]?.[0];
    expect(cancelled?.()).toBe(false);
    render('next');
    expect(cancelled?.()).toBe(true);
  } finally {
    act(() => root.unmount());
  }
});
