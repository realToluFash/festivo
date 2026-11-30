import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { spokenMs, TALKBACK_SETTLE_MS } from '../kit/readOut.ts';

const native = vi.hoisted(() => ({
  platform: { OS: 'android' },
  said: [] as string[],
}));

vi.mock('react-native', () => ({
  Platform: native.platform,
  AccessibilityInfo: {
    announceForAccessibility: (words: string) => native.said.push(words),
    announceForAccessibilityWithOptions: (words: string) => native.said.push(words),
  },
  View: () => null,
}));
vi.mock('./keyboardWatch.ts', () => ({ onceKeysDownThen: () => () => {} }));

const { onceTalkBackQuiet, readOut } = await import('./ReadOut.tsx');

// Each test starts long after the last, so what TalkBack was saying then is said in full.
let clock = Date.now();

const notice = 'Now working in Casa Lumen.';
const loading = 'Loading events…';

describe('TalkBack says each word handed to it in full (sc-110091)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    clock += 3_600_000;
    vi.setSystemTime(clock);
    native.said.length = 0;
  });

  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  it('holds words due while others are said until those are said in full', () => {
    readOut(loading);
    readOut(notice, { afterMs: TALKBACK_SETTLE_MS * 2 });

    vi.advanceTimersByTime(TALKBACK_SETTLE_MS);
    expect(native.said).toEqual([loading]);

    vi.advanceTimersByTime(TALKBACK_SETTLE_MS);
    expect(native.said).toEqual([loading]);

    vi.advanceTimersByTime(spokenMs(loading) - TALKBACK_SETTLE_MS);
    expect(native.said).toEqual([loading, notice]);
  });

  it('says words due once the others are said at once', () => {
    readOut(loading);
    vi.advanceTimersByTime(TALKBACK_SETTLE_MS + spokenMs(loading));
    readOut(notice, { afterMs: 0 });
    vi.advanceTimersByTime(0);

    expect(native.said).toEqual([loading, notice]);
  });

  it('moves on once every word handed over is said, not before', () => {
    const moved = vi.fn();
    readOut(notice, { afterMs: TALKBACK_SETTLE_MS * 2 });
    onceTalkBackQuiet(moved, 10_000);

    vi.advanceTimersByTime(TALKBACK_SETTLE_MS * 2);
    expect(moved).not.toHaveBeenCalled();

    vi.advanceTimersByTime(spokenMs(notice) + 100);
    expect(moved).toHaveBeenCalledOnce();
  });

  it('does not wait for words taken back unsaid', () => {
    const moved = vi.fn();
    const takeBack = readOut(loading);
    takeBack();
    onceTalkBackQuiet(moved, 10_000);

    expect(moved).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(TALKBACK_SETTLE_MS);
    expect(native.said).toEqual([]);
  });

  it('moves on after the most it waits, whatever is still waiting', () => {
    const moved = vi.fn();
    const takeBack = readOut(loading, { afterMs: 60_000 });
    onceTalkBackQuiet(moved, 5000);

    vi.advanceTimersByTime(5000);
    expect(moved).toHaveBeenCalledOnce();
    takeBack();
  });
});
