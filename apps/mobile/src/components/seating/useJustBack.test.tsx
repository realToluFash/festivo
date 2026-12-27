// @vitest-environment jsdom
import { act, useLayoutEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { RETURN_MS } from '../../unreachable.ts';
import { useJustBack } from './useJustBack.ts';

const app = vi.hoisted(() => ({ change: (_now: string) => {} }));
vi.mock('react-native', () => ({
  AppState: {
    currentState: 'active',
    addEventListener: (_: string, heard: (now: string) => void) => {
      app.change = heard;
      return { remove: () => undefined };
    },
  },
}));

let justBack: boolean;
let root: ReturnType<typeof createRoot>;
function Screen() {
  const now = useJustBack();
  useLayoutEffect(() => {
    justBack = now;
  });

  return null;
}
const change = (...states: string[]) => act(async () => states.forEach((now) => app.change(now)));

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  root = createRoot(document.createElement('div'));
  await act(async () => root.render(<Screen />));
});

afterEach(async () => {
  await act(async () => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('is true for a while from each return to the app', async () => {
  expect(justBack).toBe(false);
  await change('background', 'active');
  await act(() => vi.advanceTimersByTimeAsync(RETURN_MS - 1));
  expect(justBack).toBe(true);
  await change('background', 'active');
  await act(() => vi.advanceTimersByTimeAsync(RETURN_MS - 1));
  expect(justBack).toBe(true);
  await act(() => vi.advanceTimersByTimeAsync(1));
  expect(justBack).toBe(false);
});

it('stays false when the app was only covered, by Control Centre for one', async () => {
  await change('inactive', 'active');
  expect(justBack).toBe(false);
});
