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

const { sayThenMove } = await import('./ReadOut.tsx');

const refusal = 'Fix or remove 1 row to continue.';
const toField = () => native.heard.push('focus field');

// Each test starts long after the last, so what TalkBack was saying then is said in full.
let clock = Date.now();

describe('a refused Add is said in full before the focus goes to the field to fix (sc-149070)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    clock += 3_600_000;
    vi.setSystemTime(clock);
    native.heard.length = 0;
  });

  afterEach(() => {
    vi.runAllTimers();
    vi.useRealTimers();
  });

  it('moves TalkBack to the field only once the refusal is said', () => {
    native.platform.OS = 'android';
    sayThenMove(refusal, toField);

    vi.advanceTimersByTime(TALKBACK_SETTLE_MS);
    expect(native.heard).toEqual([`said ${refusal}`]);
    vi.advanceTimersByTime(spokenMs(refusal) + 100);
    expect(native.heard).toEqual([`said ${refusal}`, 'focus field']);
  });

  it('moves VoiceOver to the field once it says the refusal is finished', () => {
    native.platform.OS = 'ios';
    sayThenMove(refusal, toField);

    vi.advanceTimersByTime(500);
    expect(native.heard).toEqual([`said ${refusal}`]);
    native.finished?.({ announcement: refusal, success: true });
    expect(native.heard).toEqual([`said ${refusal}`, 'focus field']);
  });

  it('says each refused press again', () => {
    native.platform.OS = 'android';
    sayThenMove(refusal, toField);
    vi.advanceTimersByTime(10_000);
    sayThenMove(refusal, toField);
    vi.advanceTimersByTime(10_000);

    expect(native.heard).toEqual([
      `said ${refusal}`,
      'focus field',
      `said ${refusal}`,
      'focus field',
    ]);
  });

  it('neither says nor moves once taken back', () => {
    native.platform.OS = 'android';
    sayThenMove(refusal, toField)();
    vi.advanceTimersByTime(10_000);

    expect(native.heard).toEqual([]);
  });

  it('does not move once taken back while the refusal is being said', () => {
    native.platform.OS = 'ios';
    const takeBack = sayThenMove(refusal, toField);
    vi.advanceTimersByTime(0);
    takeBack();
    native.finished?.({ announcement: refusal, success: true });

    expect(native.heard).toEqual([`said ${refusal}`]);
  });
});
