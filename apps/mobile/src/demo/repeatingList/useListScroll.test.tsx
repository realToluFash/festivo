// @vitest-environment jsdom
import { act, useEffect } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { type ListScroll, useListScroll } from './useListScroll.ts';

const SETTLED = 500;
const keysShown = vi.hoisted(() => new Set<() => void>());

vi.mock('react-native', () => ({
  Keyboard: {
    addListener: (_name: string, shown: () => void) => {
      keysShown.add(shown);

      return { remove: () => keysShown.delete(shown) };
    },
  },
}));
vi.mock('../../components/intoView.ts', () => ({ SETTLED_MS: 500 }));
vi.mock('../../components/keyboardWatch.ts', () => ({ keyboardTopNow: () => 400 }));
vi.mock('../../kit/keyboard.ts', () => ({ shownAboveKeys: () => 400 }));

let root: Root;
let list: ListScroll;
const scrollTo = vi.fn();
const field = {
  isFocused: vi.fn(() => true),
  measureLayout: (_content: unknown, found: (...box: number[]) => void) => found(0, 900, 300, 48),
};

function Page() {
  const drawn = useListScroll();
  useEffect(() => {
    list = drawn;
  });

  return null;
}

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.useFakeTimers();
  root = createRoot(document.createElement('div'));
  act(() => root.render(<Page />));
  Object.assign(list.scroll, {
    current: {
      scrollTo,
      getInnerViewRef: () => ({}),
      getNativeScrollRef: () => ({
        measureInWindow: (found: (...box: number[]) => void) => found(0, 0, 375, 800),
      }),
    },
  });
  list.showNew(field as unknown as Parameters<ListScroll['showNew']>[0], []);
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  keysShown.clear();
  scrollTo.mockClear();
  field.isFocused.mockReturnValue(true);
});

const passes = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const keysRise = () => [...keysShown].forEach((shown) => shown());

it('follows the new field as the keys rise and settle, and not when they rise again', async () => {
  await passes(SETTLED);
  scrollTo.mockClear();
  keysRise();
  await passes(0);
  expect(scrollTo).toHaveBeenCalledTimes(1);
  await passes(SETTLED);
  expect(scrollTo).toHaveBeenCalledTimes(2);

  keysRise();
  await passes(SETTLED);
  expect(scrollTo).toHaveBeenCalledTimes(2);
});

it('leaves the page alone when the keys rise for another field', async () => {
  await passes(SETTLED);
  scrollTo.mockClear();
  field.isFocused.mockReturnValue(false);
  keysRise();
  await passes(SETTLED);
  expect(scrollTo).not.toHaveBeenCalled();
  expect(keysShown.size).toBe(0);
});
