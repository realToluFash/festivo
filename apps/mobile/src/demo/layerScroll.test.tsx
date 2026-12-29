// @vitest-environment jsdom
import { act, useLayoutEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import type { ScrollViewInstance } from 'react-native';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { useLayerScroll } from './layerHooks.ts';

const shell = vi.hoisted(() => ({ layout: 'landscape' }));
const scrollTo = vi.hoisted(() => vi.fn());
const sight = vi.hoisted(() => ({ scroll: null as { current: ScrollViewInstance | null } | null }));
vi.mock('react-native', () => ({
  Animated: {},
  Keyboard: { isVisible: () => false },
  PanResponder: {},
}));
vi.mock('../components/focusedFieldInSight.ts', () => ({
  useFocusedFieldInSight: (scroll: typeof sight.scroll) => {
    sight.scroll = scroll;

    return { scrolled: () => {}, touched: () => {} };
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
