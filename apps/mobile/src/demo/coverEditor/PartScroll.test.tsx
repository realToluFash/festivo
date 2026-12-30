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
  flash: () => undefined,
  rests: 0,
  width: 820,
  within: null as object | null,
  box: undefined as Laid['onLayout'],
  content: undefined as Scroller['onContentSizeChange'] | undefined,
}));

vi.mock('react-native', () => ({
  ScrollView: ({ ref, children, contentOffset, onContentSizeChange }: Scroller) => {
    useImperativeHandle(ref, () => ({
      scrollTo: drawn.scrollTo,
      getInnerViewRef: () => drawn.within,
    }));
    drawn.rests = contentOffset.y;
    drawn.content = onContentSizeChange;

    return <div>{children}</div>;
  },
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ children, onLayout }: Laid) => {
    drawn.box = onLayout;

    return <div>{children}</div>;
  },
  useWindowDimensions: () => ({ width: drawn.width }),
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
    flash: drawn.flash,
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
  Object.assign(drawn, { width: 820, within: null });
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

const PREVIEW = [200, 180];
const MARK = [390, 24];
const SENTENCE = [420, 300];
const NEEDED = 160;

function openWarned({ warning = 'loses', failed = false } = {}) {
  drawn.within = {};
  const ref = { current: null };
  const screen = {
    ref,
    offset: { current: 0 },
    scrolled: new Set<() => void>(),
    jumps: { current: false },
  };
  const place = (at: { top: number; tall: number }) => ({
    current: {
      measureLayout: (_: object, found: (x: number, y: number, w: number, h: number) => void) =>
        found(0, at.top, 0, at.tall),
    },
  });
  const sentence = { top: SENTENCE[0]!, tall: SENTENCE[1]! };
  const sight = {
    preview: place({ top: PREVIEW[0]!, tall: PREVIEW[1]! }),
    mark: place({ top: MARK[0]!, tall: MARK[1]! }),
    sentence: place(sentence),
    needed: { current: NEEDED },
  };
  const places = { brought: { current: null }, title: { current: TITLE } };
  const draws = () =>
    act(() =>
      root.render(
        <ScreenScroll.Provider value={screen as never}>
          <PartScroll
            phone={false}
            atEnd={false}
            warning={warning}
            broughtRef={places.brought}
            failed={failed}
            noticed={0}
            topAt={places.title}
            sight={sight as never}
            body={{ ref }}
          >
            {null}
          </PartScroll>
        </ScreenScroll.Provider>,
      ),
    );
  const settle = () => act(() => vi.advanceTimersByTimeAsync(SETTLED_MS * 2));
  const boxed = (height: number) => act(() => drawn.box?.({ nativeEvent: { layout: { height } } }));
  const scrolls = async (offset: number) => {
    screen.offset.current = offset;
    act(() => screen.scrolled.forEach((scrolled) => scrolled()));
    await settle();
  };

  return {
    opens: async (offset: number, box: number) => {
      draws();
      boxed(box);
      act(() => drawn.content?.(0, PAGE));
      await settle();
      await scrolls(offset);
      drawn.scrollTo.mockClear();
    },
    scrolls,
    boxed,
    /** Its new box is laid out before or after the page hears of the new width. */
    turns: async (box: number, laidOutFirst: boolean) => {
      drawn.width = drawn.width === 820 ? 1180 : 820;
      if (laidOutFirst) boxed(box);
      draws();
      if (!laidOutFirst) boxed(box);
      await settle();
    },
    grows: (top: number) => {
      sentence.top = top;
    },
    settle,
  };
}

it.each([true, false])(
  'brings a warning that was in view back by the least there is after a turn (laid out first: %s)',
  async (laidOutFirst) => {
    const page = openWarned();
    await page.opens(0, 600);
    await page.turns(500, laidOutFirst);

    expect(drawn.scrollTo.mock.lastCall).toEqual([{ y: 80, animated: false }]);
  },
);

it.each([true, false])(
  'brings back a warning that a turn itself brought into view (laid out first: %s)',
  async (laidOutFirst) => {
    const page = openWarned();
    await page.opens(0, 500);
    await page.turns(600, laidOutFirst);
    expect(drawn.scrollTo).not.toHaveBeenCalled();

    await page.turns(500, laidOutFirst);
    expect(drawn.scrollTo.mock.lastCall).toEqual([{ y: 80, animated: false }]);
  },
);

it.each([true, false])(
  'brings the warning back when there is room again after a turn too short for it (laid out first: %s)',
  async (laidOutFirst) => {
    const page = openWarned();
    await page.opens(0, 600);
    await page.turns(100, laidOutFirst);
    expect(drawn.scrollTo.mock.lastCall).toEqual([{ y: SENTENCE[0], animated: false }]);

    await page.scrolls(SENTENCE[0]!);
    drawn.scrollTo.mockClear();
    page.grows(900);
    await page.turns(600, laidOutFirst);
    expect(drawn.scrollTo.mock.lastCall).toEqual([{ y: 460, animated: false }]);
  },
);

it.each([true, false])(
  'brings back a warning that first came in a box too short for it (laid out first: %s)',
  async (laidOutFirst) => {
    const page = openWarned();
    await page.opens(0, 100);
    await page.scrolls(SENTENCE[0]! - 3);
    page.grows(900);
    await page.turns(600, laidOutFirst);

    expect(drawn.scrollTo.mock.lastCall).toEqual([{ y: 460, animated: false }]);
  },
);

it('leaves the page where it is after a turn that cuts nothing', async () => {
  const page = openWarned();
  await page.opens(0, 700);
  await page.turns(600, false);

  expect(drawn.scrollTo).not.toHaveBeenCalled();
});

it('leaves a reader who has scrolled past the warning where they are', async () => {
  const page = openWarned();
  await page.opens(500, 600);
  await page.turns(500, true);

  expect(drawn.scrollTo).not.toHaveBeenCalled();
});

it('does not move for a box made shorter with no turn, as by a keyboard', async () => {
  const page = openWarned();
  await page.opens(0, 600);
  page.boxed(300);
  await page.settle();

  expect(drawn.scrollTo).not.toHaveBeenCalled();
});

it('leaves a failed save’s notice at the top through a turn', async () => {
  const page = openWarned({ failed: true });
  await page.opens(0, 600);
  await page.turns(500, false);
  expect(drawn.scrollTo).not.toHaveBeenCalled();

  await page.turns(600, false);
  await page.scrolls(TITLE + 20);
  await page.turns(490, false);
  expect(drawn.scrollTo.mock.lastCall).toEqual([{ y: 90, animated: false }]);
});

it('looks again once the words are laid out in their new width', async () => {
  const page = openWarned();
  await page.opens(0, 600);
  page.grows(440);
  await page.turns(500, false);

  expect(drawn.scrollTo.mock.lastCall).toEqual([{ y: 100, animated: false }]);
});
