// @vitest-environment jsdom
import { act, useLayoutEffect } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import type { ScrollViewInstance, ViewInstance } from 'react-native';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { tokens } from '../../theme/tokens.ts';
import { ToastTop } from '../toastTop.ts';
import { type SavedRow, useClearOfToast } from './useClearOfToast.ts';

vi.mock('react-native', () => ({ Keyboard: {} }));
vi.mock('../../components/focusedField.ts', () => ({}));
vi.mock('../../components/keyboardWatch.ts', () => ({}));
vi.mock('../../components/screenReaderNow.ts', () => ({}));

const SCROLL = { top: 100, height: 500 };
const TOAST = 480;
const ROW_HEIGHT = 60;
const CONTENT = 900;

let host: HTMLElement;
let root: Root;
let room = 0;
let onOffset: (y: number) => void;
const scrolled: number[] = [];

const content = {
  measureInWindow: (then: (...at: number[]) => void) => then(0, 0, 0, CONTENT + room),
};
const view = {
  getInnerViewRef: () => content,
  getNativeScrollRef: () => ({
    measureInWindow: (then: (...at: number[]) => void) => then(0, SCROLL.top, 0, SCROLL.height),
  }),
  scrollTo: ({ y }: { y: number }) => {
    scrolled.push(y);
    onOffset(y);
  },
} as unknown as ScrollViewInstance;
const scroll = { current: view };

const rowAt = (contentY: number): SavedRow => ({
  row: () =>
    ({
      measureLayout: (_of: unknown, then: (...at: number[]) => void) =>
        then(0, contentY, 0, ROW_HEIGHT),
    }) as unknown as ViewInstance,
});

function Page({ saved }: { saved: SavedRow | null }) {
  const clear = useClearOfToast(scroll, saved);
  useLayoutEffect(() => {
    const grew = clear.room !== room;
    room = clear.room;
    onOffset = clear.onOffset;
    if (grew) clear.onContentSizeChange();
  });

  return null;
}

const draw = (top: number | null, saved: SavedRow | null) =>
  act(() =>
    root.render(
      <ToastTop.Provider value={top}>
        <Page saved={saved} />
      </ToastTop.Provider>,
    ),
  );

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  room = 0;
  scrolled.length = 0;
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

it('rests the saved row above the toast, and leaves it there as the toast goes (sc-190508)', () => {
  const saved = rowAt(400);
  draw(null, saved);
  expect(scrolled).toEqual([]);

  draw(TOAST, saved);
  const [to = 0] = scrolled;
  expect(SCROLL.top + 400 - to + ROW_HEIGHT).toBe(TOAST - tokens.spaceLg);

  draw(null, saved);
  expect(room).toBe(0);
  expect(scrolled).toEqual([to]);
});

it('gives the page’s last row room to clear the toast, and takes it back with the toast (sc-190508)', () => {
  const saved = rowAt(CONTENT - ROW_HEIGHT);
  draw(TOAST, saved);
  const [to = 0] = scrolled;
  expect(room).toBe(SCROLL.top + SCROLL.height - TOAST);
  expect(SCROLL.top + CONTENT - to).toBe(TOAST - tokens.spaceLg);

  draw(null, saved);
  expect(room).toBe(0);
  expect(scrolled).toEqual([to, CONTENT - SCROLL.height]);
});

it('moves nothing for a row already clear of it, or with no row saved (sc-190508)', () => {
  draw(TOAST, rowAt(40));
  draw(null, null);
  draw(TOAST, null);

  expect(room).toBe(SCROLL.top + SCROLL.height - TOAST);
  expect(scrolled).toEqual([]);
});
