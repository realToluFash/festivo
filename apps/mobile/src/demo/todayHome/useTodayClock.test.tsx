// @vitest-environment jsdom
import { act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { useTodayClock } from './useTodayClock.ts';

const app = vi.hoisted(() => ({ changes: (_state: string) => undefined as void }));

vi.mock('react-native', () => ({
  AppState: {
    addEventListener: (_name: string, changes: (state: string) => void) => {
      app.changes = changes;

      return { remove: () => undefined };
    },
  },
}));

const box = document.createElement('div');
const told: string[] = [];
let root: Root;

function Clock({ at }: { at: string }) {
  const now = useTodayClock(at, () => told.push(`before, at ${box.textContent}`));

  return now.toISOString().slice(11, 19);
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  told.length = 0;
  root = createRoot(box);
  act(() => root.render(<Clock at="2026-11-07T14:59:40Z" />));
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('turns on the minute, and says so before the page is drawn for it (sc-203809)', () => {
  expect(box.textContent).toBe('14:59:40');
  act(() => vi.advanceTimersByTime(19_000));
  expect(box.textContent).toBe('14:59:40');
  act(() => vi.advanceTimersByTime(1000));
  expect(box.textContent).toBe('15:00:00');
  expect(told).toEqual(['before, at 14:59:40']);
  act(() => vi.advanceTimersByTime(60_000));
  expect(box.textContent).toBe('15:01:00');
});

it('is read again as the app comes back to the front (sc-203809)', () => {
  vi.setSystemTime(Date.now() + 7_200_000);
  act(() => app.changes('background'));
  expect(box.textContent).toBe('14:59:40');
  act(() => app.changes('active'));
  expect(box.textContent).toBe('16:59:40');
});
