// @vitest-environment jsdom
import { act, useLayoutEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import type { ScrollViewInstance } from 'react-native';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { useLayerScroll } from './layerHooks.ts';

const shell = vi.hoisted(() => ({ layout: 'landscape' }));
const scrollTo = vi.hoisted(() => vi.fn());
const lookAgain = vi.hoisted(() => vi.fn());
const sight = vi.hoisted(() => ({ scroll: null as { current: ScrollViewInstance | null } | null }));
vi.mock('react-native', () => ({
  Animated: {},
  Keyboard: { isVisible: () => false },
  PanResponder: {},
}));
vi.mock('../components/focusedFieldInSight.ts', () => ({
  useFocusedFieldInSight: (scroll: typeof sight.scroll) => {
    sight.scroll = scroll;

    return { scrolled: () => {}, touched: () => {}, glided: () => {}, resized: lookAgain };
  },
}));
vi.mock('../components/Screen.tsx', () => ({
  SETTLED_MS: 0,
  useBodyScreenScroll: () => ({ scrolled: new Set(), resized: new Set() }),
  useWindowOrigin: () => 0,
}));
vi.mock('../components/screenReaderFocus.ts', () => ({ moveScreenReaderFocus: () => {} }));
vi.mock('../components/settingsShell.ts', () => ({ useShellLayout: () => shell.layout }));
vi.mock('../motion.ts', () => ({ glide: () => {} }));
vi.mock('../reducedMotion.ts', () => ({ useReducedMotion: () => false }));

const ROOM = { landscape: 500, portrait: 900 };
let body: ReturnType<typeof useLayerScroll>;
let root: ReturnType<typeof createRoot>;

function Layer({ lands }: { lands?: (y: number) => number }) {
  const scroll = useRef({ scrollTo } as unknown as ScrollViewInstance);
  const now = useLayerScroll(scroll, { lands });
  useLayoutEffect(() => {
    body = now;
  });

  return null;
}

const scrolled = (y: number, height: number) =>
  body.handlers.onScroll({
    nativeEvent: { contentOffset: { y }, layoutMeasurement: { height } },
  });
const turn = async (layout: keyof typeof ROOM) => {
  shell.layout = layout;
  await act(async () => root.render(<Layer />));
};

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  scrollTo.mockClear();
  lookAgain.mockClear();
  root = createRoot(document.createElement('div'));
  await turn('landscape');
});

afterEach(async () => {
  await act(async () => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('goes back to where it was scrolled, not to where the turn cut it', async () => {
  scrolled(175, ROOM.landscape);
  scrolled(71, ROOM.portrait);
  await turn('portrait');
  await turn('landscape');
  body.laidOut();

  expect(scrollTo).toHaveBeenLastCalledWith({ y: 175, animated: false });
});

it('goes back to the last scroll when only the place changed', async () => {
  scrolled(175, ROOM.landscape);
  scrolled(71, ROOM.landscape);
  await turn('portrait');
  await turn('landscape');
  body.laidOut();

  expect(scrollTo).toHaveBeenLastCalledWith({ y: 71, animated: false });
});

it('ends a move that brings the field into sight where the page may rest', async () => {
  await act(async () => root.render(<Layer lands={(y) => Math.ceil(y / 50) * 50} />));
  sight.scroll?.current?.scrollTo({ y: 170, animated: true });

  expect(scrollTo).toHaveBeenLastCalledWith({ y: 200, animated: true });
});

const bring = (to: number, ends: number) => {
  sight.scroll?.current?.scrollTo({ y: to, animated: true });
  if (ends !== body.offset.current) scrolled(ends, ROOM.landscape);
};

it('looks again once a glide to the field ends, as the page may have ended sooner then', () => {
  bring(153, 142);
  expect(lookAgain).not.toHaveBeenCalled();

  body.handlers.onMomentumScrollEnd();
  expect(lookAgain).toHaveBeenCalledTimes(1);

  body.handlers.onMomentumScrollEnd();
  expect(lookAgain).toHaveBeenCalledTimes(1);
});

it('waits for the end of its own glide, not of the one that stopped for it', () => {
  sight.scroll?.current?.scrollTo({ y: 153, animated: true });
  body.handlers.onMomentumScrollEnd();
  expect(lookAgain).not.toHaveBeenCalled();

  scrolled(142, ROOM.landscape);
  body.handlers.onMomentumScrollEnd();
  expect(lookAgain).toHaveBeenCalledTimes(1);
});

it('stops looking where the glide could go no further', () => {
  scrolled(142, ROOM.landscape);
  bring(153, 142);
  body.handlers.onMomentumScrollEnd();

  expect(lookAgain).not.toHaveBeenCalled();
});

it('leaves the page where a finger stopped the glide', () => {
  bring(153, 60);
  body.handlers.onTouchStart();
  body.handlers.onMomentumScrollEnd();

  expect(lookAgain).not.toHaveBeenCalled();
});
