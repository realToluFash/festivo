// @vitest-environment jsdom
import { __freshConnection, connection } from '@soirely/domain';
import { act, createElement, type ReactNode, useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { jsx } from 'react/jsx-runtime';
import {
  Platform,
  type ScrollViewInstance,
  type ScrollViewProps,
  type ViewStyle,
} from 'react-native';
import { expect, it, vi } from 'vitest';

import { type LayoutKind } from '../layout/useLayout.ts';
import { type Stale, useOffline } from '../offline.ts';
import { tokens } from '../theme/tokens.ts';
import { SearchRow } from './EventsSearch.tsx';
import { measureOfflineBand } from './measureOfflineBand.ts';
import { useOfflineBand } from './OfflineBand.tsx';
import {
  OfflineBandMeasure,
  useBandHold,
  useOfflineBandMeasure,
  useOfflinePageAnchor,
  useOfflineRowsAnchor,
  useOfflineScrollInset,
} from './OfflineScrollHold.tsx';
import { Screen, ScrollColumn } from './Screen.tsx';

const nativeRecovery = vi.hoisted(() => ({ available: false }));
const safeArea = vi.hoisted(() => ({ top: 0, right: 0, bottom: 0, left: 0 }));
const screenLayout = vi.hoisted(() => ({ kind: 'phone' as LayoutKind }));

vi.mock('../../modules/offline-band-guard/index.ts', () => {
  const MockOfflineRowsRecoveryView = () => null;
  return {
    get OfflineRowsRecoveryView() {
      return nativeRecovery.available ? MockOfflineRowsRecoveryView : null;
    },
  };
});

const SEARCH_OFF = 'Search needs a connection.';
const search = { field: null, filter: null, offline: true };

const layout = vi.hoisted(() => ({
  band: undefined as ((event: { nativeEvent: { layout: { width: number } } }) => void) | undefined,
  words: new Map<string, () => void>(),
  inset: undefined as ((height: number) => void) | undefined,
}));

const renderScrollView = vi.hoisted(() =>
  vi.fn(({ children }: ScrollViewProps) =>
    createElement('div', { 'data-testid': 'screen-scroll' }, children),
  ),
);

vi.mock('react-native', () => ({
  AccessibilityInfo: {
    addEventListener: () => ({ remove: () => undefined }),
    isReduceMotionEnabled: async () => false,
  },
  AppState: { addEventListener: () => ({ remove: () => undefined }) },
  codegenNativeCommands: () => ({}),
  Dimensions: { get: () => ({ height: 600 }) },
  Keyboard: {
    addListener: () => ({ remove: () => undefined }),
    isVisible: () => false,
  },
  PixelRatio: { get: () => 3 },
  Platform: { OS: 'ios' },
  Pressable: ({ children }: { children: ReactNode }) => createElement('button', null, children),
  ScrollView: renderScrollView,
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({
    children,
    onLayout,
    style,
    testID,
  }: {
    children: ReactNode;
    onLayout?: typeof layout.band;
    style?: ViewStyle | ViewStyle[];
    testID?: string;
  }) => {
    if (onLayout != null) layout.band = onLayout;
    const { height, paddingTop, paddingLeft, paddingRight, flexDirection } = Array.isArray(style)
      ? Object.assign({}, ...style)
      : (style ?? {});
    return createElement(
      'div',
      {
        'data-testid': testID,
        style: { height, paddingTop, paddingLeft, paddingRight, flexDirection },
      },
      children,
    );
  },
  useWindowDimensions: () => ({ fontScale: 1 }),
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => safeArea,
}));
vi.mock('../signedIn.ts', () => ({ rereadOrganisations: vi.fn() }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => (key === 'eventsSearch.searchOff' ? SEARCH_OFF : 'Try again'),
  }),
}));
vi.mock('react-native-svg', () => ({ default: () => null, Path: () => null }));
vi.mock('../layout/useLayout.ts', () => ({ useLayout: () => screenLayout }));
vi.mock('./Field.tsx', () => ({}));
vi.mock('./MomentPick.tsx', () => ({}));
vi.mock('./Summary.tsx', () => ({}));
vi.mock('./screenReaderFocus.ts', () => ({ useScreenReader: () => false }));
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

it.each([
  { kind: 'phone', sidePadding: tokens.spaceXl, leftInset: 48 },
  { kind: 'tabletPortrait', sidePadding: tokens.space3xl, leftInset: 48 },
  { kind: 'tabletLandscape', sidePadding: tokens.space3xl, leftInset: 0 },
] as const)(
  'places the Offline copy and retry within the $kind body edges',
  async ({ kind, sidePadding, leftInset }) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const host = document.createElement('div');
    const root = createRoot(host);
    const stale = { at: new Date(), retry: vi.fn(), unanswered: 0 };
    const render = () => act(() => root.render(createElement(Frame, { stale })));
    const band = () => host.querySelector<HTMLElement>('[data-testid="offline.band"]')?.style;
    const width = 220 + 2 * (sidePadding - tokens.spaceXl);

    try {
      screenLayout.kind = kind;
      await render();
      await act(() => layout.band?.({ nativeEvent: { layout: { width } } }));
      await act(() => layout.words.forEach((measure) => measure()));
      expect(band()?.flexDirection).toBe('row');

      safeArea.right = 48;
      await render();
      expect(band()?.flexDirection).toBe('column');
      expect(band()?.paddingLeft).toBe(`${sidePadding}px`);
      expect(band()?.paddingRight).toBe(`${sidePadding + 48}px`);

      safeArea.right = 0;
      safeArea.left = 48;
      await render();
      expect(band()?.flexDirection).toBe(leftInset > 0 ? 'column' : 'row');
      expect(band()?.paddingLeft).toBe(`${sidePadding + leftInset}px`);
      expect(band()?.paddingRight).toBe(`${sidePadding}px`);
    } finally {
      screenLayout.kind = 'phone';
      safeArea.left = 0;
      safeArea.right = 0;
      await act(() => root.unmount());
      vi.unstubAllGlobals();
    }
  },
);

it('dates reopened Events from its retained list and clears the band on automatic reload', async () => {
  __freshConnection();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const at = new Date('2026-12-20T09:32:00Z');
  const root = createRoot(document.createElement('div'));
  const capture = vi.fn<(offline: ReturnType<typeof useOffline>) => void>();
  let finishReload: (() => void) | undefined;
  const reload = vi.fn(() => {
    void capture.mock.lastCall![0].watch(new Promise<void>((resolve) => (finishReload = resolve)));
  });

  function ReopenedEvents({ since }: { since: Date | null }) {
    const offline = useOffline({ loaded: since != null, since, reload, focusTitle: vi.fn() });
    useEffect(() => capture(offline), [offline]);
    return null;
  }

  try {
    await act(() => root.render(createElement(ReopenedEvents, { since: at })));
    expect(capture.mock.lastCall![0].stale).toBeNull();

    await act(() => connection.deviceOffline());
    expect(capture.mock.lastCall![0].stale?.at).toBe(at);

    await act(() => connection.deviceOnline());
    expect(reload).toHaveBeenCalledOnce();
    expect(capture.mock.lastCall![0].stale?.at).toBe(at);

    await act(() => finishReload?.());
    expect(capture.mock.lastCall![0].stale).toBeNull();

    await act(() => root.render(createElement(ReopenedEvents, { since: null })));
    await act(() => connection.deviceOffline());
    await act(() => connection.deviceOnline());
    expect(capture.mock.lastCall![0].stale).toBeNull();
    expect(reload).toHaveBeenCalledOnce();
  } finally {
    await act(() => root.unmount());
    __freshConnection();
    vi.unstubAllGlobals();
  }
});

it.each([
  [0, 57],
  [60, 0],
])('restores the iOS Settings offset at clear with controls ending at %i', async (end, offset) => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const root = createRoot(document.createElement('div'));
  const measure = measureOfflineBand();
  const scrollTo = vi.fn();

  function Settings() {
    const scroll = useRef({ scrollTo } as unknown as ScrollViewInstance);
    const { topControls } = useBandHold(scroll, true);
    useEffect(() => topControls.setControlsEnd(end), [topControls]);
    return null;
  }

  const render = (expected: boolean) =>
    act(() =>
      root.render(
        createElement(
          OfflineBandMeasure.Provider,
          { value: { measure, expected, drawn: expected } },
          createElement(Settings),
        ),
      ),
    );

  try {
    await render(false);
    await render(true);
    await act(() => measure.resize(57));
    if (offset > 0) expect(scrollTo).toHaveBeenLastCalledWith({ y: offset, animated: false });
    else expect(scrollTo).not.toHaveBeenCalled();
    scrollTo.mockClear();

    await render(false);
    if (offset > 0) expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ y: 0, animated: false });
    else expect(scrollTo).not.toHaveBeenCalled();

    await act(() => measure.resize(0));
    expect(scrollTo).toHaveBeenCalledTimes(offset > 0 ? 1 : 0);
  } finally {
    await act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});

it.each([
  ['android', 'Organisation', Screen, 'Leave', 230],
  ['android', 'scrolled member page', ScrollColumn, 'Remove', 230],
  ['android', 'short member page', ScrollColumn, 'Remove', 0],
  ['ios', 'Organisation', Screen, 'Leave', 230],
  ['ios', 'scrolled member page', ScrollColumn, 'Remove', 230],
  ['ios', 'short member page', ScrollColumn, 'Remove', 0],
] as const)(
  'on %s puts the measured band spacer before the %s content',
  async (os, _, Page, label, offset) => {
    const previousOS = Platform.OS;
    Platform.OS = os;
    nativeRecovery.available = os === 'android';
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const host = document.createElement('div');
    const root = createRoot(host);
    const render = (inset: number) =>
      act(() =>
        root.render(
          createElement(
            OfflineBandMeasure.Provider,
            { value: { expected: inset > 0, drawn: inset > 0, inset } },
            jsx(Page, { holdOfflineScroll: true, children: label }),
          ),
        ),
      );
    const scrollProps = () => renderScrollView.mock.lastCall![0];
    const nativeAnchor = offset > 0 ? { minIndexForVisible: 1 } : undefined;

    try {
      await render(0);
      const content = host.querySelector('[data-testid="screen-scroll"]')?.children[1];
      await act(() => {
        scrollProps().onScroll?.({
          nativeEvent: {
            contentOffset: { x: 0, y: offset },
            contentSize: { width: 402, height: 1337 },
            layoutMeasurement: { width: 402, height: 600 },
          },
        } as Parameters<NonNullable<ScrollViewProps['onScroll']>>[0]);
      });
      expect(scrollProps().maintainVisibleContentPosition).toEqual(nativeAnchor);

      await render(83);
      expect(scrollProps().maintainVisibleContentPosition).toEqual(nativeAnchor);
      const children = host.querySelector('[data-testid="screen-scroll"]')?.children;
      expect(children).toHaveLength(2);
      expect(children?.[0]).toHaveProperty('style.height', '83px');
      expect(children?.[1]).toBe(content);
      expect(children?.[1]?.textContent).toBe(label);

      await render(0);
      const recovered = host.querySelector('[data-testid="screen-scroll"]')?.children;
      expect(recovered?.[0]).toHaveProperty('style.height', '0px');
      expect(recovered?.[1]).toBe(content);
    } finally {
      await act(() => root.unmount());
      renderScrollView.mockClear();
      nativeRecovery.available = false;
      Platform.OS = previousOS;
      vi.unstubAllGlobals();
    }
  },
);

it('leaves its own room under the band only while the band is drawn (sc-223427)', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  const root = createRoot(host);
  const top = async (drawn: boolean, topUnderBand?: number) => {
    await act(() =>
      root.render(
        createElement(
          OfflineBandMeasure.Provider,
          { value: { expected: true, drawn } },
          jsx(Screen, {
            contentStyle: { paddingTop: 5 },
            topUnderBand,
            children: createElement('input'),
          }),
        ),
      ),
    );
    return host.querySelector('input')?.parentElement?.style.paddingTop;
  };

  try {
    expect(await top(false, 18)).toBe('5px');
    expect(await top(true, 18)).toBe('18px');
    expect(await top(false, 18)).toBe('5px');
    expect(await top(true)).toBe('5px');
  } finally {
    await act(() => root.unmount());
    renderScrollView.mockClear();
    vi.unstubAllGlobals();
  }
});

it.each([
  ['android', 'Screen', Screen],
  ['android', 'ScrollColumn', ScrollColumn],
  ['ios', 'Screen', Screen],
  ['ios', 'ScrollColumn', ScrollColumn],
] as const)('keeps what a held %s %s holds as a tablet turns (sc-201723)', async (os, _, Page) => {
  const previousOS = Platform.OS;
  Platform.OS = os;
  nativeRecovery.available = os === 'android';
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  const root = createRoot(host);
  const turn = (inset: { inset?: number }) =>
    act(() =>
      root.render(
        createElement(
          OfflineBandMeasure.Provider,
          { value: { expected: false, drawn: false, ...inset } },
          jsx(Page, { holdOfflineScroll: true, children: createElement('input') }),
        ),
      ),
    );

  try {
    await turn({});
    const input = host.querySelector('input');
    expect(input).not.toBeNull();

    await turn({ inset: 0 });
    expect(host.querySelector('input')).toBe(input);

    await turn({});
    expect(host.querySelector('input')).toBe(input);
  } finally {
    await act(() => root.unmount());
    renderScrollView.mockClear();
    nativeRecovery.available = false;
    Platform.OS = previousOS;
    vi.unstubAllGlobals();
  }
});

interface HeldPage {
  resize: (height: number) => Promise<void>;
  turn: (expected: boolean, inset?: number) => Promise<void>;
  scroll: (y: number) => Promise<void>;
}

it.each([
  ['android', 'Screen', Screen],
  ['android', 'ScrollColumn', ScrollColumn],
  ['ios', 'Screen', Screen],
  ['ios', 'ScrollColumn', ScrollColumn],
] as const)(
  'holds an upright %s %s from where it was scrolled on its side (sc-188919)',
  async (os, _, Page) => {
    const previousOS = Platform.OS;
    Platform.OS = os;
    nativeRecovery.available = os === 'android';
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const scrollTo = vi.fn();
    const scrollProps = () => renderScrollView.mock.lastCall![0];
    const onPage = async (steps: (page: HeldPage) => Promise<void>) => {
      const root = createRoot(document.createElement('div'));
      let measure!: ReturnType<typeof measureOfflineBand>;
      function Frame({ expected, inset }: { expected: boolean; inset?: number }) {
        const band = useOfflineBandMeasure(inset != null);
        useEffect(() => {
          measure = band;
        }, [band]);
        return createElement(
          OfflineBandMeasure.Provider,
          {
            value: {
              measure: band,
              expected,
              drawn: expected,
              ...(inset != null && { inset }),
            },
          },
          jsx(Page, { holdOfflineScroll: true, children: 'Leave' }),
        );
      }
      const turn = async (expected: boolean, inset?: number) => {
        await act(() =>
          root.render(createElement(Frame, { expected, ...(inset != null && { inset }) })),
        );
        const { ref } = scrollProps() as { ref?: { current: unknown } };
        ref!.current = { scrollTo };
      };
      const scroll = (y: number) =>
        act(() => {
          scrollProps().onScroll?.({
            nativeEvent: {
              contentOffset: { x: 0, y },
              contentSize: { width: 402, height: 2400 },
              layoutMeasurement: { width: 402, height: 600 },
            },
          } as Parameters<NonNullable<ScrollViewProps['onScroll']>>[0]);
        });
      const resize = (height: number) => act(() => measure.resize(height));
      try {
        await steps({ resize, turn, scroll });
      } finally {
        await act(() => root.unmount());
      }
    };
    const turnToSideHeld = async ({ resize, turn, scroll }: HeldPage) => {
      await turn(false);
      await scroll(900);
      await turn(true);
      await resize(57);
      expect(scrollTo).toHaveBeenLastCalledWith({ y: 957, animated: false });
      await scroll(957);
      await turn(true, 0);
      expect(scrollTo).toHaveBeenLastCalledWith({ y: 900, animated: false });
      await turn(true, 57);
      await scroll(957);
    };

    try {
      await onPage(async ({ resize, turn, scroll }) => {
        await turn(false);
        await scroll(300);
        await turn(false, 0);
        await scroll(900);
        await turn(false);
        await turn(true);
        await resize(57);
        expect(scrollTo).toHaveBeenLastCalledWith({ y: 957, animated: false });
      });

      scrollTo.mockClear();
      await onPage(async ({ resize, turn, scroll }) => {
        await turn(false);
        await scroll(300);
        await turn(true, 57);
        await scroll(957);
        await turn(true);
        await resize(57);
        expect(scrollTo).toHaveBeenLastCalledWith({ y: 957, animated: false });
      });

      scrollTo.mockClear();
      await onPage(async (page) => {
        await turnToSideHeld(page);
        await page.turn(true);
        await page.resize(57);
        expect(scrollTo).toHaveBeenLastCalledWith({ y: 957, animated: false });
        await page.turn(false);
        await page.resize(0);
        expect(scrollTo).toHaveBeenLastCalledWith({ y: 900, animated: false });
      });

      scrollTo.mockClear();
      await onPage(async (page) => {
        await turnToSideHeld(page);
        await page.turn(false, 0);
        await page.scroll(900);
        scrollTo.mockClear();
        await page.turn(false);
        await page.resize(0);
        expect(scrollTo).not.toHaveBeenCalled();
      });
    } finally {
      renderScrollView.mockClear();
      nativeRecovery.available = false;
      Platform.OS = previousOS;
      vi.unstubAllGlobals();
    }
  },
);

it.each(['ios', 'android'] as const)(
  'holds a Settings pane at the top on %s and leaves room to scroll by the band',
  async (os) => {
    const previousOS = Platform.OS;
    Platform.OS = os;
    nativeRecovery.available = os === 'android';
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const root = createRoot(document.createElement('div'));
    const capture = vi.fn<(anchor: ReturnType<typeof useOfflinePageAnchor>) => void>();

    function Pane({ inset }: { inset: number }) {
      const scroll = useRef<ScrollViewInstance>(null);
      const anchor = useOfflinePageAnchor(inset, scroll, true);
      useEffect(() => capture(anchor), [anchor]);
      return null;
    }

    const anchor = () => capture.mock.lastCall![0];
    const render = (inset: number) => act(() => root.render(createElement(Pane, { inset })));

    try {
      await render(0);
      await act(() =>
        anchor().onViewport({
          nativeEvent: { layout: { x: 0, y: 0, width: 402, height: 600 } },
        } as Parameters<ReturnType<typeof anchor>['onViewport']>[0]),
      );
      expect(anchor().maintainVisibleContentPosition).toEqual({ minIndexForVisible: 1 });
      expect(anchor().minHeight).toBe(600);

      await render(83);
      expect(anchor().maintainVisibleContentPosition).toEqual({ minIndexForVisible: 1 });
      expect(anchor().minHeight).toBe(683);

      await act(() => anchor().topControls.setControlsEnd(80));
      expect(anchor().maintainVisibleContentPosition).toBeUndefined();

      await render(0);
      expect(anchor().minHeight).toBe(600);
    } finally {
      await act(() => root.unmount());
      nativeRecovery.available = false;
      Platform.OS = previousOS;
      vi.unstubAllGlobals();
    }
  },
);

it.each([
  ['android', undefined],
  ['android', 80],
  ['ios', undefined],
  ['ios', 80],
] as const)('uses native scroll anchoring on %s (controls end: %s)', async (os, controlsEnd) => {
  const previousOS = Platform.OS;
  Platform.OS = os;
  nativeRecovery.available = os === 'android';
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const root = createRoot(document.createElement('div'));
  const capture = vi.fn<(anchor: ReturnType<typeof useOfflineRowsAnchor>) => void>();

  function Rows({ inset }: { inset: number }) {
    const anchor = useOfflineRowsAnchor(inset, controlsEnd);
    useEffect(() => capture(anchor), [anchor]);
    return null;
  }

  const anchor = () => capture.mock.lastCall![0];
  const render = (inset: number) => act(() => root.render(createElement(Rows, { inset })));

  const scroll = (y: number) =>
    act(() => {
      const event = {
        nativeEvent: {
          contentOffset: { x: 0, y },
          contentSize: { width: 402, height: 1337 },
          layoutMeasurement: { width: 402, height: 600 },
        },
      };
      anchor().onContentSizeChange(402, 1337);
      anchor().onScroll(event as Parameters<ReturnType<typeof anchor>['onScroll']>[0]);
    });

  try {
    await render(0);
    await scroll(40);
    expect(anchor().maintainVisibleContentPosition).toEqual(
      controlsEnd == null ? { minIndexForVisible: 1 } : undefined,
    );
    await render(220);
    expect(anchor().maintainVisibleContentPosition).toEqual(
      controlsEnd == null ? { minIndexForVisible: 1 } : undefined,
    );
    if (controlsEnd != null) {
      await scroll(controlsEnd + 220 - 1);
      expect(anchor().maintainVisibleContentPosition).toBeUndefined();
      await scroll(controlsEnd + 220);
      expect(anchor().maintainVisibleContentPosition).toEqual({ minIndexForVisible: 1 });
    }
    await render(0);
    await scroll(230);
    expect(anchor().maintainVisibleContentPosition).toEqual({ minIndexForVisible: 1 });
    await render(220);
    expect(anchor().maintainVisibleContentPosition).toEqual({ minIndexForVisible: 1 });
    await scroll(450);
    expect(anchor().maintainVisibleContentPosition).toEqual({ minIndexForVisible: 1 });
    expect(anchor().minHeight).toBeUndefined();
    expect(anchor().onRowsLayout).toBeUndefined();

    await render(0);
    expect(anchor().minHeight).toBe(os === 'ios' ? 1337 : undefined);
    await act(() => {
      vi.advanceTimersToNextFrame();
    });
    expect(anchor().minHeight).toBeUndefined();
    expect(anchor().onRowsLayout).toBeUndefined();
  } finally {
    await act(() => root.unmount());
    vi.useRealTimers();
    nativeRecovery.available = false;
    Platform.OS = previousOS;
    vi.unstubAllGlobals();
  }
});

it.each(['ios', 'android'] as const)('keeps the Events anchor active on %s', async (os) => {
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
  const scroll = (y: number, height: number) =>
    act(() => {
      const event = {
        nativeEvent: {
          contentOffset: { x: 0, y },
          contentSize: { width: 402, height },
          layoutMeasurement: { width: 402, height: 600 },
        },
      };
      anchor().onScroll(event as Parameters<ReturnType<typeof anchor>['onScroll']>[0]);
    });
  const rowsAt = (y: number, height = 700) =>
    act(() =>
      anchor().onRowsLayout?.({ nativeEvent: { layout: { x: 0, y, width: 402, height } } }),
    );
  const runFrame = () =>
    act(() => {
      const callbacks = [...frames.values()];
      frames.clear();
      callbacks.forEach((callback) => callback(0));
    });

  try {
    await render(0);
    expect(anchor().maintainVisibleContentPosition).toBeUndefined();
    await rowsAt(200);
    await scroll(150, 1117);

    for (const [inset, search, remaining] of [
      [57, 26, 150],
      [57, 26, 0],
      [57, 26, 70],
      [191, 52, 220],
      [191, 52, 0],
      [57, 26, 150],
    ] as const) {
      const added = inset + search;
      const height = 1117 + added;
      await render(inset);
      await rowsAt(200 + added);
      await scroll(height - 600 - remaining, height);
      expect(anchor().maintainVisibleContentPosition).toEqual({ minIndexForVisible: 1 });
      expect(anchor().minHeight).toBeUndefined();
      expect(anchor()).not.toHaveProperty('contentOffset');
      await act(() => anchor().onContentSizeChange(402, height));

      await render(0);
      const clampsAtEnd = os === 'android' && remaining === 0;
      expect(anchor().minHeight).toBe(clampsAtEnd ? undefined : height);
      expect(anchor().maintainVisibleContentPosition).toEqual(
        clampsAtEnd ? undefined : { minIndexForVisible: 1 },
      );
      expect(anchor()).not.toHaveProperty('contentOffset');
      const offlineOffset = height - 600 - remaining;
      if (clampsAtEnd) {
        await rowsAt(200);
        expect(anchor().maintainVisibleContentPosition).toBeUndefined();
        await scroll(offlineOffset - added, height - added);
        expect(anchor().maintainVisibleContentPosition).toEqual({ minIndexForVisible: 1 });
        expect(anchor().minHeight).toBeUndefined();
        continue;
      }
      const anchorScrollsFirst = os === 'android' && remaining === 70;
      if (anchorScrollsFirst) {
        await scroll(offlineOffset - added, height);
        expect(anchor().minHeight).toBe(height);
      }
      if (!anchorScrollsFirst) await rowsAt(200);
      await runFrame();
      if (os === 'android') {
        expect(anchor().minHeight).toBe(height);
        if (anchorScrollsFirst) await rowsAt(200);
        else {
          if (remaining < added) {
            await scroll(offlineOffset, height);
            expect(anchor().minHeight).toBe(height);
          }
          await scroll(offlineOffset - added, height);
        }
      }
      expect(anchor().minHeight).toBeUndefined();
    }

    if (os === 'android') {
      await render(57);
      await scroll(600, 1200);
      await act(() => anchor().onContentSizeChange(402, 1226));
      await render(0);
      expect(anchor().maintainVisibleContentPosition).toEqual({ minIndexForVisible: 1 });
      expect(anchor().minHeight).toBe(1226);
      await act(() => anchor().onScrollBeginDrag());

      await act(() => anchor().onContentSizeChange(402, 1117));
      await render(57);
      await rowsAt(283);
      // The scroll event can carry the grown content with the offset from before native anchoring.
      await scroll(517, 1200);
      await render(0);
      expect(anchor().minHeight).toBe(1200);
      await rowsAt(200);
      expect(anchor().minHeight).toBe(1200);
      await scroll(517, 1200);
      expect(anchor().minHeight).toBeUndefined();

      await render(57);
      await rowsAt(283);
      await scroll(120, 730);
      await act(() => anchor().onContentSizeChange(402, 730));
      await render(0);
      await rowsAt(200);
      await runFrame();
      await runFrame();
      await runFrame();
      expect(anchor().minHeight).toBe(730);
      await rowsAt(200, 400);
      expect(anchor().minHeight).toBeUndefined();

      await render(57);
      await rowsAt(283, 400);
      await scroll(120, 730);
      await render(0);
      expect(anchor().minHeight).toBe(730);
      await act(() => anchor().onScrollBeginDrag());
      expect(anchor().minHeight).toBeUndefined();
    }

    await scroll(0, 1117);
    await render(57);
    await render(0);
    expect(anchor().maintainVisibleContentPosition).toBeUndefined();
    expect(anchor().minHeight).toBeUndefined();
  } finally {
    await act(() => root.unmount());
    Platform.OS = previousOS;
    vi.unstubAllGlobals();
  }
});
