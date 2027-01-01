// @vitest-environment jsdom
import { type ComponentProps, type ReactNode, type Ref, act, useEffect } from 'react';
import type { ViewInstance } from 'react-native';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LANGUAGES, type Language } from '../addingGuests/addingGuestsWords.ts';
import { heardInOrder, shell } from '../addingGuests/drawnForTests.tsx';
import { eventNamed } from '../overviewStages/eventNamed.ts';
import { keepVisit, kept, visitNow } from '../overviewStages/overviewStagesVisit.ts';
import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { type Dismissing, GuestListPage } from './GuestListScreen.tsx';
import {
  type Choice,
  type Layout,
  type StateKey,
  sectionsOf,
  startOf,
  viewOf,
} from './guestListRules.ts';
import { SORTED } from './guestListSample.ts';
import { listWords } from './guestListWords.ts';
import { longListAt } from './longList.ts';
import type { Lands } from './useLanding.ts';

const FRAME = 640;
const ROW = 66;
const FADE = 112;
const ROW_AT = 500;
const NOTICE_AT = 900;
const BAND_TALL = 290;
const PINNED_TALL = 56;
const FADE_ID = 'fade';

/** How tall the views say they are, by name; other rows are as tall as `row`, and the rest as the list's own frame. */
const laid = vi.hoisted(() => ({
  tall: {} as Record<string, number>,
  /** How far down what holds them they stand, by name; the rest are at its top. */
  down: {} as Record<string, number>,
  frame: 0,
  row: 0,
  wide: 0,
  movedTo: null as number | null,
  keys: null as number | null,
  system: 'ios',
  fieldAt: 0,
  ends: 60,
  origin: 0,
  reader: false,
  takesPress: null as ((at: object) => boolean) | null,
  took: [] as ((at: object) => boolean)[],
  /** The last rows are drawn as well as the first, which a list always keeps. */
  atEnd: false,
  /** What a scroll tells whoever follows it, on an iPad. */
  follows: new Set<(moved: { value: number }) => void>(),
}));
const drawn = vi.hoisted(() => () => import('../addingGuests/drawnForTests.tsx'));
const measured = vi.hoisted(() => async () => {
  const { isValidElement, useEffect } = await import('react');
  const { Drawn } = await drawn();
  const guestIn = (children: ReactNode) =>
    isValidElement<{ row?: { guest: { id: string } } }>(children)
      ? children.props.row?.guest.id
      : undefined;

  return function Laid({
    onLayout,
    onStartShouldSetResponderCapture: takes,
    ...props
  }: ComponentProps<typeof Drawn> & {
    onStartShouldSetResponderCapture?: (at: object) => boolean;
  }) {
    const guest = guestIn(props.children);
    const other = guest == null ? laid.frame : laid.row;
    const height = laid.tall[props.testID ?? guest ?? ''] ?? other;
    const width = laid.wide;
    const y = laid.down[props.testID ?? ''] ?? 0;
    useEffect(() => {
      onLayout?.({ nativeEvent: { layout: { width, height, x: 0, y } } } as never);
      // The handler is new on every draw, and only another size is news.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [width, height, y]);

    // The one around the whole list only counts a tap, and takes none.
    if (takes == null || props.testID === 'demo.guestList.behind') return <Drawn {...props} />;
    laid.takesPress = takes;
    laid.took.push(takes);

    return (
      <div data-takes>
        <Drawn {...props} />
      </div>
    );
  };
});

vi.mock('react-native', async () => {
  const { useImperativeHandle } = await import('react');
  const { REACT_NATIVE } = await drawn();
  const Laid = await measured();
  const List = ({
    ref,
    onScroll,
    contentOffset,
    ...list
  }: ComponentProps<typeof REACT_NATIVE.FlatList> & {
    ref?: Ref<object>;
    onScroll?: () => void;
    contentOffset?: { y: number };
  }) => {
    useImperativeHandle(ref, () => ({
      scrollToOffset: ({ offset }: { offset: number }) => (laid.movedTo = offset),
    }));

    return (
      <div data-testid="list" data-opens={contentOffset?.y} onScroll={onScroll}>
        <REACT_NATIVE.FlatList {...list} />
        {laid.atEnd &&
          list.data
            .slice(-3)
            .map((item, index) => <div key={index}>{list.renderItem({ item, index })}</div>)}
      </div>
    );
  };

  return {
    ...REACT_NATIVE,
    Animated: {
      ...REACT_NATIVE.Animated,
      Value: class {
        interpolate = () => undefined;
        setValue = () => undefined;
        removeListener = () => undefined;
        addListener = (heard: (moved: { value: number }) => void) => {
          laid.follows.add(heard);
        };
      },
      FlatList: List,
      View: Laid,
      event: (_mapping: unknown, { listener }: { listener: (event: unknown) => void }) => listener,
    },
    FlatList: List,
    Platform: {
      get OS() {
        return laid.system;
      },
    },
    View: Laid,
  };
});
vi.mock('react-native-safe-area-context', async () => (await drawn()).SAFE_AREA);
vi.mock('react-native-svg', () => ({
  default: ({ height }: { height: number }) => <i data-picture={height} />,
  Circle: () => null,
  G: () => null,
  Path: () => null,
  Rect: () => null,
}));
vi.mock('expo-router', async () => ({ ...(await drawn()).ROUTER, useNavigation: () => ({}) }));
vi.mock('../../offline.ts', () => ({ usePullToRefresh: () => ({}) }));
vi.mock('../../components/Field.tsx', async () => (await drawn()).FIELD);
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/ReadOut.tsx', async () => (await drawn()).READ_OUT);
vi.mock('../../components/Refreshing.tsx', () => ({
  Refreshing: ({ words }: { words: string }) => <p>{words}</p>,
}));
vi.mock('../../components/Screen.tsx', async () => ({
  ...(await drawn()).SCREEN,
  useWindowOrigin: () => laid.origin,
}));
vi.mock('../../components/SummaryOverlays.tsx', () => ({
  AnchoredMenu: () => null,
  anchorUnder: () => null,
  useAnchorFollowsTurn: () => undefined,
}));
vi.mock('../../components/SummaryRows.tsx', () => ({ TextAction: () => null }));
vi.mock('../../components/Text.tsx', async () => {
  const { createContext } = await import('react');

  return { Text: (await drawn()).Drawn, TitleCap: createContext(null) };
});
vi.mock('../../components/Title.tsx', async () => ({
  CappedWholeWords: (await drawn()).Drawn,
  WholeWords: ({ children }: { children: ReactNode }) => <p data-whole>{children}</p>,
  useWholeWords: () => ({ measure: null, drawnAtStart: true }),
}));
vi.mock('../../components/focusedField.ts', () => ({ useFocusedFieldWatch: () => undefined }));
vi.mock('../../components/keyboardWatch.ts', () => ({
  keyboardTopNow: () => laid.keys,
  putKeysAway: () => undefined,
  useKeyboardTopAhead: () => laid.keys,
  useKeysUp: () => false,
  useWindowKeysCover: () => 0,
  watchKeyboardTop: () => () => undefined,
}));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveScreenReaderFocus: vi.fn(),
  useScreenReaderOn: () => laid.reader,
}));
vi.mock('../../components/settingsShell.ts', async () => (await drawn()).SHELL);
vi.mock('../makeLiveQuestion/MakeLiveQuestion.tsx', () => ({ MakeLiveQuestion: () => null }));
vi.mock('../overviewStages/StageMarks.tsx', async () => ({
  ...(await drawn()).MARKS,
  Words: await measured(),
}));
vi.mock('./GuestListGuest.tsx', () => ({ GuestStandIn: () => null }));
vi.mock('../layerHooks.ts', () => ({
  hiddenBehind: (covered: boolean) => ({ accessibilityElementsHidden: covered }),
}));
vi.mock('./GuestListFrame.tsx', async () => {
  const { UnderBand, useBandFitted } = await import('../BandPlace.tsx');
  const { PhoneFoot, TabFade } = await import('../phoneFoot.tsx');
  const Band = () => {
    const onFitted = useBandFitted();
    useEffect(() => onFitted(BAND_TALL), [onFitted]);

    return <b data-testid="band" />;
  };

  return {
    phoneFoot: () => 0,
    sideOf: () => 0,
    GuestListFrame: ({
      layout,
      offlineAsOf,
      children,
    }: {
      layout: Layout;
      offlineAsOf: string | null;
      children: ReactNode;
    }) => (
      <PhoneFoot tall={layout === 'phone' ? FADE : null}>
        <UnderBand band={offlineAsOf == null ? null : <Band />} covered={false}>
          {children}
        </UnderBand>
        <TabFade testID={FADE_ID} />
      </PhoneFoot>
    ),
  };
});

const LINE = 'demo.guestList.event';
const KEPT = 'demo.guestList.kept';
const PINNED = 'demo.guestList.pinned';
const HEADING = 'demo.guestList.pinned.heading';
const WEDDING = longListAt('planning', 'manager').told.event;
const LARGEST = 3.571;
const FIRST = {
  name: SORTED[0]?.name ?? null,
  section: sectionsOf(viewOf(SORTED, 'all', ''))?.[0]?.rows[0]?.guest.name ?? null,
};
const TITLED = ['phone', 'portrait'] as const;

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  shell.textScale = 1;
  vi.mocked(moveScreenReaderFocus).mockClear();
  Object.assign(HTMLElement.prototype, {
    measureInWindow(this: HTMLElement, measured: (...at: number[]) => void) {
      if (this instanceof HTMLInputElement) {
        measured(0, laid.fieldAt, 300, 48);

        return;
      }
      if (this.dataset.testid === FADE_ID) {
        measured(0, laid.origin + laid.ends - FADE, 375, FADE);

        return;
      }
      const row = this.dataset.testid?.startsWith('demo.guestList.row.') === true;
      measured(0, row ? ROW_AT : laid.origin, 375, row ? 60 : laid.ends);
    },
    isFocused(this: HTMLElement) {
      return document.activeElement === this;
    },
  });
  Object.assign(laid, {
    movedTo: null,
    keys: null,
    system: 'ios',
    down: {},
    fieldAt: 0,
    ends: 60,
    origin: 0,
    reader: false,
    takesPress: null,
    took: [],
    atEnd: false,
    follows: new Set(),
    frame: FRAME,
    row: ROW,
    wide: 375,
    tall: { [LINE]: 18, [PINNED]: 56 },
  });
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const draw = (
  state: StateKey,
  layout: Layout,
  language: Language = 'en',
  at: string | null = null,
  notices: ComponentProps<typeof GuestListPage>['within']['notices'] = null,
  guests: typeof SORTED | null = null,
  choice: Choice | null = null,
  contactsNote?: string,
) => {
  const start = startOf(state, layout);
  shell.layout = layout;
  act(() =>
    root.render(
      <GuestListPage
        within={{
          start: { ...start, at: at ?? start.at, choice: choice ?? start.choice },
          guests: guests ?? (start.empty ? [] : SORTED),
          ways: {},
          contactsNote,
          language,
          notices,
        }}
      />,
    ),
  );
};
/** Stands far down the list's head, and asks to be brought up. */
function Notice({ lands }: { lands: Lands }) {
  useEffect(() => {
    const stands = {
      measureInWindow: (then: (...at: number[]) => void) => then(0, NOTICE_AT, 300, 90),
    } as ViewInstance;

    return lands({ notice: { current: stands }, through: { current: stands } }, () => undefined);
  }, [lands]);

  return null;
}
const all = (testID: string) => [
  ...host.querySelectorAll<HTMLElement>(`[data-testid="${testID}"]`),
];
const says = (testID: string) => all(testID).map((one) => one.textContent);
/** Scrolls the list in front: beside an open guest the whole list stays drawn behind, ahead of it here. */
const scrolledTo = (y: number) =>
  act(() => {
    const scroll = Object.assign(new Event('scroll'), { contentOffset: { y } });
    all('list').at(-1)?.dispatchEvent(scroll);
  });
describe('the event a guest list is about (sc-190518)', () => {
  it.each(LANGUAGES.flatMap((language) => TITLED.map((layout) => [language, layout] as const)))(
    'is named by its full name and first day, and heard after the title, %s on %s',
    (language, layout) => {
      draw('top', layout, language);

      expect(says(LINE)).toEqual([eventNamed(WEDDING, language)]);
      expect(heardInOrder(host)).toEqual([
        listWords(language).WORDS.title,
        eventNamed(WEDDING, language),
      ]);
    },
  );

  it.each(
    (['draft', 'offline', 'empty', 'loading', 'refreshing', 'readFailed'] as const).flatMap(
      (state) => TITLED.map((layout) => [state, layout] as const),
    ),
  )('is named where the list is %s, on %s', (state, layout) => {
    draw(state, layout);

    expect(says(LINE)).toHaveLength(1);
    expect(heardInOrder(host).slice(0, 2)).toEqual(['Guests', says(LINE)[0]]);
  });

  it('is left to the sidebar on an iPad on its side, beside a guest too', () => {
    for (const scale of [1, LARGEST])
      for (const state of ['top', 'guest', 'empty', 'loading', 'readFailed'] as const) {
        shell.textScale = scale;
        draw(state, 'landscape');
        expect([...says(LINE), ...says(KEPT)]).toEqual([]);
      }
  });
});

describe('the event once the guest list has moved on (sc-190518)', () => {
  it('stays over the group, the search and the filter on a phone, and is heard once', () => {
    draw('top', 'phone');
    expect([all(KEPT), all(PINNED)]).toEqual([[], []]);
    scrolledTo(FRAME - 2 - 18);

    expect(says(KEPT)).toEqual(says(LINE));
    expect(all(KEPT)[0]?.dataset.unheard).toBe('true');
    expect(all(PINNED)).toHaveLength(1);
    scrolledTo(0);
    expect([all(KEPT), all(PINNED)]).toEqual([[], []]);
  });

  it('leaves a phone’s list clear to its top while a screen reader is on, and comes back after', () => {
    const NOTICE = () => <p data-testid="notice" />;
    draw('top', 'phone', 'en', null, NOTICE);
    scrolledTo(200);
    expect(says(KEPT)).toEqual(says(LINE));
    laid.reader = true;
    draw('top', 'phone', 'en', null, NOTICE);
    expect([all(KEPT), says(LINE).length]).toEqual([[], 1]);
    scrolledTo(FRAME);
    expect([all(KEPT), all(PINNED).length]).toEqual([[], 1]);
    laid.reader = false;
    draw('top', 'phone', 'en', null, NOTICE);

    expect(says(KEPT)).toEqual(says(LINE));
  });

  it.each([1, LARGEST])('stays on an upright iPad, and is heard once, text ×%d', (scale) => {
    shell.textScale = scale;
    laid.frame = 1000;
    draw('top', 'portrait');

    expect(says(KEPT)).toEqual(says(LINE));
    expect(all(KEPT)[0]?.dataset.unheard).toBe('true');
  });

  it.each([
    ['phone', 1, 2 + 18 + 56],
    ['portrait', 1, 2 + 18 + 66 + 44],
    ['portrait', LARGEST, 8 + 18 + 56],
  ] as const)('has the row a list opens at under it, on %s, text ×%d', (layout, scale, covered) => {
    shell.textScale = scale;
    laid.frame = 1000;
    draw('top', layout, 'en', layout === 'phone' ? FIRST.section : FIRST.name);
    act(() => vi.advanceTimersByTime(100));

    expect(laid.movedTo).toBe(ROW_AT - covered);
  });

  it.each([
    ['phone', 1, 2 + 18],
    ['portrait', 1, 2 + 18 + 66],
    ['portrait', LARGEST, 8 + 18 + 56],
  ] as const)(
    'has the notice a list lands at under it, on %s, text ×%d',
    (layout, scale, covered) => {
      shell.textScale = scale;
      laid.frame = 1000;
      draw('top', layout, 'en', null, (lands) => <Notice lands={lands} />);
      act(() => vi.advanceTimersByTime(400));

      expect(laid.movedTo).toBe(NOTICE_AT - 8 - covered);
    },
  );

  it('has the section the list stands in under it after a jump past every heading', () => {
    draw('top', 'phone');
    laid.atEnd = true;
    scrolledTo(FRAME);
    expect(says(HEADING)[0]).toContain('Coming');

    scrolledTo(1_000_000);
    expect(says(HEADING)[0]).toContain('Not yet invited');
  });

  it('goes with the title on a phone where the first closed row, as tall as it is, would reach the fade', () => {
    shell.textScale = LARGEST;
    laid.tall = { [LINE]: 189, [PINNED]: 145 };
    laid.row = 296;
    const leaves = 2 + 189 + 145 + 296 + FADE;
    laid.frame = leaves;
    draw('top', 'phone');
    scrolledTo(leaves);
    expect(says(KEPT)).toEqual(says(LINE));

    laid.frame = leaves - 1;
    draw('top', 'phone');
    scrolledTo(leaves);
    expect(all(KEPT)).toEqual([]);
    expect(all(PINNED)[0]?.dataset.unseen).toBe('false');
  });

  it.each([
    ['portrait', 1, 2 + 18 + 66 + 44],
    ['portrait', LARGEST, 8 + 18 + 56],
  ] as const)(
    'goes with the title on a short upright iPad where that row would not be whole, %s, text ×%d',
    (layout, scale, covered) => {
      shell.textScale = scale;
      laid.row = 296;
      laid.frame = covered + 296;
      draw('top', layout);
      expect(says(KEPT)).toEqual(says(LINE));

      laid.frame -= 1;
      draw('top', layout);
      expect(all(KEPT)).toEqual([]);
      expect(says(LINE)).toHaveLength(1);
    },
  );

  it.each([
    ['phone', 'scrolled', 2 + 18 + 56 + FADE],
    ['portrait', 'view', 2 + 18 + 66 + 44],
  ] as const)('is not sent away by an open row standing first, on %s', (layout, state, covered) => {
    const open = SORTED.find((one) => one.name === startOf(state, layout).opened[0]);
    if (open == null) throw new Error('nobody is open');
    laid.tall[open.id] = 500;
    laid.frame = covered + ROW;
    draw(state, layout, 'en', null, null, [open, ...SORTED.filter((one) => one !== open)]);
    scrolledTo(FRAME);

    expect(all(`demo.guestList.fold.${open.id}`)[0]?.dataset.expanded).toBe('true');
    expect(says(KEPT)).toEqual(says(LINE));
  });

  it.each([
    ['phone', 2 + 18 + 56 + FADE],
    ['portrait', 2 + 18 + 66 + 44],
  ] as const)(
    'is weighed against a closed row where Held has every row open, on %s',
    (layout, covered) => {
      const holds = (left: number) => {
        laid.frame = covered + left;
        draw('held', layout);
        scrolledTo(FRAME);

        return says(KEPT).length === 1;
      };
      laid.row = 500;

      expect(holds(120)).toBe(true);
      const folds = [
        ...host.querySelectorAll<HTMLElement>('[data-testid^="demo.guestList.fold."]'),
      ];
      expect(folds.length).toBeGreaterThan(0);
      expect(folds.every((fold) => fold.dataset.expanded === 'true')).toBe(true);
      expect(holds(40)).toBe(false);
    },
  );

  it.each([
    ['phone', 2 + 18 + 56 + FADE],
    ['portrait', 2 + 18 + 66 + 44],
  ] as const)(
    'is chosen again from the new heights with the page open, as it turns and as the text changes, on %s',
    (layout, covered) => {
      const holds = () => says(KEPT).length === 1;
      laid.frame = covered + 200;
      draw('top', layout);
      scrolledTo(FRAME);
      expect(holds()).toBe(true);

      Object.assign(laid, { wide: 320, row: 201 });
      draw('top', layout);
      expect(holds()).toBe(false);

      Object.assign(laid, { wide: 375, row: 200 });
      draw('top', layout);
      expect(holds()).toBe(true);

      shell.textScale = 1.2;
      laid.row = 201;
      draw('top', layout);
      expect(holds()).toBe(false);
    },
  );
});

describe('what the bar over the list offers a keyboard (sc-190522)', () => {
  const stops = (names: readonly string[]) =>
    names.map((name) => all(`${PINNED}.${name}`).map((one) => one.dataset.focusable));

  it.each([
    ['phone', ['search', 'filter', 'add'], () => scrolledTo(FRAME)],
    [
      'portrait',
      ['search', 'filter'],
      () => act(() => laid.follows.forEach((heard) => heard({ value: 5000 }))),
    ],
  ] as const)('is nothing until the bar shows, on %s at larger text', (layout, names, scrolls) => {
    shell.textScale = LARGEST;
    draw('top', layout);
    expect(all(PINNED)[0]?.dataset.unseen).toBe('true');
    expect(stops(names)).toEqual(names.map(() => ['false']));

    scrolls();
    expect(all(PINNED)[0]?.dataset.unseen).toBe('false');
    expect(stops(names)).toEqual(names.map(() => ['true']));
  });
});

const types = (typed: string) => {
  const field = [...host.querySelectorAll<HTMLInputElement>('input')].at(-1);
  if (field == null) throw new Error('no field to type in');
  act(() => field.focus());
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, typed);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
};

describe('a row under the tab bar of a phone (sc-190518)', () => {
  const takes = (pageY: number) => laid.takesPress?.({ nativeEvent: { pageY } });

  beforeEach(() => {
    laid.ends = FRAME;
  });

  it('leaves the list itself to scroll, and takes the press of every row and of the head', () => {
    draw('noReply', 'phone');
    const under = (one: Element | undefined) => one?.closest('[data-takes]') != null;
    const rows = [...host.querySelectorAll('[data-testid^="demo.guestList.guest."]')];

    expect(rows.length).toBeGreaterThan(2);
    expect(rows.every(under)).toBe(true);
    expect(all('demo.guestList.reminder').every(under)).toBe(true);
    expect(all('list').some(under)).toBe(false);
  });

  it('is not pressed from where the fade begins, and is above it', () => {
    draw('noReply', 'phone');

    expect([takes(FRAME - 113), takes(FRAME - 112), takes(FRAME - 1)]).toEqual([false, true, true]);
  });

  it('is not pressed from the same place on Android, which measures from under the status bar', () => {
    laid.origin = -24;
    draw('noReply', 'phone');

    expect([takes(FRAME - 113), takes(FRAME - 112)]).toEqual([false, true]);
  });

  it('is still opened by a screen reader, which presses the middle of the row', () => {
    laid.reader = true;
    draw('noReply', 'phone');

    expect(takes(FRAME - 1)).toBe(false);
  });

  it('is pressed to the foot of the list beside a guest on an iPad, which has no tab bar', () => {
    draw('guest', 'landscape');

    expect(takes(FRAME - 1)).toBe(false);
  });
});

describe('a list with nobody on it yet, under a phone’s tab bar (sc-217228)', () => {
  const takes = (pageY: number) => laid.takesPress?.({ nativeEvent: { pageY } });
  const WAYS = ['add', 'contacts', 'paste'].map((way) => `demo.guestList.empty.${way}`);
  const NOTICE = () => <p data-testid="notice" />;
  const pictures = () =>
    [...host.querySelectorAll<HTMLElement>('[data-picture]')].map((one) => one.dataset.picture);

  beforeEach(() => {
    laid.ends = FRAME;
  });

  it.each([
    ['with a notice', NOTICE],
    ['without', null],
  ])('scrolls from there, and nothing in it is pressed, %s', (_name, notices) => {
    draw('empty', 'phone', 'en', null, notices);
    const under = (testID: string) => all(testID).map((one) => one.closest('[data-takes]') != null);

    expect(WAYS.map(under)).toEqual([[true], [true], [true]]);
    expect(under('demo.guestList.plus')).toEqual([true]);
    if (notices != null) expect(under('notice')).toEqual([true]);
    expect(under('list')).toEqual([false]);
    expect([takes(FRAME - 113), takes(FRAME - 112), takes(FRAME - 1)]).toEqual([false, true, true]);
    laid.reader = true;
    draw('empty', 'phone', 'en', null, notices);
    expect(takes(FRAME - 1)).toBe(false);
  });

  describe.each(['phone', 'portrait', 'landscape'] as const)('at any event, on %s', (layout) => {
    const NOBODY = 'demo.guestList.empty';

    it.each([
      ['a live event', 'top', 1],
      ['a draft', 'draft', 1],
      ['an event on its day', 'day', 1],
      ['a reader who may not add', 'view', 0],
    ] as const)('invites the first guests of %s', (_name, state, ways) => {
      draw(state, layout, 'en', null, null, []);

      expect([NOBODY, ...WAYS].map((one) => all(one).length)).toEqual([1, ways, ways, ways]);
    });

    it.each([
      ['draft', ['draft', 'makeLive']],
      ['day', ['checkIn', 'checkInStops']],
      ['top', []],
    ] as const)('has over it what the list has there, and nothing else: %s', (state, stands) => {
      const STEPS = ['draft', 'makeLive', 'checkIn', 'checkInStops'];
      draw(state, layout, 'en', null, null, []);

      const steps = STEPS.filter((step) => all(`demo.guestList.${step}`).length === 1);
      expect(steps).toEqual(stands);
      const [card] = all(NOBODY);
      for (const step of steps) {
        const [one] = all(`demo.guestList.${step}`);
        expect(card && one?.compareDocumentPosition(card)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      }
    });

    it('says what it is given of contacts in place of its own note', () => {
      const NOTE = 'demo.guestList.empty.note';
      draw('empty', layout);
      expect(says(NOTE)).toEqual([listWords('en').WORDS.emptyNote]);
      draw('empty', layout, 'en', null, null, null, null, 'Reads them all.');
      expect(says(NOTE)).toEqual(['Reads them all.']);
    });

    it('is not shown for a search or a filter that finds none of its guests', () => {
      draw('noMatchBoth', layout);

      expect(all(NOBODY)).toEqual([]);
    });
  });

  it('is pressed to its foot on an iPad, which has no tab bar', () => {
    for (const layout of ['portrait', 'landscape'] as const) {
      draw('empty', layout);
      expect(takes(FRAME - 1)).toBe(false);
    }
  });

  it.each(TITLED)('is measured afresh once it has somebody, on a short %s', (layout) => {
    laid.frame = 120;
    draw('empty', layout);
    draw('empty', layout, 'en', null, null, SORTED);
    scrolledTo(120);

    expect([says(LINE).length, all(KEPT)]).toEqual([1, []]);
  });

  it.each(['draft', 'day'] as const)('has the smaller picture on a phone at a %s too', (state) => {
    draw(state, 'phone', 'en', null, null, []);

    expect(pictures()).toEqual(['52']);
  });

  it('has a smaller picture on a phone while a notice stands over it, and its own again after', () => {
    draw('empty', 'phone', 'en', null, NOTICE);
    expect(pictures()).toEqual(['52']);
    draw('empty', 'phone');
    expect(pictures()).toEqual(['89']);
    draw('empty', 'portrait', 'en', null, NOTICE);
    expect(pictures()).toEqual(['105']);
  });

  it.each(LANGUAGES)(
    'breaks no word of its sentence at the largest text, nor leaves its full stop alone, in %s',
    (language) => {
      const { emptyLine } = listWords(language).WORDS;
      const whole = () => [...host.querySelectorAll('[data-whole]')].map((one) => one.textContent);
      draw('empty', 'phone', language);
      expect([host.textContent?.includes(emptyLine), whole()]).toEqual([true, []]);
      shell.textScale = LARGEST;
      draw('empty', 'phone', language);

      expect(whole()).toEqual([emptyLine]);
    },
  );
});

describe('a notice dismissed over a guest list (sc-217228)', () => {
  let list: Dismissing | null = null;
  const NOTICE = (_lands: unknown, _shows: unknown, dismissing: Dismissing) => {
    list = dismissing;

    return <p data-testid="notice" />;
  };

  it.each(
    (['top', 'empty', 'noMatch'] as const).flatMap((state) =>
      (
        [
          ['phone', 1],
          ['portrait', 1],
          ['landscape', 1],
          ['portrait', LARGEST],
        ] as const
      ).map(([layout, scale]) => [state, layout, scale] as const),
    ),
  )(
    'has the rest of a repeated tap reach nothing on it: %s, %s, text ×%d',
    (state, layout, scale) => {
      shell.textScale = scale;
      laid.ends = FRAME;
      draw(state, layout, 'en', null, NOTICE);
      const rows = [
        ...host.querySelectorAll('[data-testid^="demo.guestList.guest."]'),
        ...host.querySelectorAll('[data-testid^="demo.guestList.empty."]'),
        ...all('demo.guestList.noMatch'),
        ...all('notice'),
      ];
      const press = { nativeEvent: { pageY: 1 } };

      expect(rows.length).toBeGreaterThan(1);
      for (const row of rows) expect(row.closest('[data-takes]')).not.toBeNull();
      expect(laid.took.map((takes) => takes(press))).not.toContain(true);
      act(() => list?.onMoved());
      expect(laid.took.map((takes) => takes(press))).not.toContain(false);
      vi.advanceTimersByTime(500);
      expect(laid.took.map((takes) => takes(press))).not.toContain(true);
    },
  );

  it('has its heading to go to once the last has gone', () => {
    draw('top', 'phone', 'en', null, NOTICE);
    act(() => list?.toHeading());
    expect(moveScreenReaderFocus).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(200));

    expect(vi.mocked(moveScreenReaderFocus).mock.lastCall?.[0]).toHaveProperty(
      'textContent',
      'Guests',
    );
  });
});

describe('typing in Find a guest with the keyboard up (sc-190518)', () => {
  it.each([
    ['top', 'portrait'],
    ['top', 'landscape'],
    ['guest', 'landscape'],
  ] as const)(
    'takes the matches to their top from deep in a list the field stands over, %s on %s',
    (state, layout) => {
      Object.assign(laid, { keys: 830, fieldAt: 100 });
      draw(state, layout);
      scrolledTo(5000);
      laid.movedTo = null;
      types('a');

      expect(laid.movedTo).toBe(0);
    },
  );

  it.each([
    ['phone', 1],
    ['portrait', LARGEST],
  ] as const)(
    'keeps a field that scrolls with the list above it, %s, text ×%d',
    (layout, scale) => {
      shell.textScale = scale;
      Object.assign(laid, { keys: 830, fieldAt: 700 });
      draw('top', layout);
      scrolledTo(100);
      laid.movedTo = null;
      types('a');

      expect(laid.movedTo).toBe(100 + 700 + 48 + 8 - 830);
    },
  );
});

describe('a search with the keyboard over its matches (sc-190518)', () => {
  const TALL = 796;
  const KEYS = 398;
  const HEAD = 526;
  const ENDS = 8 + HEAD + ROW;
  const SEARCH = 'demo.guestList.room.search';
  const NAMES = 'demo.guestList.room.names';
  const [match] = SORTED;
  if (match == null) throw new Error('nobody to find');
  const footOf = (testID: string) => Number(all(testID)[0]?.dataset.foot);
  const finds = (typed: string) => {
    act(() => host.querySelector<HTMLInputElement>('input')?.focus());
    if (typed !== '') types(typed);
  };

  beforeEach(() => {
    Object.assign(laid, { keys: TALL - KEYS, ends: TALL, frame: HEAD });
  });

  it('rests an iPad’s table with its matches over the keys, drawn there and with room to stay', () => {
    laid.down = { [SEARCH]: 240, [NAMES]: 340 };
    draw('top', 'portrait');
    finds(match.name);
    const rests = 240 - 2 - 18;

    expect([laid.movedTo, Number(all('list')[0]?.dataset.opens)]).toEqual([rests, rests]);
    expect(ENDS - rests).toBeLessThanOrEqual(TALL - KEYS);
    expect(ENDS + footOf('demo.guestList.table') - TALL).toBe(rests);
  });

  it.each([
    ['ios', KEYS],
    ['android', 0],
  ])(
    'rests the rows at larger text there too, with room to stay, on %s, whose list adds %d of the keys itself',
    (system, added) => {
      shell.textScale = LARGEST;
      laid.system = system;
      laid.down = { [SEARCH]: 380 };
      laid.tall[SEARCH] = 60;
      draw('top', 'portrait');
      finds('');
      expect(laid.movedTo).toBe(8 + 380 + 60 + 8 - (TALL - KEYS));

      finds(match.name);
      const rests = 8 + 380 + 60 - (8 + 18 + 56) - 1;
      expect(laid.movedTo).toBe(rests);
      expect(ENDS - rests).toBeLessThanOrEqual(TALL - KEYS);
      expect(ENDS + footOf('demo.guestList.rows') + added - TALL).toBe(rests);
    },
  );
});

describe('the offline band over a list that is narrowed (sc-190518)', () => {
  // A search adds the reply to a row with no chips, which lays it out again.
  const guests = SORTED.filter(
    ({ reply, group, companions }) =>
      reply === 'coming' && group != null && companions.length === 0,
  ).slice(0, 2);
  const [first, second] = guests;
  if (first == null || second == null) throw new Error('no two rows to narrow between');
  const SHORT = 60;
  const TALLER = 160;
  const ADD = 52;
  const inList = () => host.querySelector('[data-testid="list"] [data-testid="band"]') != null;
  const backOnline = () =>
    act(() => {
      const now = visitNow();
      const told = now.events[WEDDING.id]?.told;
      if (told == null) throw new Error('no event to be back online for');
      keepVisit(kept(now, WEDDING.id, { told: { ...told, offlineAsOf: null } }));
    });

  it.each([
    ['moves with the list for a taller', SHORT, TALLER],
    ['stays over the list for a shorter', TALLER, SHORT],
  ])('%s first row that was drawn already', (_does, before, after) => {
    laid.tall = {
      [LINE]: 18,
      [PINNED]: 56,
      [first.id]: before,
      [second.id]: after,
    };
    laid.frame = BAND_TALL + 56 + (SHORT + TALLER) / 2;
    draw('offline', 'phone', 'en', null, null, guests);
    expect([all('band').length, inList()]).toEqual([1, before === TALLER]);

    types(second.name);
    expect(all(`demo.guestList.row.${first.id}`)).toEqual([]);
    expect([all('band').length, inList()]).toEqual([1, after === TALLER]);
  });

  it.each([
    ['stays over the list where a closed row fits', 120, false],
    ['moves with the list where none would', 40, true],
  ])('%s, with every row open in Held', (_does, left, moves) => {
    laid.row = 500;
    laid.frame = BAND_TALL + 56 + left;
    draw('offline', 'phone', 'en', null, null, SORTED, 'held');

    expect([all('band').length, inList()]).toEqual([1, moves]);
  });

  it.each([
    ['moves with it where Add guest does not fit under it', BAND_TALL + ADD - 1, true],
    ['stays over it where Add guest does', BAND_TALL + ADD, false],
  ])('and over a list with nobody on it yet: %s', (_does, room, moves) => {
    laid.tall['demo.guestList.empty.first'] = ADD;
    laid.frame = room;
    draw('empty', 'phone', 'en', null, () => <p data-testid="notice" />);
    expect(all('band')).toEqual([]);
    act(() => {
      const now = visitNow();
      const told = now.events[WEDDING.id]?.told;
      if (told == null) throw new Error('no event to be offline from');
      keepVisit(kept(now, WEDDING.id, { told: { ...told, offlineAsOf: '09:36' } }));
    });

    expect([all('band').length, inList()]).toEqual([1, moves]);
    expect(all('notice')).toHaveLength(1);
  });

  it.each(
    (
      [
        ['offlineNoMatch', 'noMatch.first'],
        ['offlineEmpty', 'empty.first'],
        ['offlineEmptyView', 'empty.words'],
      ] as const
    ).flatMap(([state, first]) => ([0, 1] as const).map((short) => [state, first, short] as const)),
  )(
    'goes by the first action, or the message with none: %s by %s, %d short',
    (state, first, short) => {
      laid.tall[`demo.guestList.${first}`] = 130;
      laid.frame = BAND_TALL + 130 - short;
      draw(state, 'phone');

      expect(all(`demo.guestList.${first}`)).toHaveLength(1);
      expect([all('band').length, inList()]).toEqual([1, short > 0]);
    },
  );

  it.each([
    ['is kept where Clear search fits under it', 0, 1],
    ['gives way where it does not', 1, 0],
  ])('and with nobody found the event’s line %s', (_does, short, kepts) => {
    laid.tall['demo.guestList.noMatch.first'] = 130;
    laid.frame = 2 + 18 + 130 + FADE - short;
    draw('offlineNoMatch', 'phone');
    scrolledTo(700);

    expect(all(KEPT)).toHaveLength(kepts);
  });

  it('goes by the first row again once the search is cleared', () => {
    laid.tall['demo.guestList.noMatch.first'] = 130;
    laid.row = 500;
    laid.frame = BAND_TALL + 130;
    draw('offlineNoMatch', 'phone');
    expect(inList()).toBe(false);
    types('');

    expect([all('band').length, inList()]).toEqual([1, true]);
  });

  it.each([
    ['keeps the row being read where it was', 700, 700 - BAND_TALL],
    ['goes to its top from within the band', 100, 0],
    ['is left at its top', 0, null],
  ])('and once the connection is back, the list %s', (_does, from, to) => {
    laid.row = 500;
    laid.frame = BAND_TALL + PINNED_TALL + 40;
    draw('offline', 'phone', 'en', null, null, SORTED);
    expect(inList()).toBe(true);
    scrolledTo(from);
    laid.movedTo = null;
    backOnline();

    expect(all('band')).toEqual([]);
    expect(laid.movedTo).toBe(to);
  });

  it.each(
    (['portrait', 'landscape'] as const).flatMap((layout) =>
      [1, LARGEST].map((scale) => [layout, scale] as const),
    ),
  )('keeps the row being read on an iPad too, %s, text ×%d', (layout, scale) => {
    shell.textScale = scale;
    draw('offline', layout);
    expect([all('band').length, inList()]).toEqual([1, false]);
    scrolledTo(700);
    laid.movedTo = null;
    backOnline();

    expect(all('band')).toEqual([]);
    expect(laid.movedTo).toBe(700 - BAND_TALL);
  });
});

it.each([
  [1, 'Adebayo OgunlesiWork+1'],
  [1.786, 'Adebayo Ogunlesi+1Work'],
  [LARGEST, 'Adebayo Ogunlesi+1Work'],
])(
  'gives a name its whole line on a phone from the accessibility sizes, with the +1 under it, text ×%d',
  (scale, reads) => {
    shell.textScale = scale;
    const adebayo = SORTED.find((one) => one.name === 'Adebayo Ogunlesi');
    if (adebayo == null) throw new Error('Adebayo Ogunlesi is not in the sample');
    draw('top', 'phone', 'en', null, null, [adebayo]);

    expect(says(`demo.guestList.row.${adebayo.id}`)[0]).toContain(reads);
  },
);
