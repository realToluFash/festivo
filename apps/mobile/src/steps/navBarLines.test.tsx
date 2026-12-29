// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { NavBar } from './StepScreen.tsx';

type Child = { children?: ReactNode };

const phone = vi.hoisted(() => ({ fontScale: 1 }));

vi.mock('react-native', () => ({
  Animated: {
    Value: class {},
    View: () => null,
    timing: () => ({ start: () => {}, stop: () => {} }),
  },
  Platform: { OS: 'ios', Version: '26', select: (of: { ios?: unknown }) => of.ios },
  Pressable: ({ children, testID }: Child & { testID?: string }) => (
    <button data-testid={testID}>{children}</button>
  ),
  StyleSheet: { create: (sheet: unknown) => sheet, absoluteFill: {}, hairlineWidth: 1 },
  View: ({ children, style }: Child & { style?: unknown }) => (
    <div data-way={Object.assign({}, ...[style].flat(9).filter(Boolean)).flexDirection}>
      {children}
    </div>
  ),
  useWindowDimensions: () => ({ width: 375, height: 667, scale: 2, fontScale: phone.fontScale }),
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({}) }));
vi.mock('react-native-svg', () => ({ default: () => null, Path: () => null }));
vi.mock('../components/Buttons.tsx', () => ({
  QuietButton: ({ label }: { label: string }) => <button>{label}</button>,
}));
vi.mock('../components/focusedField.ts', () => ({ controlTaken: () => {} }));
vi.mock('../components/Screen.tsx', () => ({}));
vi.mock('../components/keyboardWatch.ts', () => ({}));
vi.mock('../components/landedScreen.ts', () => ({}));
vi.mock('../components/screenReaderFocus.ts', () => ({}));
vi.mock('../components/turnWatch.ts', () => ({}));
vi.mock('../layout/useLayout.ts', () => ({ useLayout: () => ({ kind: 'phone' }) }));
vi.mock('../motion.ts', () => ({ glide: () => ({ start: () => {}, stop: () => {} }) }));
vi.mock('../reducedMotion.ts', () => ({ useReducedMotion: () => true }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const LARGEST_ORDINARY = 1.353;
const FIRST_ACCESSIBILITY = 1.786;
const LARGEST = 3.119;

const host = document.createElement('div');
let root: ReturnType<typeof createRoot>;

const wayAt = async (fontScale: number, left: 'back' | { label: string; onPress: () => void }) => {
  phone.fontScale = fontScale;
  await act(async () =>
    root.render(
      <NavBar left={left} onLeft={() => {}} right={{ label: 'Skip', onPress: () => {} }} />,
    ),
  );
  expect(host.textContent).toContain('Skip');

  return host.firstElementChild?.getAttribute('data-way');
};
const signOut = { label: 'Sign out', onPress: () => {} };

beforeEach(() => {
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
});

it('keeps Sign out and Skip on one line up to the largest ordinary text size', async () => {
  expect(await wayAt(1, signOut)).toBe('row');
  expect(await wayAt(LARGEST_ORDINARY, signOut)).toBe('row');
});

it('gives Sign out a line of its own at the accessibility sizes, where it pushed Skip off a phone', async () => {
  expect(await wayAt(FIRST_ACCESSIBILITY, signOut)).toBe('column');
  expect(await wayAt(LARGEST, signOut)).toBe('column');
});

it('keeps one line at every size beside the back arrow, which leaves the room', async () => {
  expect(await wayAt(LARGEST, 'back')).toBe('row');
});
