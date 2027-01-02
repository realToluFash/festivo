// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { LayoutKind } from '../layout/classify.ts';
import { ListAndPage } from './ListAndPage.tsx';
import { LIST_EDGES } from './listFrame.ts';

interface Drawn {
  contentStyle?: unknown;
  contentContainerStyle?: unknown;
  children?: ReactNode;
}

const drawn = vi.hoisted(() => ({ screen: {} as object, columns: [] as object[] }));

const flatten = vi.hoisted(
  () =>
    function flat(style: unknown): object {
      return Array.isArray(style)
        ? Object.assign({}, ...style.map(flat))
        : { ...(style as object | undefined) };
    },
);

vi.mock('react-native', () => {
  const View = ({ children }: { children?: ReactNode }) => <div>{children}</div>;

  return { Animated: { View }, StyleSheet: { create: <T,>(sheet: T) => sheet, flatten }, View };
});
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: vi.fn() }));
vi.mock('../layout/useLayout.ts', () => ({
  useLayout: () => ({ kind: 'tabletLandscape' }),
  useSideListWidth: (width: number) => width,
}));
vi.mock('./Screen.tsx', () => ({
  Screen: ({ contentStyle, children }: Drawn) => {
    drawn.screen = flatten(contentStyle);

    return <div>{children}</div>;
  },
  ScrollColumn: ({ contentContainerStyle, children }: Drawn) => {
    drawn.columns.push(flatten(contentContainerStyle));

    return <div>{children}</div>;
  },
}));
vi.mock('./AppFrame.tsx', () => ({ FrameTop: () => null }));
vi.mock('./Summary.tsx', () => ({ COLUMN: {} }));
vi.mock('./Buttons.tsx', () => ({ QuietButton: () => null }));
vi.mock('./SettingsParts.tsx', () => ({ Back: () => null }));
vi.mock('./OfflineScrollHold.tsx', async () => {
  const { createContext } = await import('react');

  return { BandTopControls: () => null, OfflineBandMeasure: createContext(null) };
});
vi.mock('./useEdgeSwipeBack.ts', () => ({
  useEdgeSwipeBack: () => ({ dragging: false, taking: false, shift: 0 }),
}));
vi.mock('./useSystemBack.ts', () => ({ useSystemBack: () => {} }));

const COLUMN_FOOT = 96;
const edges = LIST_EDGES.tabletLandscape;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  drawn.columns = [];
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

function show(kind: LayoutKind, pageless: boolean) {
  act(() =>
    root.render(
      <ListAndPage
        kind={kind}
        list={null}
        page={null}
        pageInFront={false}
        pageless={pageless}
        pageKey=""
        back={{ label: 'Back', onPress: () => {}, testID: 'back' }}
        spacing={{
          phone: LIST_EDGES.phone,
          tabletPortrait: LIST_EDGES.tabletPortrait,
          landscape: edges,
          column: { paddingBottom: COLUMN_FOOT },
          listWidth: 360,
          between: 20,
        }}
      />,
    ),
  );

  return { screen: drawn.screen, list: drawn.columns[0] };
}

describe('a list on a tablet on its side (sc-223541)', () => {
  it('scrolls to the edges of the card when it has no page, keeping its own inside', () => {
    const { screen, list } = show('tabletLandscape', true);

    expect(screen).toEqual({ padding: 0, gap: 0 });
    expect(list).toEqual({ ...edges, paddingBottom: COLUMN_FOOT });
  });

  it('keeps the edges around both columns when a page sits beside it', () => {
    const { screen, list } = show('tabletLandscape', false);

    expect(screen).toEqual(edges);
    expect(list).toEqual({ paddingBottom: COLUMN_FOOT });
  });

  it('keeps the upright edges when it has no page on an upright tablet', () => {
    const { screen, list } = show('tabletPortrait', true);

    expect(screen).toEqual({ padding: 0, gap: 0 });
    expect(list).toEqual(LIST_EDGES.tabletPortrait);
  });
});
