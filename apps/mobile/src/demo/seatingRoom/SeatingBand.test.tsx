// @vitest-environment jsdom
import { type ComponentProps, type ReactNode, type Ref, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SeatingRoomFrame } from './SeatingRoomFrame.tsx';
import { SeatingRoomPhone } from './SeatingRoomPhone.tsx';
import { SpeechProvider } from './SeatingRoomSpeech.tsx';
import type { Floor } from './seatingRoomFlow.ts';
import { type StateKey, startOf } from './seatingRoomStates.ts';
import { sizesIn, speechIn } from './seatingRoomWords.ts';

const { laidOut, scroll } = vi.hoisted(() => ({
  laidOut: new WeakMap<Element, (event: object) => void>(),
  scroll: {
    offset: { current: 0 },
    wentTo: [] as number[],
    scale: 1,
    width: 375,
    lands: () => undefined as void,
    page: null as ((event: object) => void) | null,
    takes: [] as ((event: object) => boolean)[],
    focused: null as ((event: object) => void) | null,
    under: undefined as number | undefined,
    reader: false,
  },
}));

vi.mock('react-native', async () => {
  const { useEffect, useImperativeHandle } = await import('react');
  const Box = ({
    children,
    ref,
    onFocus,
    onLayout,
    onStartShouldSetResponderCapture: takes,
    pointerEvents,
    style,
    testID,
  }: {
    children?: ReactNode;
    ref?: Ref<HTMLElement>;
    onFocus?: (event: object) => void;
    onLayout?: (event: object) => void;
    onStartShouldSetResponderCapture?: (event: object) => boolean;
    pointerEvents?: string;
    style?: unknown;
    testID?: string;
  }) => {
    const { height } = Object.assign({}, ...[style].flat()) as { height?: number };
    if (takes != null) scroll.takes.push(takes);
    if (onFocus != null) scroll.focused = onFocus;

    return (
      <div
        ref={(node) => {
          if (node != null && onLayout != null) laidOut.set(node, onLayout);
          if (typeof ref === 'function') ref(node);
          else if (ref != null) ref.current = node;
        }}
        data-testid={testID}
        data-pointers={pointerEvents}
        style={{ height }}
      >
        {children}
      </div>
    );
  };
  const FlatList = ({
    ref,
    data,
    keyExtractor,
    renderItem,
    renderScrollComponent,
    ListHeaderComponent,
    testID,
  }: ComponentProps<typeof import('react-native').FlatList> & { ref?: Ref<unknown> }) => {
    useImperativeHandle(ref, () => ({}));
    const rows = data as unknown[];

    return (
      <main data-testid={testID}>
        {renderScrollComponent?.({})}
        {ListHeaderComponent as ReactNode}
        {rows.map((item, index) => (
          <section key={keyExtractor?.(item, index)} data-row={keyExtractor?.(item, index)}>
            {renderItem?.({ item, index } as never)}
          </section>
        ))}
      </main>
    );
  };

  return {
    FlatList,
    Platform: { OS: 'ios', select: ({ ios }: { ios?: unknown }) => ios },
    Pressable: Box,
    RefreshControl: () => null,
    ScrollView: ({
      ref,
      onScroll,
      style,
      ...props
    }: Omit<ComponentProps<typeof Box>, 'ref'> & {
      ref?: Ref<unknown>;
      onScroll?: (event: object) => void;
      style?: readonly { marginBottom?: number }[];
    }) => {
      scroll.under = style?.at(-1)?.marginBottom;
      useImperativeHandle(ref, () => ({
        scrollTo: ({ y }: { y: number }) => scroll.wentTo.push(y),
        measureInWindow: (tell: (...at: number[]) => void) => tell(0, 0, 375, 812),
      }));
      useEffect(() => {
        if (onScroll != null) scroll.page = onScroll;
      });

      return <Box {...props} />;
    },
    StyleSheet: { create: (styles: unknown) => styles, hairlineWidth: 1, absoluteFill: {} },
    View: Box,
    useWindowDimensions: () => ({ width: scroll.width }),
  };
});
vi.mock('expo-router', () => ({ useRoute: () => ({ key: 'page' }), router: {} }));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0 }),
}));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/ReadOut.tsx', () => ({ useReadOut: () => undefined }));
vi.mock('../../components/Screen.tsx', async () => {
  const { createContext } = await import('react');

  return {
    ScreenScroll: createContext(null),
    useWindowOrigin: () => 0,
    bothRefs: (held: Ref<unknown>) => {
      Object.assign(held as object, {
        current: { scrollTo: ({ y }: { y: number }) => scroll.wentTo.push(y) },
      });
    },
  };
});
vi.mock('../../components/Text.tsx', async () => ({
  TitleCap: (await import('react')).createContext<number | null>(null),
}));
vi.mock('../../components/TodayCover.tsx', () => ({ PHONE_TAB_BAR: 60, tabBarFoot: () => 0 }));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveScreenReaderFocus: () => undefined,
  useScreenReaderOn: () => scroll.reader,
}));
vi.mock('../../components/keyboardWatch.ts', () => ({ putKeysAway: () => undefined }));
vi.mock('../assistant/AssistantState.tsx', () => ({
  AssistantProvider: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('../assistant/assistantModel.ts', () => ({ startOf: () => ({}) }));
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({
  LOOK: {},
  Notice: () => null,
  jewelled: () => ({}),
}));
vi.mock('../events/EventFrame.tsx', () => ({
  EventBar: () => null,
  MoreSheet: () => null,
  useFrameWord: () => (key: string) => key,
}));
vi.mock('../layerHooks.ts', () => ({
  useLayerScroll: (_: unknown, { onScrolled }: { onScrolled: () => void }) => {
    scroll.lands = onScrolled;

    return {
      offset: scroll.offset,
      handlers: {},
      laidOut: () => undefined,
      resized: () => undefined,
    };
  },
}));
vi.mock('../overviewStages/RootBack.tsx', () => ({ RootBack: () => null }));
vi.mock('../overviewStages/useStageBell.tsx', () => ({
  useStageBell: () => ({
    onBell: () => undefined,
    bellRef: { current: null },
    place: null,
    covered: null,
  }),
}));
vi.mock('../overviewStages/StageMarks.tsx', async () => {
  const { View } = await import('react-native');

  return {
    AtFirstLine: View,
    BarWords: View,
    Dots: () => null,
    Mark: () => null,
    Words: View,
    useMarkSize: (size: number) => size,
    useTextScale: () => scroll.scale,
  };
});
vi.mock('../overviewStages/useAssistantWord.ts', () => ({
  useAssistantWord: () => ({ worded: true, widthOf: () => undefined }),
}));
vi.mock('../OfflineBandBox.tsx', () => ({
  useBrokenAtDot: ({ words }: { words: string }) => ({ fitted: true, drawn: words }),
}));
vi.mock('./SeatingRoomBar.tsx', () => ({ TWICE: 2, useResultRoom: () => 0 }));
vi.mock('./SeatingRoomNoPlan.tsx', async () => {
  const { View } = await import('react-native');

  return {
    NoPlanCard: ({ onFirst }: { onFirst: (event: object) => void }) => (
      <View onLayout={onFirst} testID="first" />
    ),
  };
});
vi.mock('./SeatingRoomParts.tsx', () => ({ Segments: () => null, shared: {} }));
vi.mock('./SeatingRoomPicture.tsx', () => ({ RoomPicture: () => null }));
vi.mock('./SeatingRoomPlaces.tsx', async () => {
  const { View } = await import('react-native');
  const { Pressable } = await import('../pressedRow.tsx');

  return {
    AddTableRow: () => null,
    Nobody: () => null,
    PlaceRow: ({ row }: { row: { id: string } }) => <Pressable testID={`seatHere.${row.id}`} />,
    TabEmpty: () => null,
    NoTables: ({ onFirst }: { onFirst: (event: object) => void }) => (
      <View onLayout={onFirst} testID="first" />
    ),
  };
});
vi.mock('./SeatingRoomTop.tsx', () => ({ Summary: () => null, Title: () => null }));
vi.mock('./SeatingRoomTray.tsx', () => ({
  EveryoneSeated: () => null,
  FoldedTray: () => <i data-testid="folded" />,
  FoundRow: () => null,
  Nobody: () => null,
  PartyRow: () => null,
  ResultHeading: () => null,
  TrayHead: () => null,
}));
vi.mock('./useListPlaces.ts', () => ({
  EDGE_FADE: 28,
  TABS_SPACE: 12,
  useListPlaces: () => ({ hold: () => () => undefined, isAway: () => undefined }),
  useOpensAt: () => () => undefined,
}));

const ROOM = 591;
const BAND = 260;
const FADE = 112;
const LEFT = ROOM - BAND - FADE;

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  scroll.offset.current = 0;
  Object.assign(scroll, {
    wentTo: [],
    scale: 1,
    width: 375,
    page: null,
    takes: [],
    focused: null,
    reader: false,
  });
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

const bands = () => [...host.querySelectorAll('[data-testid="demo.seatingRoom.offline"]')];
const lay = (node: Element | null | undefined, height: number, width = 335) => {
  if (node == null) throw new Error('Nothing to lay out.');
  act(() => laidOut.get(node)?.({ nativeEvent: { layout: { width, height } } }));
};
const layRow = (key: string, height: number, width?: number) =>
  lay(host.querySelector(`[data-row="${key}"]`)?.firstElementChild, height, width);
const layFolded = (height: number) =>
  lay(host.querySelector('[data-testid="folded"]')?.parentElement, height);
const scrollTo = (y: number) => {
  scroll.offset.current = y;
  act(() => scroll.lands());
};
/** Where the band is, laid out as it is drawn anew. */
const place = () => {
  const [band, ...more] = bands();
  if (band == null) return 'none';
  if (more.length > 0) return 'twice';
  lay(band, BAND);

  return bands()[0]?.closest('[data-testid="demo.seatingRoom.page"]') == null ? 'stays' : 'moves';
};

function draw(state: StateKey, change: Partial<Floor> = {}, stays = false) {
  const start = startOf(state, 'en');
  const floor = { ...start.floor, ...change };
  act(() =>
    root.render(
      <SpeechProvider language="en">
        <SeatingRoomFrame
          offline={!floor.online && floor.reading === 'ready'}
          named={false}
          onNamed={() => undefined}
          stays={stays}
          onElse={() => undefined}
        >
          <SeatingRoomPhone
            start={start}
            floor={floor}
            act={() => undefined}
            sizes={sizesIn(speechIn('en'), floor.system)}
            stays={stays}
            passes={null}
            named={false}
            onNamed={() => undefined}
            onRoom={() => undefined}
            titleRef={{ current: null }}
            onOpened={() => undefined}
            onNeedsAway={() => undefined}
          />
        </SeatingRoomFrame>
      </SpeechProvider>,
    ),
  );
}

const opens = (state: StateKey, change: Partial<Floor> = {}) => {
  draw(state, change);
  lay(host.querySelector('[data-testid="demo.bandRoom"]'), ROOM);
};
const rows = () =>
  [...host.querySelectorAll<HTMLElement>('[data-row]')].map(({ dataset }) => dataset.row ?? '');
const people = () => rows().filter((key) => key.startsWith('party.'));
const without = (party: string) => {
  const { plan } = startOf('offline', 'en').floor;

  return plan && { ...plan, guests: plan.guests.filter(({ id }) => `party.${id}` !== party) };
};

describe('the offline band over Seating (sc-218616)', () => {
  it('stays while the first row fits over the fade, and is first in the list where it does not', () => {
    opens('offline', { tray: true });
    expect(place()).toBe('stays');
    const words = bands()[0]?.textContent;
    const [first = ''] = people();

    layRow(first, LEFT);
    expect(place()).toBe('stays');
    layRow(first, LEFT + 1);
    expect(place()).toBe('moves');
    expect(bands()[0]?.textContent).toBe(words);
    expect(host.querySelector('main')?.textContent?.startsWith(words ?? 'no words')).toBe(true);

    layRow(first, LEFT);
    expect(place()).toBe('stays');
  });

  it('goes by the card of people without a seat while it is folded', () => {
    opens('offline', { tray: false });
    layFolded(LEFT);
    expect(place()).toBe('stays');
    layFolded(LEFT + 1);

    expect(place()).toBe('moves');
  });

  it('is left alone by any row but the first', () => {
    opens('offline', { tray: true });
    const [first = '', next = ''] = people();
    layRow(first, LEFT);
    layRow(next, LEFT + 200);

    expect(place()).toBe('stays');
  });

  it('works it out again for the row that comes first, though it was laid out before', () => {
    opens('offline', { tray: true });
    const [first = '', next = ''] = people();
    layRow(first, LEFT);
    layRow(next, LEFT + 1);
    expect(place()).toBe('stays');

    draw('offline', { tray: true, plan: without(first) });
    expect(people()[0]).toBe(next);
    expect(place()).toBe('moves');
  });

  it('is not brought back over what is read by the tray or by who comes first in it', () => {
    opens('offline', { tray: false });
    layFolded(LEFT + 1);
    expect(place()).toBe('moves');
    scrollTo(300);

    draw('offline', { tray: true });
    const [first = ''] = people();
    layRow(first, 60);
    expect(place()).toBe('moves');
    draw('offline', { tray: true, plan: without(first) });
    layRow(people()[0] ?? '', 60);
    expect(place()).toBe('moves');
  });

  it('goes by the row that is first now once the list is back at its top', () => {
    opens('offline', { tray: false });
    layFolded(LEFT + 1);
    scrollTo(300);
    draw('offline', { tray: true });
    layRow(people()[0] ?? '', LEFT);
    expect(place()).toBe('moves');

    scrollTo(1);
    expect(place()).toBe('moves');
    scrollTo(0);
    expect(place()).toBe('stays');
  });

  it('goes by the folded card again as the card is folded at the top', () => {
    opens('offline', { tray: true });
    layRow(people()[0] ?? '', LEFT + 1);
    expect(place()).toBe('moves');

    draw('offline', { tray: false });
    layFolded(LEFT);
    expect(place()).toBe('stays');
  });

  it.each([
    ['another text size', () => Object.assign(scroll, { scale: 2 }), undefined],
    ['a turn', () => Object.assign(scroll, { width: 667 }), 627],
  ])('works it out again after %s', (_, changes, width) => {
    opens('offline', { tray: false });
    layFolded(LEFT + 1);
    scrollTo(300);
    draw('offline', { tray: true });
    const [first = ''] = people();
    layRow(first, LEFT);
    expect(place()).toBe('moves');

    changes();
    draw('offline', { tray: true });
    layRow(first, LEFT, width);
    expect(place()).toBe('stays');
  });

  it.each([
    ['there is no plan', 'start-offline', {}],
    ['the plan has no table', 'offline', { plan: startOf('empty', 'en').floor.plan }],
  ] as const)('goes by what can be done first where %s', (_, state, change) => {
    opens(state, { ...change, tray: false });
    const first = () => host.querySelector('[data-testid="first"]');
    lay(first(), LEFT);
    expect(place()).toBe('stays');
    lay(first(), LEFT + 1);

    expect(place()).toBe('moves');
  });

  it('leaves the folded card out of it where the plan has no table to seat anybody at', () => {
    opens('offline', { plan: startOf('empty', 'en').floor.plan, tray: false });
    lay(host.querySelector('[data-testid="first"]'), LEFT);
    layFolded(LEFT + 200);

    expect(place()).toBe('stays');
  });

  it('is gone once online, and what was read stays where it was', () => {
    opens('offline', { tray: false });
    layFolded(LEFT + 1);
    expect(place()).toBe('moves');
    scroll.offset.current = 400;
    draw('offline', { tray: false, online: true });

    expect(place()).toBe('none');
    expect(scroll.wentTo).toEqual([400 - BAND]);
  });

  it('is gone once online where there is no plan, and the card stays where it was', () => {
    opens('start-offline');
    lay(host.querySelector('[data-testid="first"]'), LEFT + 1);
    expect(place()).toBe('moves');
    scroll.page?.({ nativeEvent: { contentOffset: { y: 400 } } });
    draw('start-offline', { online: true });

    expect(place()).toBe('none');
    expect(scroll.wentTo).toEqual([400 - BAND]);
  });
});

describe('the foot of Seating (sc-190505)', () => {
  const FADE_AT = 740;
  const takes = (pageY: number) => scroll.takes.some((asks) => asks({ nativeEvent: { pageY } }));

  beforeEach(() => {
    Object.assign(HTMLElement.prototype, {
      measureInWindow(this: HTMLElement, tell: (...at: number[]) => void) {
        tell(0, this.dataset.pointers === 'none' ? FADE_AT : 0, 375, FADE);
      },
    });
  });
  afterEach(() => void Reflect.deleteProperty(HTMLElement.prototype, 'measureInWindow'));

  it.each(['plan', 'start'] as const)('takes a touch from its fade down: %s', (state) => {
    draw(state);

    expect([takes(FADE_AT - 1), takes(FADE_AT)]).toEqual([false, true]);
  });

  it.each(['plan', 'start'] as const)('ends over it for a screen reader: %s', (state) => {
    scroll.reader = true;
    draw(state);

    expect(scroll.under).toBe(FADE);
  });

  describe('while a prompt stays under the list', () => {
    const fades = () => [...host.querySelectorAll<HTMLElement>('[data-pointers="none"]')];
    /** A table's button that shows this much of itself over the fade. */
    const seatsAt = (shows: number, tall: number) => {
      const button = host.querySelector<HTMLElement>('[data-testid^="seatHere."]');
      if (button == null) throw new Error('No table is drawn.');
      Object.assign(button, {
        measureInWindow: (tell: (...at: number[]) => void) => tell(0, FADE_AT - shows, 200, tall),
      });

      return button;
    };
    /** A tap just over the fade, on that button. */
    const taken = (shows: number, tall: number) => {
      const button = seatsAt(shows, tall);

      return scroll.takes.some((asks) =>
        asks({ nativeEvent: { pageY: FADE_AT - 1 }, target: button, currentTarget: host }),
      );
    };

    it('has one fade, the short one over the prompt, and takes a touch from there down', () => {
      draw('picked', {}, true);

      expect(fades().map(({ style }) => style.height)).toEqual(['28px']);
      expect([takes(FADE_AT - 1), takes(FADE_AT)]).toEqual([false, true]);
    });

    it.each([
      ['taller', 60, 43, 44],
      ['shorter', 36, 35, 36],
    ])(
      'seats at a table by a %s button once enough of it shows',
      (_which, tall, little, enough) => {
        draw('picked', {}, true);

        expect([taken(little, tall), taken(enough, tall)]).toEqual([true, false]);
      },
    );

    it('brings a table’s button over that fade when a keyboard goes to it', () => {
      vi.useFakeTimers();
      draw('picked', {}, true);
      scroll.wentTo = [];
      scroll.focused?.({ target: seatsAt(20, 60) });
      vi.advanceTimersByTime(400);
      vi.useRealTimers();

      expect(scroll.wentTo).toEqual([60 - 20 + 8]);
    });

    it('ends over that fade for a screen reader', () => {
      scroll.reader = true;
      draw('picked', {}, true);

      expect(scroll.under).toBe(28);
    });
  });
});
