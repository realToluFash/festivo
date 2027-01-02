// @vitest-environment jsdom
import {
  Children,
  type ReactElement,
  type ReactNode,
  type Ref,
  act,
  createContext,
  isValidElement,
  useImperativeHandle,
  useLayoutEffect,
} from 'react';
import { type Root, createRoot } from 'react-dom/client';
import type { ViewInstance } from 'react-native';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { tokens } from '../../theme/tokens.ts';
import { TOLD } from '../overviewStages/overviewStagesSample.ts';
import { pageShownOf } from '../overviewStages/overviewStagesPages.ts';
import { ToastTop } from '../toastTop.ts';
import { OverviewPageScreen } from './OverviewHomeScreen.tsx';

const SCROLL = { top: 100, height: 500 };
const TOAST = 480;
const ROW_HEIGHT = 60;
const CONTENT = 900;

const scrolled: number[] = [];

interface ScrollProps {
  children: ReactNode;
  ref: Ref<unknown>;
  onScroll: (event: { nativeEvent: { contentOffset: { y: number } } }) => void;
  onContentSizeChange: () => void;
}

/** As in a browser, only what stands in the scroll makes its content taller and is told of: padding is not. */
function BrowserScroll({ children, ref, onScroll, onContentSizeChange }: ScrollProps) {
  const added = Children.toArray(children)
    .filter((child): child is ReactElement<{ style?: { height?: number } }> =>
      isValidElement(child),
    )
    .reduce((sum, { props }) => sum + (props.style?.height ?? 0), 0);

  useImperativeHandle(ref, () => ({
    getInnerViewRef: () => ({
      measureInWindow: (then: (...at: number[]) => void) => then(0, 0, 0, CONTENT + added),
    }),
    getNativeScrollRef: () => ({
      measureInWindow: (then: (...at: number[]) => void) => then(0, SCROLL.top, 0, SCROLL.height),
    }),
    scrollTo: ({ y }: { y: number }) => {
      scrolled.push(y);
      onScroll({ nativeEvent: { contentOffset: { y } } });
    },
  }));
  useLayoutEffect(() => {
    onContentSizeChange();
    // Told once for each size, as a scroll view is.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [added]);

  return <div>{children}</div>;
}

const drawn = vi.hoisted(() => () => import('../addingGuests/drawnForTests.tsx'));

vi.mock('react-native', async () => ({
  ...(await drawn()).REACT_NATIVE,
  ScrollView: (props: ScrollProps) => <BrowserScroll {...props} />,
}));
vi.mock('react-native-safe-area-context', async () => (await drawn()).SAFE_AREA);
vi.mock('expo-router', () => ({ router: {} }));
vi.mock('react-native-svg', () => ({ default: () => null, Path: () => null }));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/Summary.tsx', () => ({}));
vi.mock('../../components/Buttons.tsx', () => ({}));
vi.mock('../../components/Field.tsx', () => ({}));
vi.mock('../../components/StatusMark.tsx', () => ({}));
vi.mock('../../components/Title.tsx', async () => ({
  BodyTitle: (await drawn()).REACT_NATIVE.View,
  GrownWords: (await drawn()).REACT_NATIVE.View,
  PageTitleDrawn: createContext(null),
  useTitleCap: () => ({ cap: undefined, onDrawn: () => undefined }),
}));
vi.mock('../../components/Text.tsx', async () => ({
  Text: (await drawn()).REACT_NATIVE.View,
  TitleCap: createContext(undefined),
}));
vi.mock('../../components/focusedField.ts', () => ({}));
vi.mock('../../components/keyboardWatch.ts', () => ({}));
vi.mock('../../components/screenReaderNow.ts', () => ({}));
vi.mock('../../layout/useLayout.ts', () => ({ useLayout: () => ({ kind: 'phone' }) }));
vi.mock('../DemoScreen.tsx', () => ({ goBack: () => undefined }));
vi.mock('../menuSettles.ts', () => ({}));
vi.mock('./OverviewHomeParts.tsx', () => ({}));

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  scrolled.length = 0;
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

it('scrolls the page’s saved last row clear of the toast, and back to its end as the toast goes (sc-190508)', () => {
  const row = {
    measureLayout: (_of: unknown, then: (...at: number[]) => void) =>
      then(0, CONTENT - ROW_HEIGHT, 0, ROW_HEIGHT),
  } as unknown as ViewInstance;
  const savedRow = { row: () => row };
  const shown = pageShownOf(TOLD.planning);
  const draw = (top: number | null) =>
    act(() =>
      root.render(
        <ToastTop.Provider value={top}>
          <OverviewPageScreen page="about" shown={shown} savedRow={savedRow} />
        </ToastTop.Provider>,
      ),
    );

  draw(null);
  expect(scrolled).toEqual([]);

  draw(TOAST);
  const clear = SCROLL.top + CONTENT - (TOAST - tokens.spaceLg);
  expect(scrolled).toEqual([clear]);

  draw(null);
  expect(scrolled).toEqual([clear, CONTENT - SCROLL.height]);
});
