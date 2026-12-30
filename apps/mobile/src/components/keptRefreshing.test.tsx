// @vitest-environment jsdom
import { type CSSProperties, type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { KeptRefreshing } from './Refreshing.tsx';

interface Box {
  style?: CSSProperties | false;
  accessibilityElementsHidden?: boolean;
  importantForAccessibility?: string;
  children?: ReactNode;
}

const { run } = vi.hoisted(() => ({ run: { start: vi.fn(), stop: vi.fn() } }));

vi.mock('react-native', () => {
  class Value {
    setValue() {}
    interpolate() {
      return '0deg';
    }
  }

  return {
    Animated: { Value, View: () => null, loop: () => run, timing: () => null },
    Easing: {},
    StyleSheet: { create: (styles: unknown) => styles },
    View: ({ style, accessibilityElementsHidden, importantForAccessibility, children }: Box) => (
      <div
        style={Array.isArray(style) ? undefined : style || undefined}
        data-ios-hidden={accessibilityElementsHidden}
        data-android={importantForAccessibility}
      >
        {children}
      </div>
    ),
  };
});
vi.mock('react-native-svg', () => ({ default: () => null, Circle: () => null, Path: () => null }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../reducedMotion.ts', () => ({ useReducedMotion: () => false }));
vi.mock('./Text.tsx', () => ({
  Text: ({ children }: { children: ReactNode }) => <p>{children}</p>,
}));
vi.mock('./Title.tsx', () => ({ Title: () => null }));

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.clearAllMocks();
  host = document.createElement('div');
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

function kept(showing: boolean) {
  act(() => root.render(<KeptRefreshing testID="reload" showing={showing} />));
  const box = host.firstElementChild as HTMLElement;

  return {
    words: box.textContent,
    opacity: box.style.opacity,
    ios: box.dataset['iosHidden'],
    android: box.dataset['android'],
  };
}

it('keeps its words laid out at rest, unseen, still and skipped by both screen readers (sc-215926)', () => {
  expect(kept(false)).toEqual({
    words: 'eventsScreen.refreshing',
    opacity: '0',
    ios: 'true',
    android: 'no-hide-descendants',
  });
  expect(run.start).not.toHaveBeenCalled();
});

it('is seen, turning and read while it shows', () => {
  expect(kept(true)).toEqual({
    words: 'eventsScreen.refreshing',
    opacity: '',
    ios: 'false',
    android: 'auto',
  });
  expect(run.start).toHaveBeenCalledOnce();
});

it('shows the words it is handed, as the demo hands it Portuguese', () => {
  act(() => root.render(<KeptRefreshing testID="reload" showing words="A atualizar…" />));

  expect(host.textContent).toBe('A atualizar…');
});
