// @vitest-environment jsdom
import { type ReactNode, type Ref, act, useImperativeHandle, useLayoutEffect } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { StreamPage } from './WriteStream.tsx';

interface Props {
  children?: ReactNode;
  ref?: Ref<unknown>;
  testID?: string;
  onContentSizeChange?: (width: number, height: number) => void;
  onLayout?: (event: { nativeEvent: { layout: { width: number; height: number } } }) => void;
  onTouchStart?: () => void;
}

const seen = vi.hoisted(() => ({
  went: [] as (number | 'end')[],
  stacked: false,
  scroll: null as Props | null,
  heading: null as Props['onLayout'] | null,
}));
const { Drawn, Scroller } = vi.hoisted(() => {
  const Drawn = ({ children, testID, onLayout }: Props) => {
    useLayoutEffect(() => {
      if (testID == null && onLayout != null) seen.heading = onLayout;
    });

    return <div data-testid={testID}>{children}</div>;
  };
  const Scroller = ({ ref, ...props }: Props) => {
    useLayoutEffect(() => {
      seen.scroll = props;
    });
    useImperativeHandle(ref, () => ({
      scrollToEnd: () => void seen.went.push('end'),
      scrollTo: ({ y }: { y: number }) => void seen.went.push(y),
    }));

    return <div data-testid={props.testID}>{props.children}</div>;
  };

  return { Drawn, Scroller };
});

vi.mock('react-native', () => ({
  Animated: {
    Value: class {
      setValue() {}
    },
    View: Drawn,
  },
  Dimensions: { get: () => ({ width: 375, height: 667 }) },
  Keyboard: { isVisible: () => false },
  Platform: { OS: 'ios' },
  Pressable: Drawn,
  ScrollView: Scroller,
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} },
  View: Drawn,
  useWindowDimensions: () => ({ width: 375, height: 667, fontScale: 1 }),
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 20, right: 0, bottom: 0, left: 0 }),
}));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/MessageMarks.tsx', () => ({ MessageGlyph: () => null }));
vi.mock('../../components/Screen.tsx', async () => ({
  SETTLED_MS: 0,
  ScreenScroll: (await import('react')).createContext(null),
  useWindowOrigin: () => 0,
}));
vi.mock('../../components/keyboardWatch.ts', () => ({
  putKeysAway: () => undefined,
  useKeysUp: () => false,
  useWindowKeysCover: () => 0,
}));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveScreenReaderFocus: () => undefined,
  useScreenReaderOn: () => false,
}));
vi.mock('../../components/settingsShell.ts', () => ({ useShellLayout: () => 'phone' }));
vi.mock('../../components/useSystemBack.ts', () => ({ useSystemBack: () => undefined }));
vi.mock('../Behind.tsx', () => import('../behindForTests.tsx'));
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({ KitMark: () => null, LOOK: {} }));
vi.mock('../layerHooks.ts', () => ({
  TURNED_MS: 0,
  hiddenBehind: () => ({}),
  useLayerScroll: (_scroll: unknown, { onTouched }: { onTouched: () => void }) => ({
    offset: { current: 0 },
    screenScroll: null,
    hold: () => undefined,
    laidOut: () => undefined,
    resized: () => undefined,
    handlers: { onTouchStart: onTouched },
  }),
  usePullToClose: () => ({}),
  useRise: () => 0,
}));
vi.mock('../overviewStages/StageMarks.tsx', () => ({
  AtFirstLine: Drawn,
  BarWords: Drawn,
  Words: Drawn,
  useMarkSize: (size: number) => size,
  useStacked: () => seen.stacked,
}));
vi.mock('./WriteParts.tsx', () => ({ MessageMark: () => null }));

let root: Root;

const draw = (ends: number) =>
  act(() =>
    root.render(
      <StreamPage
        bar={null}
        ends={ends}
        testID="page"
        renderHead={() => null}
        renderEntries={() => null}
        renderFoot={() => null}
      />,
    ),
  );
const laidOut = (content: number, room: number, heading: number) =>
  act(() => {
    seen.scroll?.onLayout?.({ nativeEvent: { layout: { width: 375, height: room } } });
    seen.scroll?.onContentSizeChange?.(375, content);
    seen.heading?.({ nativeEvent: { layout: { width: 375, height: heading } } });
  });

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(seen, { went: [], stacked: false, scroll: null, heading: null });
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

it('opens at the newest entry, and goes to one that comes after it was scrolled', () => {
  draw(4);
  laidOut(1800, 500, 0);
  expect(seen.went.at(-1)).toBe('end');

  act(() => seen.scroll?.onTouchStart?.());
  seen.went = [];
  laidOut(1900, 500, 0);
  expect(seen.went).toEqual([]);

  draw(5);
  expect(seen.went).toEqual(['end']);
});

it.each([
  ['at its top where its end would cut the heading', 788, 0],
  ['at the newest entry where the heading is well past', 2767, 2120],
])('opens one at larger text %s (sc-190507, pm’s #228612)', (_, content, opensAt) => {
  seen.stacked = true;
  draw(1);
  laidOut(content, 647, 400);

  expect(seen.went.at(-1)).toBe(opensAt);
});
