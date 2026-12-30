// @vitest-environment jsdom
import { act, type ReactNode, type Ref, useImperativeHandle } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { ScreenScroll } from '../../components/Screen.tsx';
import { PartScroll, partSight } from './PartScroll.tsx';

const SETTLED_MS = 500;
const TITLE = 60;
const PAGE = 1500;
const BOX = 500;

interface Laid {
  children: ReactNode;
  onLayout?: (event: { nativeEvent: { layout: { height: number } } }) => void;
}

interface Scroller {
  ref: Ref<unknown>;
  children: ReactNode;
  contentOffset: { y: number };
  onContentSizeChange: (width: number, height: number) => void;
}

const drawn = vi.hoisted(() => ({
  scrollTo: vi.fn(),
  rests: 0,
  box: undefined as Laid['onLayout'],
  content: undefined as Scroller['onContentSizeChange'] | undefined,
}));

vi.mock('react-native', () => ({
  ScrollView: ({ ref, children, contentOffset, onContentSizeChange }: Scroller) => {
    useImperativeHandle(ref, () => ({ scrollTo: drawn.scrollTo, getInnerViewRef: () => null }));
    drawn.rests = contentOffset.y;
    drawn.content = onContentSizeChange;

    return <div>{children}</div>;
  },
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ children, onLayout }: Laid) => {
    drawn.box = onLayout;

    return <div>{children}</div>;
  },
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
vi.mock('../../components/intoView.ts', () => ({ SETTLED_MS: 500 }));
vi.mock('../../components/Screen.tsx', async () => {
  const { createContext } = await import('react');

  return { ScreenScroll: createContext(null) };
});
vi.mock('../../reducedMotion.ts', () => ({ useReducedMotion: () => false }));
vi.mock('../overviewStages/StageMarks.tsx', () => ({
  useStacked: () => true,
  useTextScale: () => 3,
}));
vi.mock('./CoverEditorKit.tsx', () => ({
  FADE: 0,
  FootFade: () => null,
  LOOK: {},
  NOTICE_PAD: 0,
  NOTICE_ROW: 0,
  useBarFlash: (_scroll: unknown, sizes: { current: object }) => ({
    flash: () => undefined,
    measured: (part: object) => {
      sizes.current = { ...sizes.current, ...part };
    },
  }),
}));

let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  drawn.scrollTo.mockClear();
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const open = ({
  failed,
  atEnd,
  title = TITLE,
  onNameGoes,
}: {
  failed: boolean;
  atEnd: boolean;
  title?: number;
  onNameGoes?: (gone: boolean) => void;
}) => {
  const ref = { current: null };
  const screen = {
    ref,
    offset: { current: 0 },
    scrolled: new Set<() => void>(),
    jumps: { current: false },
  };
  act(() =>
    root.render(
      <ScreenScroll.Provider value={screen as never}>
        <PartScroll
          phone
          atEnd={atEnd}
          warning={null}
          broughtRef={{ current: null }}
          failed={failed}
          noticed={0}
          topAt={{ current: title }}
          onNameGoes={onNameGoes}
          sight={partSight()}
          body={{ ref }}
        >
          {null}
        </PartScroll>
      </ScreenScroll.Provider>,
    ),
  );
  act(() => {
    drawn.box?.({ nativeEvent: { layout: { height: BOX } } });
    drawn.content?.(0, PAGE);
  });
  act(() => vi.advanceTimersByTime(SETTLED_MS));

  return (offset: number) => {
    screen.offset.current = offset;
    act(() => screen.scrolled.forEach((scrolled) => scrolled()));
  };
};

it('opens a save that failed at its title (sc-190510)', () => {
  open({ failed: true, atEnd: false });
  expect(drawn.scrollTo.mock.calls).toEqual([[{ y: TITLE, animated: false }]]);
});

it('leaves a save that failed at its end when the link asks for the end (sc-190510)', () => {
  open({ failed: true, atEnd: true });
  expect(drawn.rests).toBe(PAGE - BOX);
  expect(drawn.scrollTo).not.toHaveBeenCalled();
});

it('stays at its top with no failed save (sc-190510)', () => {
  open({ failed: false, atEnd: false });
  expect(drawn.rests).toBe(0);
  expect(drawn.scrollTo).not.toHaveBeenCalled();
});

it('tells when the event’s name over a title on the page starts above what is in view (sc-190510)', () => {
  const told = vi.fn();
  const scrollTo = open({ failed: false, atEnd: false, onNameGoes: told });
  expect(told.mock.lastCall).toEqual([false]);

  scrollTo(9);
  expect(told.mock.lastCall).toEqual([true]);

  scrollTo(8);
  expect(told.mock.lastCall).toEqual([false]);
});

it('has no name to lose while the bar holds the title (sc-190510)', () => {
  const told = vi.fn();
  const scrollTo = open({ failed: false, atEnd: false, title: 0, onNameGoes: told });
  scrollTo(400);

  expect(told.mock.calls.flat()).not.toContain(true);
});
