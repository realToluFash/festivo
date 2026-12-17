import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { voiceOverSaidByMs } from '../kit/readOut.ts';

const native = vi.hoisted(() => ({
  platform: { OS: 'ios' },
  heard: [] as string[],
  finished: null as ((event: { announcement: string; success: boolean }) => void) | null,
}));

vi.mock('../../modules/keyboard-focus/index.ts', () => ({ keyOrderModule: null }));
vi.mock('../../modules/screen-reader-focus/index.ts', () => ({ screenReaderFocusModule: null }));

vi.mock('react-native', () => ({
  Platform: native.platform,
  AccessibilityInfo: {
    announceForAccessibility: (words: string) => native.heard.push(`said ${words}`),
    announceForAccessibilityWithOptions: (words: string) => native.heard.push(`said ${words}`),
    setAccessibilityFocus: (node: number) => native.heard.push(`focus ${node}`),
    sendAccessibilityEvent: () => native.heard.push('hover'),
    isScreenReaderEnabled: () => Promise.resolve(true),
    addEventListener: (
      name: string,
      handler: (event: { announcement: string; success: boolean }) => void,
    ) => {
      if (name === 'announcementFinished') native.finished = handler;
      return { remove: () => {} };
    },
  },
  findNodeHandle: (view: { node: number }) => view.node,
  View: () => null,
}));
vi.mock('./keyboardWatch.ts', () => ({ onceKeysDownThen: () => () => {} }));

const { readOut } = await import('./ReadOut.tsx');
const { moveScreenReaderFocus } = await import('./screenReaderFocus.ts');

type Target = Parameters<typeof moveScreenReaderFocus>[0];
const target = (node: number) => ({ isConnected: true, node }) as unknown as Target;
const opener = target(7);
const result = 'Time zone changed to Lagos. Times in your emails now use it.';

describe('VoiceOver says a result in full before focus goes back (sc-133512)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    native.platform.OS = 'ios';
    native.heard.length = 0;
  });

  afterEach(() => {
    vi.runAllTimers();
    vi.useRealTimers();
  });

  it('moves focus once VoiceOver says the result is finished, not before', () => {
    readOut(result);
    vi.advanceTimersByTime(0);
    moveScreenReaderFocus(opener);
    vi.advanceTimersByTime(1000);
    expect(native.heard).toEqual([`said ${result}`]);

    native.finished?.({ announcement: result, success: true });
    expect(native.heard).toEqual([`said ${result}`, 'focus 7']);
  });

  it('moves focus at the latest once the result is surely said, when VoiceOver never says', () => {
    readOut(result);
    vi.advanceTimersByTime(0);
    moveScreenReaderFocus(opener);
    vi.advanceTimersByTime(voiceOverSaidByMs(result) - 200);
    expect(native.heard).toEqual([`said ${result}`]);

    vi.advanceTimersByTime(200);
    expect(native.heard).toEqual([`said ${result}`, 'focus 7']);
  });

  it('moves focus at once when nothing is being said', () => {
    moveScreenReaderFocus(opener);
    expect(native.heard).toEqual(['focus 7']);
  });

  it('says a result handed over after the move, and moves only once', () => {
    moveScreenReaderFocus(opener);
    readOut(result);
    vi.advanceTimersByTime(0);
    native.finished?.({ announcement: result, success: true });
    expect(native.heard).toEqual(['focus 7', `said ${result}`]);
  });

  it('takes the later of two moves waiting on the result', () => {
    readOut(result);
    vi.advanceTimersByTime(0);
    moveScreenReaderFocus(opener);
    moveScreenReaderFocus(target(9));
    native.finished?.({ announcement: result, success: true });
    expect(native.heard).toEqual([`said ${result}`, 'focus 9']);
  });

  it('leaves TalkBack as it was', () => {
    native.platform.OS = 'android';
    readOut(result, { afterMs: 0 });
    vi.advanceTimersByTime(0);
    moveScreenReaderFocus(opener);
    expect(native.heard).toEqual([`said ${result}`, 'hover']);
  });
});
