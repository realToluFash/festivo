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
let first: (from: Date, to: Date) => Promise<void> | null;
let root: Root;

function Clock({ at }: { at: string }) {
  const now = useTodayClock(
    at,
    () => told.push(`before, at ${box.textContent}`),
    (from, to) => first(from, to),
  );

  return now.toISOString().slice(11, 19);
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  told.length = 0;
  first = () => null;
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

it('waits for what is asked first, and turns all the same where that fails (sc-203809)', async () => {
  const answers: { gives: () => void; fails: () => void }[] = [];
  first = (from, to) => {
    told.push([from, to].map((one) => one.toISOString().slice(11, 19)).join(' to '));

    return new Promise((gives, fails) => answers.push({ gives, fails }));
  };
  act(() => vi.advanceTimersByTime(20_000));
  expect(told).toEqual(['14:59:40 to 15:00:00']);
  expect(box.textContent).toBe('14:59:40');
  await act(async () => answers[0]?.gives());
  expect(told).toEqual(['14:59:40 to 15:00:00', 'before, at 14:59:40']);
  expect(box.textContent).toBe('15:00:00');

  act(() => vi.advanceTimersByTime(60_000));
  expect(told.at(-1)).toBe('15:00:00 to 15:01:00');
  await act(async () => answers[1]?.fails());
  expect(box.textContent).toBe('15:01:00');
});

it('asks about an hour once, and about what passed meanwhile after the answer (sc-203809)', async () => {
  const answers: (() => void)[] = [];
  first = (from, to) => {
    told.push([from, to].map((one) => one.toISOString().slice(11, 19)).join(' to '));

    return new Promise((gives) => answers.push(gives));
  };
  act(() => vi.advanceTimersByTime(20_000));
  vi.setSystemTime(Date.now() + 5000);
  act(() => app.changes('active'));
  expect(told).toEqual(['14:59:40 to 15:00:00']);
  await act(async () => answers[0]?.());
  expect(told.at(-1)).toBe('15:00:00 to 15:00:05');
  expect(box.textContent).toBe('15:00:00');
  await act(async () => answers[1]?.());
  expect(box.textContent).toBe('15:00:05');
  expect(answers).toHaveLength(2);
});

it('draws nothing for an answer that comes once the page has gone (sc-203809)', async () => {
  let gives = () => undefined as void;
  first = () =>
    new Promise((answer) => {
      gives = answer;
    });
  act(() => vi.advanceTimersByTime(20_000));
  act(() => root.unmount());
  await act(async () => gives());
  expect(told).toEqual([]);
  root = createRoot(box);
});
