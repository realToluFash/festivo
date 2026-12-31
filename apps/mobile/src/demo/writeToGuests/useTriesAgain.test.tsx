// @vitest-environment jsdom
import { act, useLayoutEffect } from 'react';
import type { ViewInstance } from 'react-native';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { type Retry, useTriesAgain } from './useTriesAgain.ts';

const focus = vi.hoisted(() => ({ reader: false, on: null as unknown, asked: 0 }));

vi.mock('../../components/ReadOut.tsx', () => ({ readOut: () => undefined }));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  useScreenReaderOn: () => focus.reader,
  screenReaderHolds: (view: unknown) => {
    focus.asked += 1;

    return Promise.resolve(view != null && view === focus.on);
  },
}));

const AGAIN = {} as ViewInstance;
let root: Root;
let retry: Retry;

function Tries({ alone = false }: { alone?: boolean }) {
  const now = useTriesAgain({ finds: () => false, alone, language: 'en' });
  useLayoutEffect(() => {
    retry = now;
  });

  return null;
}
const draw = (alone = false) => act(() => root.render(<Tries alone={alone} />));
const answered = (time = 1200) => act(() => vi.advanceTimersByTimeAsync(time));

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  Object.assign(focus, { reader: false, on: null, asked: 0 });
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('tells whether a keyboard’s focus was on Try again as the try failed', async () => {
  draw();
  retry.watched.retryRef(AGAIN);
  retry.watched.held.onFocus();
  act(() => retry.again());
  await answered();
  expect([retry.still, retry.held]).toEqual([true, { keys: true, reader: false }]);
  act(() => retry.again());
  retry.watched.held.onBlur();
  await answered();

  expect([retry.still, retry.held]).toEqual([true, { keys: false, reader: false }]);
  expect(focus.asked).toBe(0);
});

it('forgets a keyboard’s focus with the button it was on', async () => {
  draw();
  retry.watched.retryRef(AGAIN);
  retry.watched.held.onFocus();
  retry.watched.retryRef(null);
  act(() => retry.again());
  await answered();

  expect(retry.held.keys).toBe(false);
});

it.each([
  ['on Try again', AGAIN, true],
  ['elsewhere', {}, false],
])('tells whether a screen reader was there, with it %s', async (_, on, reader) => {
  Object.assign(focus, { reader: true, on });
  draw();
  retry.watched.retryRef(AGAIN);
  act(() => retry.again());
  await answered();

  expect([retry.busy, retry.still, retry.held]).toEqual([false, true, { keys: false, reader }]);
});

it('tells it of a try nobody pressed too', async () => {
  Object.assign(focus, { reader: true, on: AGAIN });
  draw(true);
  retry.watched.retryRef(AGAIN);
  await answered(5000);

  expect([retry.still, retry.held.reader]).toEqual([true, true]);
});
