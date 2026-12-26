import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { spokenMs, TALKBACK_SETTLE_MS } from '../kit/readOut.ts';

const native = vi.hoisted(() => ({
  platform: { OS: 'android' },
  heard: [] as string[],
  finished: null as ((event: { announcement: string; success: boolean }) => void) | null,
}));

vi.mock('react-native', () => ({
  Platform: native.platform,
  AccessibilityInfo: {
    announceForAccessibility: (words: string) => native.heard.push(`said ${words}`),
    announceForAccessibilityWithOptions: (words: string) => native.heard.push(`said ${words}`),
    addEventListener: (
      name: string,
      handler: (event: { announcement: string; success: boolean }) => void,
    ) => {
      if (name === 'announcementFinished') native.finished = handler;
      return { remove: () => {} };
    },
  },
  View: () => null,
}));
vi.mock('./keyboardWatch.ts', () => ({ onceKeysDownThen: () => () => {} }));

const { moveThenSay, readOut } = await import('./ReadOut.tsx');

const status = 'We could not confirm whether Soirely accepted your message.';
const checking = 'Checking message status…';
const toStatus = () => native.heard.push('focus Check status');

// Each test starts long after the last, so what TalkBack was saying then is said in full.
let clock = Date.now();

describe('an unconfirmed send is said behind the move to Check status (sc-203546)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    clock += 3_600_000;
    vi.setSystemTime(clock);
    native.heard.length = 0;
    native.platform.OS = 'android';
  });

  afterEach(() => {
    vi.runAllTimers();
    vi.useRealTimers();
  });

  it('moves TalkBack once, before the words, so no move clears them', () => {
    moveThenSay(status, toStatus);

    vi.advanceTimersByTime(TALKBACK_SETTLE_MS);
    expect(native.heard).toEqual(['focus Check status']);
    vi.advanceTimersByTime(TALKBACK_SETTLE_MS);
    expect(native.heard).toEqual(['focus Check status', `said ${status}`]);
    vi.advanceTimersByTime(60_000);
    expect(native.heard).toEqual(['focus Check status', `said ${status}`]);
  });

  it('does not cut off words already being said', () => {
    readOut(checking);
    vi.advanceTimersByTime(TALKBACK_SETTLE_MS);
    moveThenSay(status, toStatus);

    vi.advanceTimersByTime(spokenMs(checking) - 1);
    expect(native.heard).toEqual([`said ${checking}`]);
    vi.advanceTimersByTime(1);
    expect(native.heard).toEqual([`said ${checking}`, 'focus Check status']);
  });

  it('neither moves nor says once taken back', () => {
    moveThenSay(status, toStatus)();
    vi.advanceTimersByTime(60_000);

    expect(native.heard).toEqual([]);
  });

  it('says nothing once taken back after the move', () => {
    const takeBack = moveThenSay(status, toStatus);
    vi.advanceTimersByTime(TALKBACK_SETTLE_MS);
    takeBack();
    vi.advanceTimersByTime(60_000);

    expect(native.heard).toEqual(['focus Check status']);
  });

  it('says the lookup a settle after a press that cuts the words off', () => {
    const takeBack = moveThenSay(status, toStatus);
    vi.advanceTimersByTime(TALKBACK_SETTLE_MS * 2);
    takeBack();
    readOut(checking);
    vi.advanceTimersByTime(TALKBACK_SETTLE_MS);

    expect(native.heard).toEqual(['focus Check status', `said ${status}`, `said ${checking}`]);
  });

  it('moves VoiceOver once it has said the words', () => {
    native.platform.OS = 'ios';
    moveThenSay(status, toStatus);

    vi.advanceTimersByTime(0);
    expect(native.heard).toEqual([`said ${status}`]);
    native.finished?.({ announcement: status, success: true });
    expect(native.heard).toEqual([`said ${status}`, 'focus Check status']);
  });
});
