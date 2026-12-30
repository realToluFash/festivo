// @vitest-environment jsdom
import { type ReactNode, act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import DemoLayout from '../../app/demo/_layout.tsx';

const clock = vi.hoisted(() => ({ style: 'light', asks: null as 'light' | null }));

vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: object) => styles },
  useWindowDimensions: () => ({ width: 834, height: 1210 }),
  View: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock('expo-linking', () => ({ addEventListener: () => ({ remove: () => undefined }) }));
vi.mock('expo-router', () => {
  const Stack = () => {
    useEffect(() => {
      if (clock.asks != null) clock.style = clock.asks;
    }, []);

    return null;
  };

  return { Redirect: () => null, Stack: Object.assign(Stack, { Screen: () => null }) };
});
vi.mock('expo-status-bar', () => ({
  setStatusBarStyle: (style: string) => {
    clock.style = style;
  },
}));
vi.mock('../config.ts', () => ({ config: { environment: 'development' } }));
vi.mock('./DemoScreen.tsx', () => ({ useStepsInSheet: () => false }));
vi.mock('./gate.ts', () => ({ demoOpens: () => true }));
vi.mock('./settings/savedName.ts', () => ({ forgetName: vi.fn(), startAgain: vi.fn() }));
vi.mock('./stackedSheet/stackedSheet.ts', () => ({
  DemoInSheet: ({ children }: { children: ReactNode }) => <>{children}</>,
  heldInSheet: () => false,
}));
vi.mock('../layout/useLayout.ts', () => ({ useLayout: () => ({ kind: 'tabletPortrait' }) }));
vi.mock('../reducedMotion.ts', () => ({ useReducedMotion: () => false }));

const openedOver = (asks: 'light' | null) => {
  Object.assign(clock, { style: 'light', asks });
  const root = createRoot(document.createElement('div'));
  act(() => root.render(<DemoLayout />));
  const { style } = clock;
  act(() => root.unmount());

  return style;
};

beforeEach(() => void vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true));
afterEach(() => void vi.unstubAllGlobals());

it('gives a demo opened over Welcome a dark clock, unless its own page asks for a light one', () => {
  expect(openedOver(null)).toBe('dark');
  expect(openedOver('light')).toBe('light');
});
