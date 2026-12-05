import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AGAIN_MS, TRY_MS, carryOn, retry, unreachableFrom } from './unreachable.ts';

const TOKEN = '0123456789abcdef0123456789ABCDEF';

function returnFrom(kind: 'join' | 'reset') {
  const { params } = unreachableFrom({ kind, token: TOKEN });

  return carryOn(params?.link, params?.to);
}

describe('where Try again carries on to', () => {
  it('returns to the request link the screen was opened from', () => {
    expect(returnFrom('join')).toEqual({ pathname: '/join/[token]', params: { token: TOKEN } });
  });

  it('returns to the reset link the screen was opened from', () => {
    expect(returnFrom('reset')).toEqual({ pathname: '/reset-password', params: { token: TOKEN } });
  });

  it('relaunches when the screen was opened from launch', () => {
    expect(carryOn(undefined, undefined)).toBe('/');
  });

  it('relaunches when the screen remembered no link', () => {
    expect(carryOn('', 'reset')).toBe('/');
  });
});

describe('Trying again', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const never = () => new Promise<never>(() => {});
  const refused = () => Promise.reject(new Error('offline'));

  function watch(...answers: (() => Promise<unknown>)[]) {
    const shown: boolean[] = [];
    const signals: AbortSignal[] = [];
    const answered = vi.fn();
    const tries = retry(
      (signal) => {
        signals.push(signal);
        const next = answers.shift() ?? never;

        return next();
      },
      { trying: (now) => shown.push(now), answered },
    );

    return { tries, shown, signals, answered };
  }

  it('reads Try again again once a tap goes unanswered for its limit', async () => {
    const { tries, shown, signals, answered } = watch(never);

    tries.tap();
    await vi.advanceTimersByTimeAsync(TRY_MS);

    expect(shown).toEqual([true, false]);
    expect(signals[0]?.aborted).toBe(true);
    expect(answered).not.toHaveBeenCalled();
    expect(TRY_MS).toBeLessThan(10_000);
  });

  it('tries once on a tap with no connection, and waits for the next tap', async () => {
    const { tries, shown, signals } = watch(refused);

    tries.tap();
    await vi.advanceTimersByTimeAsync(30_000);

    expect(shown).toEqual([true, false]);
    expect(signals).toHaveLength(1);
  });

  it('can be tapped again after a try ends', async () => {
    const { tries, answered } = watch(refused, () => Promise.resolve());

    tries.tap();
    await vi.advanceTimersByTimeAsync(0);
    tries.tap();
    await vi.advanceTimersByTimeAsync(0);

    expect(answered).toHaveBeenCalledOnce();
  });

  it('drops a try left hanging when the connection comes back, and asks afresh', async () => {
    const { tries, signals, answered } = watch(never, () => Promise.resolve());

    tries.tap();
    tries.deviceBack();
    await vi.advanceTimersByTimeAsync(0);

    expect(signals[0]?.aborted).toBe(true);
    expect(answered).toHaveBeenCalledOnce();
  });

  it('keeps asking for a few seconds after the connection comes back, within 10 s', async () => {
    const { tries, shown, answered } = watch(refused, never, () => Promise.resolve());

    tries.deviceBack();
    await vi.advanceTimersByTimeAsync(AGAIN_MS + TRY_MS + AGAIN_MS);

    expect(answered).toHaveBeenCalledOnce();
    expect(shown).toEqual([true, false, true, false, true]);
    expect(AGAIN_MS + TRY_MS + AGAIN_MS).toBeLessThan(10_000);
  });

  it('stops asking once the connection has had its tries', async () => {
    const { tries, signals, shown } = watch();

    tries.deviceBack();
    await vi.advanceTimersByTimeAsync(60_000);

    expect(signals).toHaveLength(4);
    expect(shown.at(-1)).toBe(false);
  });

  it('carries on nowhere once the screen has gone', async () => {
    let answer: () => void = () => {};
    const { tries, answered } = watch(
      () =>
        new Promise<void>((resolve) => {
          answer = resolve;
        }),
    );

    tries.tap();
    tries.stop();
    answer();
    await vi.advanceTimersByTimeAsync(0);

    expect(answered).not.toHaveBeenCalled();
  });
});
