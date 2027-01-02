// @vitest-environment jsdom
import { type ComponentProps, type ReactNode, type Ref, act, useContext } from 'react';
import type { ViewInstance } from 'react-native';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { OfflineBandBox } from '../OfflineBandBox.tsx';
import { NeedsCard } from './StageCards.tsx';
import { StageCover } from './StageCover.tsx';
import { StageFrame } from './StageFrame.tsx';
import { MainAction } from './StageMarks.tsx';
import { nameLeaves } from './overviewStagesFit.ts';
import { shownSample, staged, TOLD } from './overviewStagesSample.ts';

type Edges = readonly [top: number, bottom: number];

const phone = vi.hoisted(() => ({
  layout: 'phone',
  scale: 1,
  reader: false,
  edges: {} as Record<string, readonly [number, number]>,
  drawn: {} as Record<string, Record<string, unknown>>,
  texts: [] as Record<string, unknown>[],
  hidden: [] as (string | null)[],
  takes: null as ((event: object) => boolean) | null,
  focused: null as ((event: object) => void) | null,
  wentTo: [] as number[],
}));

vi.mock('react-native', () => {
  const keep = (testID: string | undefined, props: Record<string, unknown>) => {
    if (testID != null) phone.drawn[testID] = props;
    const { onStartShouldSetResponderCapture: takes, onFocus: focused } = props as {
      onStartShouldSetResponderCapture?: (event: object) => boolean;
      onFocus?: (event: object) => void;
    };
    if (takes != null) phone.takes = takes;
    if (focused != null) phone.focused = focused;
  };
  const Box = ({
    children,
    ref,
    testID,
    ...props
  }: {
    children?: ReactNode;
    ref?: Ref<HTMLDivElement>;
    testID?: string;
  }) => {
    keep(testID, props);
    const unheard = 'accessibilityElementsHidden' in props;

    return (
      <div
        ref={(node) => {
          if (typeof ref === 'function') ref(node);
          else if (ref != null) ref.current = node;
          if (node != null && unheard) phone.hidden.push(node.textContent);
        }}
        data-testid={testID}
      >
        {children}
      </div>
    );
  };

  return {
    Platform: { OS: 'ios' },
    Pressable: () => null,
    ScrollView: Box,
    StyleSheet: { create: (styles: unknown) => styles },
    View: Box,
    useWindowDimensions: () => ({ fontScale: phone.scale, width: 360, height: 640 }),
  };
});
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, bottom: 0, left: 0, right: 0 }),
}));
vi.mock('react-native-svg', () => ({ default: () => null, Circle: () => null, Path: () => null }));
vi.mock('expo-router', () => ({
  useRoute: () => ({ key: 'page' }),
  router: {},
  useFocusEffect: () => undefined,
}));
vi.mock('expo-localization', () => ({ getLocales: () => [{ languageTag: 'en-GB' }] }));
vi.mock('../focusSettled.ts', () => ({
  useFocusSettled:
    ({ settled }: { settled: (view: unknown) => void }) =>
    ({ target }: { target: unknown }) =>
      setTimeout(() => settled(target), 160),
}));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/ReadOut.tsx', () => ({ useReadOut: () => undefined }));
vi.mock('../../components/Screen.tsx', () => ({ useWindowOrigin: () => 0 }));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  useScreenReaderOn: () => phone.reader,
}));
vi.mock('../../components/Summary.tsx', () => ({}));
vi.mock('../../components/TodayCover.tsx', () => ({ PHONE_TAB_BAR: 64, tabBarFoot: () => 12 }));
vi.mock('../../components/settingsShell.ts', () => ({
  useShell: () => ({ layout: phone.layout }),
}));
vi.mock('../../components/Text.tsx', async () => {
  const TitleCap = (await import('react')).createContext<number | null>(null);

  return {
    TitleCap,
    Text: ({ children, ...props }: { children: string }) => {
      phone.texts.push({ ...props, words: children, cap: useContext(TitleCap) });

      return <span>{children}</span>;
    },
  };
});
vi.mock('../../components/Title.tsx', async () => ({
  PageTitleDrawn: (await import('react')).createContext(undefined),
  usePageTitleDrawn: () => undefined,
  useDrawnWidths: () => ({ ready: true, widest: () => 0, measure: null }),
  useTitleCap: () => ({ cap: 43, onDrawn: undefined }),
}));
vi.mock('../events/EventFrame.tsx', () => ({
  useFrameWord: () => (key: string) => key,
  EventBar: () => null,
  EventSidebar: () => null,
  MoreSheet: () => null,
}));
vi.mock('../pagePattern/PagePatternParts.tsx', () => ({ ActionsMenu: () => null }));
vi.mock('../OfflineBandBox.tsx', async () => {
  const { View } = await import('react-native');

  return {
    OfflineBandBox: ({ words, onFitted, testID }: ComponentProps<typeof OfflineBandBox>) => (
      <View
        onLayout={({ nativeEvent }) => onFitted?.(nativeEvent.layout.height, 1)}
        testID={testID}
      >
        {words}
      </View>
    ),
  };
});
vi.mock('../settings/Frame.tsx', () => ({
  Landscape: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('./RootBack.tsx', () => ({ RootBack: () => null }));
vi.mock('./useStageBell.tsx', () => ({
  useStageBell: () => ({
    onBell: () => undefined,
    bellRef: { current: null },
    place: null,
    covered: null,
  }),
}));
vi.mock('./AreaStrip.tsx', () => ({ AreaStrip: () => null }));
vi.mock('./useAssistantWord.ts', () => ({
  useAssistantWord: () => ({ worded: false, widthOf: () => undefined }),
}));

const LINE = 'demo.overviewStages.line';
const PAGE = 'demo.overviewStages.page';
const UNDER = 'demo.overviewStages.under';
const FADE = 'fade';

let root: Root;
let host: HTMLElement;

const edgesOf = (node: Element): Edges => {
  const name = node.getAttribute('data-testid') ?? FADE;

  return phone.edges[name] ?? [0, 0];
};

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(phone, {
    layout: 'phone',
    scale: 1,
    reader: false,
    edges: {},
    drawn: {},
    texts: [],
    wentTo: [],
    takes: null,
  });
  Object.assign(HTMLElement.prototype, {
    measureInWindow(this: HTMLElement, tell: (...box: number[]) => void) {
      const [top, bottom] = edgesOf(this);
      tell(0, top, 360, bottom - top);
    },
    scrollTo: ({ y }: { y: number }) => phone.wentTo.push(y),
  });
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

/** A stage's main action and Send invitations, each in its card, as the cards tell the page of them. */
function Cards({ live }: { live: boolean }) {
  const place = useContext(MainAction);

  return live ? (
    <div ref={place?.invite as Ref<HTMLDivElement>} data-testid="row" />
  ) : (
    <>
      <div ref={place?.heading as Ref<HTMLDivElement>} data-testid="heading" />
      <div ref={place?.needed as Ref<HTMLDivElement>} data-testid="needed" />
      <div ref={place?.action as Ref<HTMLDivElement>} data-testid="row" />
    </>
  );
}

const needed = { current: null as ViewInstance | null };

function draw(change: Partial<ComponentProps<typeof StageFrame>> = {}, told = TOLD.setup) {
  const { fromTop = 0 } = change;
  act(() =>
    root.render(
      <StageFrame
        event={staged(told)}
        shown={shownSample(told)}
        now={new Date(told.now)}
        atEnd={false}
        loading={false}
        loads={0}
        covered
        onRetry={() => undefined}
        open={() => undefined}
        onMessages={() => undefined}
        bar={null}
        barTop={null}
        fromTop={fromTop}
        neededRef={needed}
        {...change}
      >
        {change.children}
        <Cards live={staged(told).stage === 'planning'} />
      </StageFrame>,
    ),
  );
}

type Handler = (event: { nativeEvent: object }) => void;
const props = (testID: string) => phone.drawn[testID] ?? {};
const lay = (testID: string, height: number, y = 0) =>
  act(() =>
    (props(testID).onLayout as Handler)({
      nativeEvent: { layout: { x: 0, y, width: 360, height } },
    }),
  );
const scroll = (y: number) =>
  act(() =>
    (props(PAGE).onScroll as Handler)({
      nativeEvent: { contentOffset: { y }, layoutMeasurement: { width: 360 } },
    }),
  );
const laidOut = async () => {
  await act(async () => {
    (props(PAGE).onContentSizeChange as (width: number, tall: number) => void)(360, 1400);
    await Promise.resolve();
  });
};
const flat = (style: unknown): Record<string, unknown> =>
  Array.isArray(style)
    ? Object.assign({}, ...style.map(flat))
    : ((style || {}) as Record<string, unknown>);
const seen = () => LINE in phone.drawn && flat(props(LINE).style).opacity !== 0;
const under = (window: number) => window - 24 - 56;

describe('the foot of the page (sc-190505)', () => {
  const takes = (pageY: number) => phone.takes?.({ nativeEvent: { pageY } });

  it('takes a touch from its fade down on a phone, wherever that is now', () => {
    phone.edges = { [FADE]: [528, 640] };
    draw();
    expect([takes(527), takes(528)]).toEqual([false, true]);
    phone.edges = { [FADE]: [464, 640] };

    expect([takes(463), takes(464)]).toEqual([false, true]);
  });

  it('ends over its fade for a screen reader, and over a message’s bar where it has one', () => {
    phone.reader = true;
    draw();
    expect(flat(props(PAGE).style).marginBottom).toBe(112);
    draw({ barTop: 150 });

    expect(flat(props(PAGE).style).marginBottom).toBe(150 + 6);
  });

  it('keeps what a keyboard goes to clear of the name held under the bar', () => {
    vi.useFakeTimers();
    draw();
    lay(LINE, 44);
    lay(UNDER, under(640));
    phone.edges = { [FADE]: [528, 640], [PAGE]: [80, 640] };
    const target = document.createElement('div');
    Object.assign(target, {
      measureInWindow: (tell: (...box: number[]) => void) => tell(0, 300, 360, 900),
    });
    phone.focused?.({ target });
    vi.advanceTimersByTime(400);
    vi.useRealTimers();

    expect(phone.wentTo).toEqual([300 - 80 - 44 - 8]);
  });

  it.each(['portrait', 'landscape'])('is a page like any other on an iPad, %s', (layout) => {
    Object.assign(phone, { layout, reader: true });
    draw();

    expect([phone.takes, flat(props(PAGE).style).marginBottom]).toEqual([null, undefined]);
  });
});

describe('the event’s name under the bar (sc-190512)', () => {
  it('is held with 240 points left to scroll in view, and scrolls away with the cover at 239', () => {
    phone.scale = 2;
    draw();
    lay(LINE, 131);
    lay(UNDER, under(563));
    expect(seen()).toBe(false);

    scroll(97);
    expect(seen()).toBe(true);
    lay(UNDER, under(562));
    expect(seen()).toBe(false);
    lay(UNDER, under(563));
    scroll(96);
    expect(seen()).toBe(false);
  });

  it('is measured again while the page is scrolled, and moves nothing', async () => {
    draw();
    lay(LINE, 44);
    lay(UNDER, under(640));
    scroll(80);
    expect(seen()).toBe(true);

    phone.scale = 3.571;
    draw();
    lay(LINE, 351);
    await laidOut();
    expect(seen()).toBe(false);
    scroll(120);
    lay(LINE, 208);
    expect(seen()).toBe(true);
    lay(LINE, 269);
    expect(seen()).toBe(false);

    phone.scale = 1;
    draw();
    lay(LINE, 160);
    expect(seen()).toBe(true);
    lay(UNDER, under(640) - 48);
    expect(seen()).toBe(true);
    lay(LINE, 161);
    expect(seen()).toBe(false);
    lay(UNDER, under(640));
    expect(seen()).toBe(true);

    lay(UNDER, under(360));
    expect(seen()).toBe(false);
    lay(UNDER, under(640));
    expect(seen()).toBe(true);
    expect(phone.wentTo).toEqual([]);
  });

  it('goes as soon as the larger text leaves the cover’s own name in view', async () => {
    draw();
    lay(LINE, 44);
    lay(UNDER, under(640));
    scroll(80);
    phone.scale = 2;
    draw();
    await laidOut();

    expect(seen()).toBe(false);
  });

  it('gives way to what a message covers', () => {
    draw();
    lay(LINE, 56);
    lay(UNDER, under(563));
    scroll(80);
    expect(seen()).toBe(true);

    draw({ barTop: 182 });
    expect(seen()).toBe(false);
    draw({ barTop: 181 });
    expect(seen()).toBe(true);
  });

  it('is whole at the reader’s own size, under no title’s cap, and heard at the cover alone', () => {
    phone.scale = 3.571;
    draw();
    const name = phone.texts.find(({ words }) => words === 'Adaeze & Tunde’s wedding');
    const status = phone.texts.find(({ words }) => String(words).startsWith('Draft'));

    for (const text of [name, status]) {
      expect(text).toMatchObject({ cap: null });
      expect([text?.numberOfLines, text?.maxFontSizeMultiplier]).toEqual([undefined, undefined]);
    }
    expect(status?.words).toBe('Draft\u00a0·\u00a0In 54 days');
    expect(props(LINE).accessibilityElementsHidden).toBe(true);
    expect(props(LINE).importantForAccessibility).toBe('no-hide-descendants');
  });

  it('says only that an event is happening now on the day, and is not on an iPad', () => {
    draw({}, TOLD.longName);
    expect(phone.texts.map(({ words }) => words)).toEqual(
      expect.arrayContaining([TOLD.longName.event.name, 'Happening now']),
    );
    expect(phone.texts.some(({ words }) => String(words).includes('Day 1'))).toBe(false);

    act(() => root.unmount());
    root = createRoot(host);
    Object.assign(phone, { layout: 'portrait', drawn: {} });
    draw();
    expect(LINE in phone.drawn).toBe(false);
  });
});

describe('where the page opens, and where it goes once the event is live (sc-190512)', () => {
  const page = (window: number, line: number, heading: Edges, row: Edges, scrolled = 0) => {
    phone.edges = {
      [UNDER]: [80, window],
      [FADE]: [window - 112, window],
      [LINE]: [80, 80 + line],
      'demo.overviewStages.first': [88 - scrolled, 1400],
      heading: [heading[0] - scrolled, heading[1] - scrolled],
      row: [row[0] - scrolled, row[1] - scrolled],
    };
  };

  it('makes room for the name under the bar only where it is held', async () => {
    page(640, 44, [215, 243], [548, 596]);
    draw();
    await laidOut();
    expect(phone.wentTo).toEqual([76]);

    act(() => root.unmount());
    root = createRoot(host);
    phone.wentTo = [];
    page(640, 75, [215, 243], [548, 596]);
    draw();
    await laidOut();
    expect(phone.wentTo).toEqual([]);

    act(() => root.unmount());
    root = createRoot(host);
    page(640, 209, [215, 243], [548, 596]);
    draw();
    await laidOut();
    expect(phone.wentTo).toEqual([76]);
  });

  it('waits for the page to be laid out before it goes anywhere', async () => {
    page(640, 44, [215, 243], [548, 596]);
    draw();
    await act(() => Promise.resolve());
    expect(phone.wentTo).toEqual([]);

    phone.edges = { ...phone.edges, row: [0, 0] };
    await laidOut();
    expect(phone.wentTo).toEqual([]);
    page(640, 44, [215, 243], [548, 596]);
    await laidOut();
    expect(phone.wentTo).toEqual([76]);
  });

  it('brings Send invitations into view once the event is live, from wherever the page was', async () => {
    page(640, 75, [420, 460], [472, 580]);
    draw();
    await laidOut();
    phone.wentTo = [];
    act(() => (props(PAGE).onTouchStart as () => void)());

    page(640, 75, [520, 560], [572, 680], 400);
    draw({ fromTop: 1 }, TOLD.planningUnsent);
    await laidOut();
    expect(phone.wentTo).toEqual([0, 160]);

    await laidOut();
    expect(phone.wentTo).toEqual([0, 160]);
  });

  it('shows an iPad’s page from its top, as before', async () => {
    phone.layout = 'portrait';
    page(640, 0, [420, 460], [472, 580]);
    phone.edges['demo.overviewStages.underBar'] = [484, 640];
    draw({ barTop: 150 });
    draw({ barTop: 150, fromTop: 1 }, TOLD.planningUnsent);
    await laidOut();

    expect(phone.wentTo).toEqual([0]);
  });

  it('brings Needed to go live into view, with its way on, for a draft that turns out unable to go live', async () => {
    page(640, 75, [420, 460], [672, 780]);
    phone.edges.needed = [470, 490];
    draw();
    await laidOut();
    phone.wentTo = [];
    expect(needed.current).toBe(host.querySelector('[data-testid="needed"]'));
    draw({ fromTop: 1 }, TOLD.setupNoHost);
    await act(() => Promise.resolve());
    expect(phone.wentTo).toEqual([0, 260]);

    phone.wentTo = [];
    phone.edges.row = [972, 1080];
    draw({ fromTop: 2 }, TOLD.setupNoHost);
    await laidOut();
    expect(phone.wentTo).toEqual([0, 315]);
  });

  it('opens there by a link, and brings it into view on an iPad too', async () => {
    phone.layout = 'portrait';
    page(640, 0, [420, 460], [672, 780]);
    phone.edges.needed = [470, 490];
    draw({ fromTop: 1 }, TOLD.setupNoHost);
    await laidOut();

    expect(phone.wentTo).toEqual([0, 148]);
  });

  it.each([
    ['planningUnsent', { invite: expect.stringMatching(/^Send invitations/u) as string }],
    ['planningStatic', {}],
  ] as const)('is told where Send invitations is, and of no other row: %s', (state, where) => {
    const told: Record<string, string | null | undefined> = {};
    const place = (part: string) => (node: unknown) => {
      if (node != null) told[part] = (node as HTMLElement).textContent;
    };
    const { stage, needs } = staged(TOLD[state]);
    act(() =>
      root.render(
        <MainAction.Provider
          value={{
            action: place('action'),
            heading: place('heading'),
            invite: place('invite'),
            needed: place('needed'),
          }}
        >
          <NeedsCard
            stage={stage}
            needs={needs}
            offline={false}
            startsOpen={false}
            onAll={() => undefined}
            open={() => undefined}
            onCover={() => undefined}
            onRetry={() => undefined}
            coverRef={{ current: null }}
          />
        </MainAction.Provider>,
      ),
    );

    expect(told).toEqual(where);
  });

  it('says how many need the host with the heading, and never the number alone', () => {
    const { stage, needs } = staged(TOLD.planning);
    const count = Number(needs.count);
    phone.texts = [];
    act(() =>
      root.render(
        <NeedsCard
          stage={stage}
          needs={needs}
          offline={false}
          startsOpen
          onAll={() => undefined}
          open={() => undefined}
          onCover={() => undefined}
          onRetry={() => undefined}
          coverRef={{ current: null }}
        />,
      ),
    );
    const text = (words: string) => phone.texts.find((one) => one.words === words);

    expect(count).toBeGreaterThan(0);
    expect(text('Needs you')).toMatchObject({ accessibilityLabel: `Needs you, ${count}` });
    expect(text(String(count))).not.toHaveProperty('accessible', true);
    expect(phone.hidden).toContain(String(count));
  });

  it('leaves the page at its top where Send invitations is in view there', async () => {
    page(640, 44, [300, 328], [340, 400]);
    draw();
    phone.wentTo = [];
    draw({ fromTop: 1 }, TOLD.planningUnsent);
    await laidOut();

    expect(phone.wentTo).toEqual([0]);
  });
});

describe('the offline band over the Overview (sc-218616)', () => {
  const BAND = 240;
  const BAND_ID = 'demo.overviewStages.offline';
  const ROOM = 591;
  const FIRST = 'demo.overviewStages.first';
  const drawDay = (
    layout: 'phone' | 'portrait' | 'landscape' = 'phone',
    offlineAsOf: string | null = '18:07',
  ) => {
    const told = { ...TOLD.dayOffline, offlineAsOf };
    phone.layout = layout;
    draw({ children: <StageCover event={staged(told)} layout={layout} /> }, told);
  };
  const bands = () => [...host.querySelectorAll(`[data-testid="${BAND_ID}"]`)];
  const place = () => {
    const [band, ...more] = bands();
    if (band == null || more.length > 0) return bands().length;
    lay(BAND_ID, BAND);

    return bands()[0]?.closest(`[data-testid="${FIRST}"]`) == null ? 'stays' : 'moves';
  };
  const first = (height: number) => {
    lay('demo.overviewStages.cover.words', height - 60, 20);
    lay('demo.overviewStages.cover.stands', 40, height - 20);
  };

  it('stays while the name and the stage’s line are seen whole over the fade, and says the same where it moves', () => {
    drawDay();
    lay('demo.bandRoom', ROOM);
    first(ROOM - BAND - 112);
    expect(place()).toBe('stays');
    const words = bands()[0]?.textContent;

    first(ROOM - BAND - 111);
    expect(place()).toBe('moves');
    expect(bands()[0]?.textContent).toBe(words);
    expect(host.querySelector(`[data-testid="${FIRST}"]`)?.firstElementChild?.textContent).toBe(
      words,
    );

    first(ROOM - BAND - 112);
    expect(place()).toBe('stays');
  });

  it.each(['portrait', 'landscape'] as const)(
    'stays to the foot of an iPad in %s, which has no fade',
    (layout) => {
      const seenWhole = (height: number) =>
        layout === 'portrait' ? first(height) : lay('demo.overviewStages.cover.across', height);
      drawDay(layout);
      lay('demo.bandRoom', ROOM);
      seenWhole(ROOM - BAND);
      expect(place()).toBe('stays');
      seenWhole(ROOM - BAND + 1);

      expect(place()).toBe('moves');
    },
  );

  it('is not moved by a message at the foot of the page', () => {
    drawDay();
    lay('demo.bandRoom', ROOM);
    first(ROOM - BAND - 112);
    const told = TOLD.dayOffline;
    draw({ barTop: 300, children: <StageCover event={staged(told)} layout="phone" /> }, told);

    expect(place()).toBe('stays');
  });

  it('puts the name under the bar only once the cover’s own has gone up after the band', () => {
    drawDay();
    lay('demo.bandRoom', ROOM);
    lay(LINE, 44);
    lay(UNDER, ROOM);
    first(ROOM);
    expect(place()).toBe('moves');

    scroll(BAND + nameLeaves(1).after);
    expect(seen()).toBe(false);
    scroll(BAND + nameLeaves(1).after + 1);
    expect(seen()).toBe(true);
  });

  it('is gone once a Try again gets through, and what was read stays where it was', () => {
    drawDay();
    lay('demo.bandRoom', ROOM);
    first(ROOM);
    expect(place()).toBe('moves');
    scroll(BAND + 40);
    drawDay('phone', null);

    expect(place()).toBe(0);
    expect(phone.wentTo).toEqual([40]);
  });
});
