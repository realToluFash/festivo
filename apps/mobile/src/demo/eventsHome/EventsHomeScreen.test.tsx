// @vitest-environment jsdom
import { type ReactNode, type Ref, type RefObject, act, useImperativeHandle } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { FilterProps } from './EventsFilter.tsx';
import { readOf } from './eventsHomeReads.ts';
import type { StateName } from './eventsHomeStates.ts';
import type { AsListed } from './eventsHomeTold.ts';
import { EventsHomeScreen } from './EventsHomeScreen.tsx';

interface Drawn {
  children?: ReactNode;
  testID?: string;
  accessibilityLabel?: string;
  accessibilityState?: { selected?: boolean; disabled?: boolean };
  onPress?: () => void;
  onLayout?: (event: object) => void;
  disabled?: boolean;
  focusable?: boolean;
  importantForAccessibility?: string;
}
type Scrolled = { nativeEvent: { contentOffset: { y: number }; layoutMeasurement: object } };

const page = vi.hoisted(() => ({
  layout: 'phone',
  width: 375,
  place: { id: 'org-ire-events', name: 'Ire Events', role: 'Owner' } as {
    id: string;
    name: string;
    role: string;
  } | null,
  went: [] as (number | 'end')[],
  content: null as object | null,
  nodes: new Map<string, object>(),
  laid: {} as Record<string, (event: object) => void>,
  laidOut: new WeakMap<Element, (event: object) => void>(),
  scroll: (_event: Scrolled) => undefined as void,
  pull: undefined as (() => void) | undefined,
  retry: () => undefined as void,
  fits: (_tall: number) => undefined as void,
  said: [] as string[],
  focused: vi.fn(),
  opened: vi.fn(),
  filter: null as FilterProps | null,
  read: [] as readonly string[],
  now: null as string | null,
  asListed: null as RefObject<AsListed> | null,
}));

vi.mock('react-native', () => {
  const View = ({ children, testID, onLayout }: Drawn) => {
    if (testID != null && onLayout != null) page.laid[testID.split('.').at(-1) ?? ''] = onLayout;

    return (
      <div
        ref={(node) => {
          if (node != null && onLayout != null) page.laidOut.set(node, onLayout);
        }}
        data-testid={testID}
      >
        {children}
      </div>
    );
  };

  return {
    Keyboard: { dismiss: () => undefined, addListener: () => ({ remove: () => undefined }) },
    Platform: { OS: 'ios' },
    RefreshControl: ({ onRefresh }: { onRefresh: () => void }) => {
      page.pull = onRefresh;

      return null;
    },
    StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} },
    TextInput: { State: { currentlyFocusedInput: () => null } },
    View,
    useWindowDimensions: () => ({ width: page.width, fontScale: 1 }),
  };
});
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 34, left: 0, right: 0 }),
}));
vi.mock('../../components/eventsSearchKeyboard.ts', () => ({
  useKeysOn: () => false,
  useSearchAtTop: () => null,
}));
vi.mock('../../components/focusedField.ts', () => ({ useFocusedFieldWatch: () => ({}) }));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/intoView.ts', () => ({ SETTLED_MS: 50 }));
vi.mock('../../components/ReadOut.tsx', async () => {
  const { useEffect } = await import('react');

  return {
    useReadOut: (words: string | null) =>
      useEffect(() => {
        if (words != null) page.said.push(words);
      }, [words]),
  };
});
vi.mock('../../components/screenReaderFocus.ts', () => ({ moveScreenReaderFocus: page.focused }));
vi.mock('../../components/settingsShell.ts', () => ({
  useShell: () => ({ layout: page.layout, tell: () => undefined }),
}));
vi.mock('../../components/SummaryOverlays.tsx', () => ({
  anchorUnder: (_node: object, then: (at: object) => void) =>
    then({ x: 0, y: 0, width: 90, height: 48, top: 0 }),
}));
vi.mock('../../components/SwitchedNotice.tsx', () => ({ SwitchedNotice: () => null }));
vi.mock('../../components/Text.tsx', async () => ({
  Text: ({ children }: Drawn) => <span>{children}</span>,
  TitleCap: (await import('react')).createContext<number | null>(null),
}));
vi.mock('../../components/Title.tsx', () => ({ MeasuredWords: () => null }));
vi.mock('../../components/TodayCover.tsx', () => ({ PHONE_TAB_BAR: 64, tabBarFoot: () => 20 }));
vi.mock('../../reducedMotion.ts', () => ({ useReducedMotion: () => true }));
vi.mock('../Behind.tsx', () => ({ Behind: ({ children }: Drawn) => children }));
vi.mock('../correctTimes/HoursPicture.tsx', () => ({ ClockPicture: () => null }));
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({
  PillButton: ({ label, onPress, testID }: { label: string } & Drawn) => (
    <button data-testid={testID} onClick={onPress}>
      {label}
    </button>
  ),
  jewelled: () => ({}),
}));
vi.mock('../HintedField.tsx', () => ({
  HintedField: ({
    value,
    editable,
    onChangeText,
    onSubmitEditing,
  }: {
    value: string;
    editable: boolean;
    onChangeText: (typed: string) => void;
    onSubmitEditing: () => void;
  }) => (
    <input
      value={value}
      disabled={!editable}
      onInput={({ currentTarget }) => onChangeText(currentTarget.value)}
      onChange={() => undefined}
      onKeyDown={onSubmitEditing}
    />
  ),
}));
vi.mock('../layerHooks.ts', () => ({ hiddenBehind: () => ({}) }));
vi.mock('../menuSettles.ts', () => ({ openOnceSettled: () => () => undefined }));
vi.mock('../OfflineBandBox.tsx', () => ({
  OfflineBandBox: ({
    words,
    onRetry,
    onFitted,
  }: {
    words: string;
    onRetry: () => void;
    onFitted: (tall: number) => void;
  }) => {
    page.retry = onRetry;
    page.fits = onFitted;

    return <p data-testid="band">{words}</p>;
  },
}));
vi.mock('../OrgSwitcher.tsx', () => ({ useCurrentPlace: () => page.place }));
vi.mock('../overviewStages/StageCover.tsx', () => ({ CoverShapes: () => null }));
vi.mock('../overviewStages/StageMarks.tsx', () => {
  const Words = ({ children, testID }: Drawn) => <span data-testid={testID}>{children}</span>;

  return {
    AtFirstLine: ({ children }: Drawn) => children,
    Chevron: () => null,
    Hairline: () => null,
    JewelDisc: () => null,
    PillWords: Words,
    Words,
    useMarkSize: (size: number) => size,
    useStacked: () => false,
    useTextScale: () => 1,
  };
});
vi.mock('../phoneFoot.tsx', () => ({
  FootScroll: ({
    ref,
    children,
    onScroll,
    refreshControl,
  }: {
    ref: Ref<object>;
    children: ReactNode;
    onScroll: typeof page.scroll;
    refreshControl?: ReactNode;
  }) => {
    useImperativeHandle(ref, () => ({
      scrollTo: ({ y }: { y: number }) => page.went.push(y),
      scrollToEnd: () => page.went.push('end'),
      getInnerViewRef: () => page.content,
      getNativeScrollRef: () => null,
    }));
    page.scroll = onScroll;

    return (
      <main>
        {refreshControl}
        {children}
      </main>
    );
  },
  PhoneFoot: ({ children }: Drawn) => children,
  TabFade: () => null,
}));
vi.mock('../pressedRow.tsx', () => ({
  Pressable: ({ children, testID, accessibilityLabel, accessibilityState, ...rest }: Drawn) => (
    <button
      data-testid={testID}
      aria-label={accessibilityLabel}
      aria-selected={accessibilityState?.selected}
      disabled={rest.disabled === true}
      tabIndex={rest.focusable === false ? -1 : undefined}
      aria-hidden={rest.importantForAccessibility === 'no'}
      onClick={rest.onPress}
    >
      {children}
    </button>
  ),
  useWholeRow: () => () => undefined,
}));
vi.mock('../settings/Frame.tsx', () => ({
  Landscape: ({ sidebar, children }: Drawn & { sidebar: ReactNode }) => [
    <nav key="side">{sidebar}</nav>,
    children,
  ],
}));
vi.mock('../todayHome/HomeFirst.tsx', () => ({ NoEventsYet: () => <i data-testid="none" /> }));
vi.mock('../todayHome/homePlaces.ts', () => ({ BESIDE: 'side.' }));
vi.mock('../todayHome/HomeParts.tsx', () => ({
  EventMark: () => null,
  StatePill: ({ children }: Drawn) => <em>{children}</em>,
  across: () => ({}),
}));
vi.mock('../todayHome/HomeSide.tsx', () => ({
  PageSide: ({ names }: { names: readonly { id: string; name: string }[] }) =>
    names.map(({ id, name }) => <p key={id}>{name}</p>),
}));
vi.mock('../todayHome/useTodayClock.ts', () => ({
  useTodayClock: (at: string) => new Date(page.now ?? at),
}));
vi.mock('../TopBars.tsx', () => ({
  PhoneTabs: () => null,
  PhoneTop: ({ title }: { title: string | null }) => <h1>{title}</h1>,
  TopBell: () => null,
  UprightTop: () => null,
}));
vi.mock('../WholeLine.tsx', () => ({
  WholeLine: ({ children }: Drawn) => <span>{children}</span>,
  Wording: ({ children, testID }: Drawn) => <strong data-testid={testID}>{children}</strong>,
}));
vi.mock('./EventsFilter.tsx', () => ({
  FilterMenu: (props: FilterProps & { at: object | null }) => {
    page.filter = props.at == null ? null : props;

    return null;
  },
  FilterSheet: (props: FilterProps) => {
    page.filter = props;

    return <i data-testid="sheet" />;
  },
}));
vi.mock('./useAsLeft.ts', () => ({
  useAsLeft: (events: unknown, state: string) => ({ events, list: { state }, read: page.read }),
}));
vi.mock('./eventsPlaces.ts', () => ({
  useEventsPlaces: (
    _phone: boolean,
    _tell: unknown,
    _list: unknown,
    asListed: RefObject<AsListed>,
  ) => {
    page.asListed = asListed;

    return {
      nodes: page.nodes,
      from: () => () => undefined,
      event: page.opened,
      replies: page.opened,
      step: page.opened,
      enquiries: page.opened,
      create: page.opened,
    };
  },
}));

const box = document.createElement('div');
let root: Root;

const drawn = (name: string) =>
  box.querySelector<HTMLElement>(
    `[data-testid="demo.eventsHome.${name}"], [data-testid="${name}"]`,
  );
const words = (name: string) => drawn(name)?.textContent ?? null;
const rows = () =>
  box.querySelectorAll('[data-testid^="demo.eventsHome.row."][data-testid$=".open"]');
const draw = (state: StateName, holds = true) =>
  act(() => root.render(<EventsHomeScreen state={state} language="en" holds={holds} />));
const press = (name: string) => act(() => drawn(name)?.click());
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const types = (typed: string) =>
  act(() => {
    const field = box.querySelector('input');
    if (field == null) throw new Error('no field');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, typed);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
const scrolls = (y: number) =>
  act(() =>
    page.scroll({ nativeEvent: { contentOffset: { y }, layoutMeasurement: { width: 375 } } }),
  );

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  Object.assign(page, {
    layout: 'phone',
    width: 375,
    place: { id: 'org-ire-events', name: 'Ire Events', role: 'Owner' },
    went: [],
    content: null,
    nodes: new Map(),
    laid: {},
    pull: undefined,
    said: [],
    filter: null,
    read: [],
    now: null,
    asListed: null,
  });
  page.focused.mockClear();
  page.opened.mockClear();
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('where a state opens (sc-204075)', () => {
  const at = (top: () => number) => ({
    measureInWindow: (then: (x: number, y: number, wide: number, tall: number) => void) =>
      then(0, top(), 335, 200),
  });

  it('follows its row while the page settles, whatever scroll it has told of, and then leaves it', () => {
    let [went, down] = [0, 640];
    page.content = at(() => 103 - went);
    page.nodes.set(
      'event.evt-halden-dinner-1',
      at(() => 103 + down - went),
    );
    draw('countKeptAtOne');
    wait(250);
    const first = Number(page.went.at(-1));
    expect(first).toBeGreaterThan(600);
    expect(first).toBeLessThanOrEqual(640);

    went = 300;
    wait(250);
    expect(page.went.at(-1)).toBe(first);

    down = 690;
    wait(250);
    expect(page.went.at(-1)).toBe(first + 50);

    wait(1000);
    const times = page.went.length;
    down = 800;
    wait(3000);
    expect(page.went).toHaveLength(times);
  });
});

describe('the tabs of Events (sc-204075)', () => {
  it('comes back to each at the place it was left', () => {
    draw('upcomingTab');
    scrolls(420);
    press('tab.past');
    expect(page.went.at(-1)).toBe(420);
    expect(drawn('tab.past')?.getAttribute('aria-selected')).toBe('true');
    scrolls(900);
    press('tab.upcoming');
    expect(page.went.at(-1)).toBe(420);
    scrolls(420);
    press('tab.past');
    expect(page.went.at(-1)).toBe(900);
  });

  it('puts a chosen tile’s events in their place, and brings them back', () => {
    draw('upcomingTab');
    press('tile.replied');
    expect(drawn('tabs')).toBeNull();
    expect(rows().length).toBeGreaterThan(0);
    press('tile.clear');
    expect(drawn('tabs')).not.toBeNull();
  });

  it('goes to the drafts from an Upcoming that holds nothing', () => {
    draw('upcomingDraft');
    expect(words('viewDrafts')).toBe('View 1 draft');
    press('viewDrafts');
    expect(drawn('tab.drafts')?.getAttribute('aria-selected')).toBe('true');
  });

  it('says what the totals count wherever they may be read as the list’s own', () => {
    draw('upcomingTab');
    expect(drawn('scope')).toBeNull();
    press('tab.past');
    expect(words('scope')).toBe('Guest totals across active events');
    press('tab.upcoming');
    expect(drawn('scope')).toBeNull();
  });
});

describe('the end of Past (sc-204075)', () => {
  it('shows the rest of them, and says so', () => {
    draw('pastFirstTen');
    expect(rows()).toHaveLength(10);
    press('more');
    expect(rows()).toHaveLength(10);
    wait(700);
    expect(rows()).toHaveLength(13);
    expect(page.said).toContain('3 more finished events shown.');
  });

  it('keeps the ten where the rest do not load, until they do', () => {
    draw('moreFailsOnce');
    press('more');
    wait(700);
    expect(rows()).toHaveLength(10);
    expect(drawn('more.failed')).not.toBeNull();
    press('more');
    wait(700);
    expect(rows()).toHaveLength(13);
    expect(drawn('more.failed')).toBeNull();
  });
});

describe('searching Events (sc-204075)', () => {
  it('has the field alone to stop at, and not the room pressed around it', () => {
    draw('upcomingTab');
    const room = drawn('search.box');
    expect([room?.tabIndex, room?.getAttribute('aria-hidden')]).toEqual([-1, 'true']);
  });

  it('waits for a pause in the typing, and not for one after Search is pressed', () => {
    draw('upcomingTab');
    types('studio');
    expect(drawn('tabs')).not.toBeNull();
    wait(299);
    expect(drawn('tabs')).not.toBeNull();
    wait(1);
    expect(drawn('tabs')).toBeNull();
    expect(words('summary')).toBe('1\u00a0match across all events');
    expect(page.said).toContain('1 match across all events');

    press('search.clear');
    expect(drawn('tabs')).not.toBeNull();

    types('lucia');
    act(() =>
      box.querySelector('input')?.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true })),
    );
    expect(drawn('tabs')).toBeNull();
  });

  it('keeps the filter when the name typed is cleared (sc-226628)', () => {
    draw('upcomingTab');
    press('filter');
    const { filters, onFilters } = page.filter ?? {};
    if (filters == null) throw new Error('no filter');
    act(() => onFilters?.({ ...filters, types: ['wedding'] }));
    const filteredAlone = rows().length;
    types('lucia');
    wait(300);
    expect(rows().length).toBeLessThan(filteredAlone);

    press('search.clear');
    expect(box.querySelector('input')?.value).toBe('');
    expect(drawn('search.clear')).toBeNull();
    expect(page.filter?.filters.types).toEqual(['wedding']);
    expect(drawn('clearFilters')).not.toBeNull();
    expect(rows()).toHaveLength(filteredAlone);
  });

  it('clears each of the two alone where nothing matches', () => {
    draw('nothingMatches');
    expect(drawn('noMatch')).not.toBeNull();
    press('noMatch.search');
    expect(box.querySelector('input')?.value).toBe('');

    act(() => root.unmount());
    root = createRoot(box);
    draw('nothingMatches');
    press('noMatch.filters');
    expect(box.querySelector('input')?.value).not.toBe('');
  });

  it('applies the filter as it is chosen, and gives the focus back to its button', () => {
    draw('upcomingTab');
    press('filter');
    expect(drawn('sheet')).not.toBeNull();
    const { filters, onFilters, onClose } = page.filter ?? {};
    if (filters == null) throw new Error('no filter');
    act(() => onFilters?.({ ...filters, types: ['wedding'] }));
    expect(drawn('tabs')).toBeNull();
    expect(drawn('clearFilters')).not.toBeNull();

    act(() => onClose?.());
    expect(drawn('sheet')).toBeNull();
    wait(50);
    expect(page.focused).toHaveBeenCalledOnce();
    press('clearFilters');
    expect(drawn('tabs')).not.toBeNull();
  });
});

describe('Events with no connection (sc-204075)', () => {
  it('gives the list and each cue its own time, and keeps search and the filter waiting', () => {
    draw('offlineTwo');
    expect(words('band')).toBe('Offline · as of 19:02');
    expect(words('cue.evt-wed-4.old')).toContain('19:11');
    expect(words('cue.evt-halden-dinner-1.old')).toContain('19:12');
    expect(words('searchOff')).toBe('Search and filters need a connection.');
    expect(box.querySelector('input')?.disabled).toBe(true);
    expect(drawn('filter')?.hasAttribute('disabled')).toBe(true);
  });

  it('lets the list back before the cues, each line going with its own read', () => {
    draw('offlineTwo');
    act(() => page.retry());
    expect(drawn('band')).not.toBeNull();
    wait(900);
    expect(drawn('band')).toBeNull();
    expect(drawn('searchOff')).toBeNull();
    expect(drawn('cue.evt-wed-4.old')).not.toBeNull();
    wait(8000);
    expect(drawn('cue.evt-wed-4.old')).toBeNull();
    expect(drawn('cue.evt-halden-dinner-1.old')).toBeNull();
    expect(page.focused).toHaveBeenCalledOnce();
  });

  it('opens a row at the page’s own minute and with its own reads, after Try again too', () => {
    const listed = () => {
      const { now, reads } = page.asListed?.current ?? {};
      if (now == null || reads == null) throw new Error('nothing is listed');

      return [
        now.toISOString(),
        readOf(reads, 'list').kind,
        readOf(reads, 'people.evt-halden-dinner-1').kind,
      ];
    };
    draw('offlineTwo');
    expect(listed()).toEqual(['2026-11-05T19:14:00.000Z', 'kept', 'kept']);

    page.now = '2026-11-05T19:15:00Z';
    act(() => page.retry());
    wait(9000);
    expect(box.textContent).toContain('41 of 52 arrived');
    expect(listed()).toEqual(['2026-11-05T19:15:00.000Z', 'fresh', 'fresh']);
  });

  it('lets the cues back before the list, which keeps its band', () => {
    draw('offlineCuesFirst');
    act(() => page.retry());
    wait(900);
    expect(drawn('cue.evt-wed-4.old')).toBeNull();
    expect(drawn('band')).not.toBeNull();
    wait(6100);
    expect(drawn('band')).toBeNull();
  });

  it('takes an event read on its own page as read, asks for the rest, and leaves the focus alone', () => {
    page.read = ['evt-halden-dinner-1'];
    draw('offlineTwo');
    expect(drawn('cue.evt-halden-dinner-1.old')).toBeNull();
    expect(box.textContent).toContain('41 of 52 arrived');
    expect(drawn('cue.evt-wed-4.old')).not.toBeNull();
    expect(words('band')).toBe('Offline · as of 19:02');
    wait(900);
    expect(drawn('band')).toBeNull();
    expect(page.focused).not.toHaveBeenCalled();
  });

  it.each([
    ['countKept', '41 of 52 arrived'],
    ['countNotRead', '38 of 52 arrived'],
  ] as const)(
    'has the newer count an event read on its own page, where the list is not old (%s, EL-05)',
    (state, count) => {
      draw(state);
      expect(box.textContent).not.toContain(count);
      page.read = ['evt-halden-dinner-1'];
      draw(state);

      expect(box.textContent).toContain(count);
      expect(drawn('cue.evt-halden-dinner-1.old')).toBeNull();
    },
  );

  it('is read again by a pull too, which leaves the focus alone', () => {
    draw('offlineTwo');
    act(() => page.pull?.());
    wait(5000);
    expect(drawn('band')).toBeNull();
    expect(page.focused).not.toHaveBeenCalled();
  });

  it.each(['phone', 'portrait'])('closes an open filter for good when it goes, on %s', (layout) => {
    page.layout = layout;
    draw('goesOffline');
    press('filter');
    expect(page.filter).not.toBeNull();
    page.filter = null;
    wait(15_000);
    expect(drawn('band')).not.toBeNull();
    expect(drawn('sheet')).toBeNull();

    act(() => page.retry());
    wait(10_000);
    expect(drawn('band')).toBeNull();
    expect(drawn('sheet')).toBeNull();
    expect(page.filter).toBeNull();
  });

  it('fails the next of Past while it lasts', () => {
    draw('noConnection');
    press('tab.past');
    press('more');
    wait(700);
    expect(drawn('more.failed')).not.toBeNull();
  });
});

describe('Events before there are any (sc-204075)', () => {
  it('asks who may create by the role in the organisation that is open', () => {
    draw('firstEvent');
    expect(drawn('first')).not.toBeNull();
    expect(drawn('new')).not.toBeNull();

    if (page.place != null) page.place.role = 'Member';
    draw('firstEvent');
    expect(drawn('first')).toBeNull();
    expect(drawn('new')).toBeNull();
    expect(drawn('none')).not.toBeNull();

    act(() => root.unmount());
    root = createRoot(box);
    page.place = null;
    draw('givenNone');
    expect(drawn('none')).not.toBeNull();
  });

  it('is the same in an organisation with no events of its own', () => {
    draw('upcomingTab', false);
    expect(drawn('first')).not.toBeNull();
    press('first.create');
    expect(page.opened).toHaveBeenCalledExactlyOnceWith('create');
  });

  it('loads on Try again where the list did not', () => {
    draw('listFailed');
    expect(drawn('totals')).toBeNull();
    press('failed.retry');
    expect(drawn('loading')).not.toBeNull();
    wait(900);
    expect(drawn('tabs')).not.toBeNull();
  });
});

describe('Events on an iPad (sc-204075)', () => {
  it('lists what is ahead beside the page, on its side and upright', () => {
    page.layout = 'landscape';
    draw('upcomingTab');
    expect(box.querySelectorAll('nav p').length).toBeGreaterThan(2);

    act(() => root.unmount());
    root = createRoot(box);
    draw('listFailed');
    expect(box.querySelectorAll('nav p')).toHaveLength(0);
  });

  it('opens the filter as a menu, and never while the list’s band shows', () => {
    page.layout = 'portrait';
    draw('upcomingTab');
    press('filter');
    expect(page.filter).not.toBeNull();
    expect(drawn('sheet')).toBeNull();

    act(() => root.unmount());
    root = createRoot(box);
    draw('noConnection');
    press('filter');
    expect(page.filter).toBeNull();
  });
});

describe('the offline band over Events (sc-218616)', () => {
  const BAND = 200;
  const ROOM = 600;
  const LEFT = { phone: ROOM - BAND - 112, portrait: ROOM - BAND - 56 };
  const sizes = new WeakMap<Element, string>();
  /** As React Native does, says nothing of a part whose size has not changed. */
  const lay = (node: Element | null | undefined, height: number, width = 335) => {
    const laid = node == null ? null : page.laidOut.get(node);
    if (node == null || laid == null) throw new Error('nothing to lay out');
    if (sizes.get(node) === `${width}.${height}`) return;
    sizes.set(node, `${width}.${height}`);
    act(() => laid({ nativeEvent: { layout: { x: 0, y: 0, width, height } } }));
  };
  /** What holds a part and says how tall it is. */
  const layAround = (name: string, height: number) => lay(drawn(name)?.parentElement, height);
  /** A row is narrower than the lead card by its own card's padding. */
  const ROW = 295;
  const layRow = (id: string, height: number) =>
    lay(drawn(`row.${id}`)?.parentElement, height, ROW);
  const layFirstRow = (height: number) => lay(rows()[0]?.parentElement?.parentElement, height, ROW);
  const place = () => {
    const bands = box.querySelectorAll('[data-testid="band"]');
    if (bands.length !== 1) return `${bands.length} bands`;
    act(() => page.fits(BAND));

    return box.querySelector('main [data-testid="band"]') == null ? 'stays' : 'moves';
  };
  const opens = (state: StateName) => {
    draw(state);
    lay(box.querySelector('[data-testid="demo.bandRoom"]'), ROOM);
  };

  it.each(['phone', 'portrait'] as const)(
    'stays while the first event fits whole over the fade, and goes first in the page where it does not, on %s',
    (layout) => {
      page.layout = layout;
      opens('offlineTwo');
      layAround('lead', LEFT[layout]);
      expect(place()).toBe('stays');
      layAround('lead', LEFT[layout] + 1);
      expect(place()).toBe('moves');
      expect(words('band')).toBe('Offline · as of 19:02');
      layAround('lead', LEFT[layout]);
      expect(place()).toBe('stays');
    },
  );

  it('is left alone by any event but the first', () => {
    opens('offlineTwo');
    layAround('lead', LEFT.phone);
    layRow('evt-halden-dinner-1', LEFT.phone + 200);

    expect(place()).toBe('stays');
  });

  it('is not brought back over what is read, and is worked out again at the top', () => {
    opens('offlineTwo');
    layAround('lead', LEFT.phone + 1);
    expect(place()).toBe('moves');
    scrolls(300);
    press('tab.past');
    layFirstRow(60);
    expect(place()).toBe('moves');

    scrolls(0);
    expect(place()).toBe('stays');
  });

  it.each([
    ['a tile', () => press('tile.invited')],
    [
      'a search',
      () => {
        types('adaeze');
        wait(400);
      },
    ],
  ])('is not brought back by %s that puts the same event first as a row', (_, lists) => {
    opens('offlineTwo');
    layAround('lead', LEFT.phone + 1);
    scrolls(300);
    lists();
    expect(drawn('lead')).toBeNull();
    expect(rows()[0]?.getAttribute('data-testid')).toContain('evt-wed-4');
    layFirstRow(60);
    expect(place()).toBe('moves');

    scrolls(0);
    expect(place()).toBe('stays');
  });

  it('is worked out again at the top after one tile straight to the other', () => {
    opens('offlineTwo');
    layAround('lead', LEFT.phone + 1);
    scrolls(300);
    press('tile.invited');
    layFirstRow(60);
    const first = rows()[0]?.getAttribute('data-testid');
    press('tile.replied');
    expect(rows()[0]?.getAttribute('data-testid')).toBe(first);
    layFirstRow(60);
    expect(place()).toBe('moves');

    scrolls(0);
    expect(place()).toBe('stays');
  });

  it('is worked out again at the top after a tab whose first card is as tall as the last', () => {
    opens('offlineTwo');
    scrolls(300);
    press('tab.past');
    layFirstRow(LEFT.phone + 1);
    press('tab.upcoming');
    layAround('lead', 60);
    press('tab.drafts');
    layAround('lead', 60);
    expect(place()).toBe('moves');

    scrolls(0);
    expect(place()).toBe('stays');
  });

  it('is worked out again after a turn, away from the top', () => {
    opens('offlineTwo');
    layAround('lead', LEFT.phone + 1);
    scrolls(300);
    page.width = 667;
    draw('offlineTwo');
    lay(drawn('lead')?.parentElement, LEFT.phone, 627);

    expect(place()).toBe('stays');
  });

  it('keeps its words and its place after a Try again the list does not answer yet', () => {
    opens('offlineCuesFirst');
    layAround('lead', LEFT.phone + 1);
    expect(place()).toBe('moves');
    act(() => page.retry());
    wait(900);

    expect([place(), words('band')]).toEqual(['moves', 'Offline · as of 19:02']);
  });
});
