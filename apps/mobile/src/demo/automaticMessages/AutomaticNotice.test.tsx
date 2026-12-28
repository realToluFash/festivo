// @vitest-environment jsdom
import { type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { tokens } from '../../theme/tokens.ts';
import { AutomaticNotice } from './AutomaticNotice.tsx';
import { AutomaticWords } from './AutomaticSpeech.tsx';

const device = vi.hoisted(() => ({ screenReader: false, said: [] as string[] }));

vi.mock('react-native', () => {
  interface DrawnProps {
    children?: ReactNode;
    onTouchStart?: () => void;
    onTouchEnd?: () => void;
    onPress?: () => void;
    testID?: string;
    accessibilityLabel?: string;
  }
  const Drawn = ({ children, onTouchStart, onTouchEnd, testID }: DrawnProps) => (
    <div data-testid={testID} onMouseDown={onTouchStart} onMouseUp={onTouchEnd}>
      {children}
    </div>
  );

  return {
    AccessibilityInfo: { isScreenReaderEnabled: () => Promise.resolve(device.screenReader) },
    Animated: { View: Drawn },
    Pressable: ({ onPress, testID, accessibilityLabel }: DrawnProps) => (
      <button data-testid={testID} aria-label={accessibilityLabel} onClick={onPress} />
    ),
    StyleSheet: { create: (styles: unknown) => styles },
    View: Drawn,
  };
});
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0 }) }));
vi.mock('../../components/ReadOut.tsx', () => ({
  useReadOut: (words: string) => device.said.push(words),
}));
vi.mock('../../components/settingsShell.ts', () => ({ useShellLayout: () => 'phone' }));
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({ KitMark: () => null }));
vi.mock('../layerHooks.ts', () => ({ useRise: () => ({ interpolate: () => 1 }) }));
vi.mock('../overviewStages/StageMarks.tsx', () => ({
  Words: ({ children }: { children: ReactNode }) => children,
  useMarkSize: (size: number) => size,
}));

const WORDS = 'Before you come: Also by SMS and WhatsApp is still on.';
const onClose = vi.fn();
let host: HTMLElement;
let root: Root;

const show = () =>
  act(() =>
    root.render(
      <AutomaticWords key={String(device.screenReader)} language="en">
        <AutomaticNotice words={WORDS} onClose={onClose} />
      </AutomaticWords>,
    ),
  );
const wait = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));
const touch = (kind: 'mousedown' | 'mouseup') =>
  act(() => {
    host
      .querySelector('[data-testid="demo.automatic.notice"]')
      ?.dispatchEvent(new MouseEvent(kind, { bubbles: true }));
  });

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  Object.assign(device, { screenReader: false, said: [] });
  onClose.mockReset();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  show();
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the brief notice', () => {
  it('is read out as it comes, and goes by itself', async () => {
    expect([host.textContent, device.said[0]]).toEqual([WORDS, WORDS]);
    await wait(tokens.toastLifetime - 500);
    expect(onClose).not.toHaveBeenCalled();
    await wait(1000);

    expect(onClose).toHaveBeenCalled();
  });

  it('stays for as long as it is held', async () => {
    await wait(1000);
    touch('mousedown');
    await wait(tokens.toastLifetime * 2);
    expect(onClose).not.toHaveBeenCalled();
    touch('mouseup');
    await wait(tokens.toastLifetime);

    expect(onClose).toHaveBeenCalled();
  });

  it('closes on its cross', () => {
    const cross = host.querySelector<HTMLElement>('[data-testid="demo.automatic.notice.close"]');
    act(() => cross?.click());

    expect([onClose.mock.calls.length, cross?.ariaLabel]).toEqual([1, 'Close']);
  });
});

it('stays until it is closed where a screen reader is on', async () => {
  device.screenReader = true;
  show();
  await wait(tokens.toastLifetime * 3);

  expect(onClose).not.toHaveBeenCalled();
});
