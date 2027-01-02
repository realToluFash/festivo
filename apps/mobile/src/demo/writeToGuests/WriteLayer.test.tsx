// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { LayerBody } from './WriteLayer.tsx';
import type { Rests } from './useRest.ts';

const page = vi.hoisted(() => ({
  offset: { current: 0 },
  told: [] as string[],
  lands: (y: number) => y,
  laid: (_event: unknown) => undefined as void,
}));

vi.mock('react-native', () => ({
  Animated: { Value: class {} },
  Dimensions: { get: () => ({ width: 1194, height: 834 }) },
  Platform: { OS: 'ios' },
  Pressable: () => null,
  ScrollView: ({ onLayout, children }: { onLayout: typeof page.laid; children: ReactNode }) => {
    page.laid = onLayout;

    return <div>{children}</div>;
  },
  StyleSheet: { create: (styles: unknown) => styles },
}));
vi.mock('react-native-safe-area-context', () => ({}));
vi.mock('../../components/Screen.tsx', async () => {
  const { createContext } = await import('react');

  return { ScreenScroll: createContext(null), useWindowOrigin: () => ({ x: 0, y: 0 }) };
});
vi.mock('../../components/screenReaderFocus.ts', () => ({ useScreenReaderOn: () => false }));
vi.mock('../../components/Text.tsx', () => ({}));
vi.mock('../../components/keyboardWatch.ts', () => ({}));
vi.mock('../../components/settingsShell.ts', () => ({ useShellLayout: () => 'landscape' }));
vi.mock('../../layout/useLayout.ts', () => ({}));
vi.mock('../Behind.tsx', () => ({}));
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({ LOOK: {} }));
vi.mock('../overviewStages/StageMarks.tsx', () => ({}));
vi.mock('../layerHooks.ts', () => ({
  useLayerScroll: (_scroll: unknown, { lands }: { lands: typeof page.lands }) => {
    page.lands = lands;

    return {
      offset: page.offset,
      screenScroll: null,
      laidOut: () => undefined,
      resized: () => page.told.push('resized'),
      handlers: {},
    };
  },
}));

const at = vi.fn<Rests['at']>(() => 150);
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  page.told = [];
  root = createRoot(document.createElement('div'));
  act(() =>
    root.render(
      <LayerBody
        foot={12}
        rests={{ stops: [], at }}
        onSized={(room) => page.told.push(`${room} high`)}
      >
        {null}
      </LayerBody>,
    ),
  );
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

it('has told how high it is before it brings the field over the keys', () => {
  page.laid({ nativeEvent: { layout: { y: 0, height: 167 } } });

  expect(page.told).toEqual(['167 high', 'resized']);
});

it('brings the field to a place to rest, and leaves the few points iOS moves for a caret', () => {
  const from = (y: number) => {
    page.offset.current = y;

    return page.lands(170);
  };

  expect([0, 145, 146, 153, 155].map(from)).toEqual([150, 150, 146, 153, 150]);
  expect(at).toHaveBeenLastCalledWith(170, 'typing');
});
