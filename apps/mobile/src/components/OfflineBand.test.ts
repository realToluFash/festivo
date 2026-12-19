// @vitest-environment jsdom
import { act, createElement, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';

import { type Stale } from '../offline.ts';
import { SearchRow } from './EventsSearch.tsx';
import { useOfflineBand } from './OfflineBand.tsx';
import { OfflineBandMeasure } from './OfflineScrollHold.tsx';

const SEARCH_OFF = 'Search needs a connection.';
const search = { field: null, filter: null, offline: true };

const layout = vi.hoisted(() => ({
  band: undefined as ((event: { nativeEvent: { layout: { width: number } } }) => void) | undefined,
  words: new Map<string, () => void>(),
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
  return createElement(
    OfflineBandMeasure.Provider,
    { value: { expected: stale != null, drawn } },
    band,
    createElement(SearchRow, { ...search, withBand: true }),
  );
}

it('shows the Events Search message only while the measured band is drawn', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  const root = createRoot(host);
  const stale = { at: new Date(), retry: vi.fn(), unanswered: 0 };
  const band = () => host.querySelector('[data-testid="offline.band"]');

  try {
    await act(() => root.render(createElement(Frame, { stale })));
    expect(band()).toBeNull();
    expect(host.textContent).not.toContain(SEARCH_OFF);

    await act(() => layout.band?.({ nativeEvent: { layout: { width: 402 } } }));
    expect(band()).toBeNull();
    expect(host.textContent).not.toContain(SEARCH_OFF);

    await act(() => layout.words.forEach((measure) => measure()));
    expect(band()).not.toBeNull();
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
