import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAtMostEvery } from './useAtMostEvery.ts';

describe('useAtMostEvery', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('runs the first ask at once', () => {
    const run = vi.fn();
    const { result } = renderHook(() => useAtMostEvery(run, 2_000));

    act(() => result.current());

    expect(run).toHaveBeenCalledTimes(1);
  });

  it('runs a burst of asks as one more once the pace allows, never dropping the last', () => {
    const run = vi.fn();
    const { result } = renderHook(() => useAtMostEvery(run, 2_000));

    act(() => result.current());
    for (let ask = 0; ask < 50; ask += 1) {
      act(() => result.current());
      act(() => vi.advanceTimersByTime(30));
    }
    expect(run).toHaveBeenCalledTimes(1);

    act(() => vi.advanceTimersByTime(500));
    expect(run).toHaveBeenCalledTimes(2);

    act(() => vi.advanceTimersByTime(10_000));
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('runs asks every two seconds, ten seconds of them six times, while they keep coming', () => {
    const run = vi.fn();
    const { result } = renderHook(() => useAtMostEvery(run, 2_000));

    for (let ask = 0; ask < 100; ask += 1) {
      act(() => result.current());
      act(() => vi.advanceTimersByTime(100));
    }

    expect(run).toHaveBeenCalledTimes(6);
  });

  it('runs nothing after it is gone', () => {
    const run = vi.fn();
    const { result, unmount } = renderHook(() => useAtMostEvery(run, 2_000));

    act(() => result.current());
    act(() => result.current());
    unmount();
    act(() => vi.advanceTimersByTime(5_000));

    expect(run).toHaveBeenCalledTimes(1);
  });
});
