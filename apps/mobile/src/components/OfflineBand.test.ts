// @vitest-environment jsdom
import { act, createElement, type ReactNode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { Platform } from 'react-native';
import { expect, it, vi } from 'vitest';

import { type Stale } from '../offline.ts';
import { SearchRow } from './EventsSearch.tsx';
import { useOfflineBand } from './OfflineBand.tsx';
import {
  OfflineBandMeasure,
  useOfflineRowsAnchor,
  useOfflineScrollInset,
} from './OfflineScrollHold.tsx';

const SEARCH_OFF = 'Search needs a connection.';
const search = { field: null, filter: null, offline: true };

const layout = vi.hoisted(() => ({
  band: undefined as ((event: { nativeEvent: { layout: { width: number } } }) => void) | undefined,
  words: new Map<string, () => void>(),
  inset: undefined as ((height: number) => void) | undefined,
}));

vi.mock('react-native', () => ({
  PixelRatio: { get: () => 3 },
  Platform: { OS: 'ios' },
  Pressable: ({ children }: { children: ReactNode }) => createElement('button', null, children),
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({
    children,
    onLayout,
    testID,
  }: {
    children: ReactNode;
    onLayout?: typeof layout.band;
    testID?: string;
  }) => {
    if (onLayout != null) layout.band = onLayout;
    return createElement('div', { 'data-testid': testID }, children);
  },
  useWindowDimensions: () => ({ fontScale: 1 }),
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => (key === 'eventsSearch.searchOff' ? SEARCH_OFF : 'Try again'),
  }),
}));
vi.mock('react-native-svg', () => ({ default: () => null, Path: () => null }));
vi.mock('../layout/useLayout.ts', () => ({ useLayout: () => ({ kind: 'phone' }) }));
vi.mock('./Field.tsx', () => ({}));
vi.mock('./MomentPick.tsx', () => ({}));
vi.mock('./Summary.tsx', () => ({}));
vi.mock('./screenReaderFocus.ts', () => ({}));
vi.mock('./ReadOut.tsx', () => ({ readOut: () => undefined }));
vi.mock('./Text.tsx', () => ({ Text: ({ children }: { children: ReactNode }) => children }));
vi.mock('./Title.tsx', () => ({
  MeasuredWords: ({
    words,
    onWidth,
  }: {
    words: string[];
    onWidth: (word: string, width: number) => void;
  }) => {
    for (const word of words) layout.words.set(word, () => onWidth(word, 50));
    return null;
  },
}));
vi.mock('./useOfflineAsOf.ts', () => ({
  useOfflineAsOf: (at: Date | null) => (at == null ? null : 'Offline · as of 09:32'),
}));

function Frame({ stale }: { stale: Stale | null }) {
  const { band, drawn } = useOfflineBand(stale, true);
  const { inset, onLayout } = useOfflineScrollInset(drawn);
  useEffect(() => {
    layout.inset = (height) =>
      onLayout({ nativeEvent: { layout: { width: 402, height, x: 0, y: 0 } } });
  }, [onLayout]);
  return createElement(
    OfflineBandMeasure.Provider,
    { value: { expected: stale != null, drawn: inset > 0, inset } },
    createElement('div', { hidden: inset === 0, 'data-testid': 'offline.frame' }, band),
    createElement(SearchRow, { ...search, withBand: true }),
  );
}

it('commits the Events Search message with the band inset and clears both together', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  const root = createRoot(host);
  const stale = { at: new Date(), retry: vi.fn(), unanswered: 0 };
  const band = () => host.querySelector('[data-testid="offline.band"]');
  const frame = () => host.querySelector<HTMLElement>('[data-testid="offline.frame"]');

  try {
    await act(() => root.render(createElement(Frame, { stale })));
    expect(band()).toBeNull();
    expect(host.textContent).not.toContain(SEARCH_OFF);

    await act(() => layout.band?.({ nativeEvent: { layout: { width: 402 } } }));
    expect(band()).toBeNull();
    expect(host.textContent).not.toContain(SEARCH_OFF);

    await act(() => layout.words.forEach((measure) => measure()));
    expect(frame()?.hidden).toBe(true);
    expect(host.textContent).not.toContain(SEARCH_OFF);

    await act(() => layout.inset?.(83));
    expect(frame()?.hidden).toBe(false);
    expect(host.textContent).toContain(SEARCH_OFF);

    await act(() => root.render(createElement(Frame, { stale: null })));
    expect(band()).toBeNull();
    expect(host.textContent).not.toContain(SEARCH_OFF);
  } finally {
    await act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});

it('shows the Enquiries Search message without a band', () => {
  expect(renderToStaticMarkup(createElement(SearchRow, search))).toContain(SEARCH_OFF);
});

it.each(['ios', 'android'] as const)('holds Events rows on %s through recovery', async (os) => {
  const previousOS = Platform.OS;
  Platform.OS = os;
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const frames = new Map<number, FrameRequestCallback>();
  let nextFrame = 0;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frames.set(++nextFrame, callback);
    return nextFrame;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
  const root = createRoot(document.createElement('div'));
  const capture = vi.fn<(anchor: ReturnType<typeof useOfflineRowsAnchor>) => void>();

  function Rows({ inset }: { inset: number }) {
    const anchor = useOfflineRowsAnchor(inset);
    useEffect(() => {
      capture(anchor);
    }, [anchor]);
    return null;
  }

  const anchor = () => capture.mock.lastCall![0];
  const render = (inset: number) => act(() => root.render(createElement(Rows, { inset })));
  const scroll = (y: number) =>
    act(() => {
      const event = { nativeEvent: { contentOffset: { x: 0, y } } };
      anchor().onScroll(event as Parameters<ReturnType<typeof anchor>['onScroll']>[0]);
    });
  const messageHeight = (height: number) =>
    act(() => {
      const event = { nativeEvent: { layout: { x: 0, y: 0, width: 402, height } } };
      anchor().onMessageLayout(event);
    });
  const rowsLaidOut = () => act(() => anchor().onRowsLayout?.());
  const runFrame = () =>
    act(() => {
      const callbacks = [...frames.values()];
      frames.clear();
      callbacks.forEach((callback) => callback(0));
    });

  try {
    await render(0);
    expect(anchor().maintainVisibleContentPosition).toBeUndefined();

    await scroll(150);
    expect(anchor().maintainVisibleContentPosition).toEqual({ minIndexForVisible: 1 });

    await render(57);
    await scroll(150);
    await messageHeight(26);
    expect(anchor().minHeight).toBeUndefined();
    await act(() => anchor().onContentSizeChange(402, 1200));

    await render(0);
    expect(anchor().minHeight).toBe(1200);
    expect(anchor().contentOffset).toEqual(os === 'android' ? { x: 0, y: 150 } : undefined);
    expect(anchor().maintainVisibleContentPosition).toEqual(
      os === 'android' ? undefined : { minIndexForVisible: 1 },
    );
    await rowsLaidOut();
    expect(anchor().minHeight).toBeUndefined();
    expect(anchor().maintainVisibleContentPosition).toEqual({ minIndexForVisible: 1 });

    if (os === 'ios') await scroll(150);
    await render(57);
    await messageHeight(26);
    expect(anchor().contentOffset).toEqual(os === 'android' ? { x: 0, y: 233 } : undefined);
    await render(0);
    expect(anchor().contentOffset).toEqual(os === 'android' ? { x: 0, y: 150 } : undefined);
    expect(anchor().maintainVisibleContentPosition).toEqual(
      os === 'android' ? undefined : { minIndexForVisible: 1 },
    );
    if (os === 'android') {
      await runFrame();
      await runFrame();
    } else await rowsLaidOut();

    await render(191);
    expect(anchor().maintainVisibleContentPosition).toEqual({ minIndexForVisible: 1 });
    await messageHeight(40);
    expect(anchor().contentOffset).toEqual(os === 'android' ? { x: 0, y: 381 } : undefined);
    await scroll(430);
    expect(anchor().contentOffset).toEqual(os === 'android' ? { x: 0, y: 381 } : undefined);
    await render(0);
    expect(anchor().contentOffset).toEqual(os === 'android' ? { x: 0, y: 199 } : undefined);
    await rowsLaidOut();

    await scroll(0);
    expect(anchor().maintainVisibleContentPosition).toBeUndefined();
    await render(83);
    await render(0);
    expect(anchor().minHeight).toBeUndefined();
  } finally {
    await act(() => root.unmount());
    Platform.OS = previousOS;
    vi.unstubAllGlobals();
  }
});
