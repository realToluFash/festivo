// @vitest-environment jsdom
import { type ReactNode, type Ref, act, useImperativeHandle } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Panel } from './todayHomeRules.ts';
import type { Language } from './todayHomeSpeech.ts';
import { STATES, type StateName } from './todayHomeStates.ts';
import { TodayHomeScreen } from './TodayHomeScreen.tsx';

interface Drawn {
  children?: ReactNode;
  testID?: string;
  onLayout?: (event: object) => void;
  ref?: Ref<HTMLDivElement>;
}
type Scrolled = { nativeEvent: { contentOffset: { y: number }; layoutMeasurement: object } };

const page = vi.hoisted(() => ({
  layout: 'phone',
  role: 'Owner' as string | null,
  y: 0,
  went: [] as (number | 'end')[],
  title: null as string | null,
  laid: {} as Record<string, (event: object) => void>,
  scroll: (_event: Scrolled) => undefined as void,
  grew: () => undefined as void,
  retry: () => undefined as void,
  room: undefined as number | undefined,
  covered: () => 0,
  tapGoesOn: () => false,
  drags: () => undefined as void,
  at: {} as Record<string, [number, number]>,
  nodes: new Map<string, object>(),
  focused: vi.fn(),
  reads: null as object | null,
  said: [] as string[],
  folds: (_: number) => undefined as void,
  appIs: (_state: string) => undefined as void,
}));

vi.mock('react-native', () => ({
  AppState: {
    addEventListener: (_name: string, changes: (state: string) => void) => {
      page.appIs = changes;

      return { remove: () => undefined };
    },
  },
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ children, testID, onLayout, ref }: Drawn) => {
    if (testID != null && onLayout != null) page.laid[testID.split('.').at(-1) ?? ''] = onLayout;

    return (
      <div ref={ref} data-testid={testID}>
        {children}
      </div>
    );
  },
  useWindowDimensions: () => ({ fontScale: 1 }),
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 34, left: 0, right: 0 }),
}));
vi.mock('../../components/intoView.ts', () => ({ SETTLED_MS: 50 }));
vi.mock('../../components/ReadOut.tsx', () => ({
  useAnnounce: () => (words: string) => page.said.push(words),
  useReadOut: () => undefined,
}));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  focusScreenReaderWithFallback: page.focused,
  moveScreenReaderFocus: page.focused,
  screenReaderHolds: (view: object) => Promise.resolve(view === page.reads),
}));
vi.mock('../../components/settingsShell.ts', () => ({
  useShell: () => ({ layout: page.layout, tell: () => undefined }),
}));
vi.mock('../../components/SwitchedNotice.tsx', () => ({ SwitchedNotice: () => null }));
vi.mock('../../components/Text.tsx', async () => ({
  TitleCap: (await import('react')).createContext<number | null>(null),
}));
vi.mock('../../components/TodayCover.tsx', () => ({ PHONE_TAB_BAR: 64, tabBarFoot: () => 20 }));
vi.mock('../../reducedMotion.ts', () => ({ useReducedMotion: () => true }));
vi.mock('../BandPlace.tsx', () => ({
  BandFirst: () => null,
  BandOver: ({ over, children }: { over: ReactNode; children: ReactNode }) => [over, children],
  useBandFitted: () => () => undefined,
  useBandOver: (band: ReactNode) => band,
}));
vi.mock('../OfflineBandBox.tsx', () => ({
  OfflineBandBox: ({ words, onRetry }: { words: string; onRetry: () => void }) => {
    page.retry = onRetry;

    return <p data-testid="band">{words}</p>;
  },
}));
vi.mock('../OrgSwitcher.tsx', () => ({
  useCurrentPlace: () =>
    page.role == null ? undefined : { id: 'org-ire-events', name: 'Ire Events', role: page.role },
}));
vi.mock('../phoneFoot.tsx', () => ({
  FootScroll: ({
    ref,
    children,
    onScroll,
    onContentSizeChange,
    covered,
    tapGoesOn,
    onScrollBeginDrag,
    contentContainerStyle: { minHeight },
  }: {
    ref: Ref<object>;
    children: ReactNode;
    onScroll: typeof page.scroll;
    onContentSizeChange: (wide: number, tall: number) => void;
    covered: () => number;
    tapGoesOn: () => boolean;
    onScrollBeginDrag: () => void;
    contentContainerStyle: { minHeight?: number };
  }) => {
    useImperativeHandle(ref, () => ({
      scrollTo: ({ y }: { y: number }) => page.went.push(y),
      scrollToEnd: () => page.went.push('end'),
    }));
    Object.assign(page, {
      scroll: onScroll,
      grew: () => onContentSizeChange(375, 1600),
      covered,
      tapGoesOn,
      drags: onScrollBeginDrag,
      room: minHeight,
    });

    return <main>{children}</main>;
  },
  PhoneFoot: ({ children }: Drawn) => children,
  bandOf: (view: HTMLElement | null) => {
    const [top, tall] = page.at[view?.dataset['testid'] ?? view?.id ?? ''] ?? page.at['card']!;

    return view == null ? null : { top, bottom: top + tall };
  },
  TabFade: () => null,
}));
vi.mock('../settings/Frame.tsx', () => ({ Landscape: ({ children }: Drawn) => children }));
vi.mock('../TopBars.tsx', () => ({
  PhoneTabs: () => null,
  PhoneTop: ({ title }: { title: string | null }) => <h1>{title}</h1>,
  TopBell: () => null,
  UprightTop: () => null,
}));
vi.mock('./HomeAlso.tsx', () => ({
  HomeAlso: ({
    others,
    rowRef,
    onPress,
  }: {
    others: { id: string }[];
    rowRef: Ref<HTMLButtonElement>;
    onPress: () => void;
  }) => (
    <button ref={rowRef} data-testid="also" onClick={onPress}>
      {others.map(({ id }) => id).join(' ')}
    </button>
  ),
}));
vi.mock('./HomeEvents.tsx', () => ({
  HomeEvents: ({ titleRef }: { titleRef: Ref<HTMLElement> }) => (
    <i ref={titleRef} data-testid="events" />
  ),
}));
vi.mock('./HomeFirst.tsx', () => ({
  FirstSteps: () => <i data-testid="steps" />,
  NoEventsYet: () => <i data-testid="none" />,
}));
vi.mock('./HomeFolded.tsx', () => ({
  HomeFolded: ({
    up,
    onTall,
    onPress,
  }: {
    up: boolean;
    onTall: (tall: number) => void;
    onPress: () => void;
  }) => {
    page.folds = onTall;

    return up ? <button data-testid="folded" onClick={onPress} /> : null;
  },
}));
vi.mock('./HomeGreeting.tsx', () => ({
  HomeGreeting: ({ hello, next }: { hello: string; next: string | null }) => (
    <p data-testid="greeting">{[hello, next].join(' | ')}</p>
  ),
}));
vi.mock('./HomeNeeds.tsx', () => ({ HomeNeeds: () => <i data-testid="needs" /> }));
vi.mock('./HomeNow.tsx', () => ({
  HomeNow: ({ panel, asOf }: { panel: Panel; asOf: string | null }) => (
    <p data-testid="now">{[panel.event.name, asOf].join(' | ')}</p>
  ),
}));
vi.mock('./homePlaces.ts', () => ({
  BESIDE: 'side.',
  useHomePlaces: () => ({
    nodes: page.nodes,
    from: (key: string) => (node: object | null) => {
      if (node == null) page.nodes.delete(key);
      else page.nodes.set(key, node);
    },
  }),
}));
vi.mock('./HomeSide.tsx', () => ({ HomeSide: () => null }));
vi.mock('./HomeWeek.tsx', () => ({ HomeWeek: () => <i data-testid="week" /> }));

Object.assign(HTMLElement.prototype, { measureInWindow: () => undefined });

const box = document.createElement('div');
let root: Root;

const drawn = (name: string) => box.querySelector<HTMLElement>(`[data-testid="${name}"]`);
const draw = (state: StateName, holds = true, language: Language = 'en') =>
  act(() => root.render(<TodayHomeScreen state={state} language={language} holds={holds} />));
const lays = (name: string, y: number, height = 100) =>
  act(() => page.laid[name]?.({ nativeEvent: { layout: { y, height } } }));
const scrolls = (y: number) =>
  act(() =>
    page.scroll({ nativeEvent: { contentOffset: { y }, layoutMeasurement: { width: 375 } } }),
  );

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  Object.assign(page, { layout: 'phone', role: 'Owner', went: [], laid: {}, room: undefined });
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Today with nothing yet (sc-203809)', () => {
  it('shows an owner the way to a first event, and a member who can make one', () => {
    draw('first');
    expect(drawn('greeting')?.textContent).toBe('Welcome, Folake | Your first event starts here.');
    expect(drawn('steps')).not.toBeNull();
    expect(drawn('week')).toBeNull();

    act(() => root.unmount());
    root = createRoot(box);
    page.role = 'Member';
    draw('firstMember');
    expect(drawn('greeting')?.textContent).toBe('Welcome, Efe | ');
    expect(drawn('none')).not.toBeNull();
    expect(drawn('steps')).toBeNull();
  });

  it('is the same in an organisation with no events of its own, by the role there', () => {
    draw('planning', false);
    expect(drawn('steps')).not.toBeNull();

    page.role = 'Member';
    draw('planning', false);
    expect(drawn('none')).not.toBeNull();
  });

  it('gives a member the steps in another organisation where they may create', () => {
    page.role = 'Admin';
    draw('firstMember', false);
    expect(drawn('steps')).not.toBeNull();
    expect(drawn('none')).toBeNull();
  });

  it('goes by the role the state gives while no organisation is known', () => {
    page.role = null;
    draw('firstMember');
    expect(drawn('none')).not.toBeNull();
    expect(drawn('steps')).toBeNull();
  });
});

describe('Today as it is scrolled (sc-203809)', () => {
  it('names the page in the bar once the greeting has gone up', () => {
    draw('planning');
    lays('cover', 8, 160);
    scrolls(167);
    expect(box.querySelector('h1')?.textContent).toBe('');
    scrolls(168);
    expect(box.querySelector('h1')?.textContent).toBe('Today');
    expect(drawn('folded')).toBeNull();
    expect(page.covered()).toBe(0);
  });

  it('folds what is on now where its foot goes under the line, and goes back up from it', () => {
    draw('live');
    lays('cover', 8, 300);
    scrolls(249);
    expect(drawn('folded')).toBeNull();
    scrolls(250);
    expect(drawn('folded')).not.toBeNull();
    expect(page.covered()).toBe(58);

    act(() => drawn('folded')?.click());
    expect(page.went.at(-1)).toBe(0);
  });

  it('opens a state where it is drawn, with the room to be there, until it is touched', () => {
    draw('foldedNow');
    lays('under', 0, 700);
    lays('weekAt', 600);
    expect(page.went.at(-1)).toBe(600 - 58 - 8);
    expect(page.room).toBe(700 + 534 - 128);

    act(() => vi.advanceTimersByTime(1500));
    page.went.length = 0;
    act(() => page.grew());
    expect(page.went).toEqual([]);
  });

  it('opens an iPad on its cards under the folded line, and a planning day at its end on its side alone', () => {
    page.layout = 'landscape';
    draw('foldedNow');
    lays('cards', 330);
    expect(page.went.at(-1)).toBe(330 - 58 - 8);

    act(() => root.unmount());
    root = createRoot(box);
    draw('planningAfternoon');
    act(() => page.grew());
    expect(page.went.at(-1)).toBe('end');

    act(() => root.unmount());
    root = createRoot(box);
    Object.assign(page, { layout: 'tabletPortrait', went: [] });
    draw('planningAfternoon');
    act(() => page.grew());
    expect(page.went).toEqual([]);
  });
});

describe('the other live event, from over Now (sc-203809)', () => {
  const ROW = 'event.evt-open-evening-1';
  const row = document.createElement('div');
  row.id = ROW;
  const opensLive = (
    state: StateName,
    rowAt: [number, number] = [1060, 90],
    language: Language = 'en',
  ) => {
    page.nodes.set(ROW, row);
    page.at = { 'demo.todayHome.under': [90, 577], card: [900, 440], [ROW]: rowAt };
    page.focused.mockClear();
    page.said.length = 0;
    draw(state, true, language);
    lays('cover', 88, 300);
  };
  const comesToRest = (y: number) => {
    scrolls(y);
    act(() => vi.advanceTimersByTime(400));
  };

  it('stands on a phone alone, and only with another event on', () => {
    opensLive('twoLive');
    expect(drawn('also')?.textContent).toBe('evt-open-evening-1');
    act(() => root.unmount());
    root = createRoot(box);
    page.layout = 'landscape';
    draw('twoLive');
    expect(drawn('also')).toBeNull();
    act(() => root.unmount());
    root = createRoot(box);
    page.layout = 'phone';
    draw('live');
    expect(drawn('also')).toBeNull();
  });

  describe('as it ends with the page open', () => {
    const runsOn = (ms: number) => act(async () => vi.advanceTimersByTime(ms));
    const words = [
      ['en', 'Ire Events open evening has ended.'],
      ['es', 'Ire Events open evening ha terminado.'],
      ['fr', 'L’événement Ire Events open evening est terminé.'],
      ['pt', 'Ire Events open evening terminou.'],
    ] as const;
    const ends = [
      ...words.map(
        ([language, said]) => ['otherEnding', language, said, 'Adaeze & Tunde'] as const,
      ),
      ['leadEnding', 'en', 'Nkem’s book launch has ended.', 'Ire Events open evening'],
      ['leadEnding', 'es', 'Nkem’s book launch ha terminado.', 'Ire Events open evening'],
      [
        'leadEnding',
        'fr',
        'L’événement Nkem’s book launch est terminé.',
        'Ire Events open evening',
      ],
      ['leadEnding', 'pt', 'Nkem’s book launch terminou.', 'Ire Events open evening'],
    ] as const;

    it.each(words)(
      'takes a screen reader on it to the heading once (%s)',
      async (language, said) => {
        opensLive('otherEnding', undefined, language);
        page.reads = row;
        await runsOn(19_000);
        expect(drawn('also')).not.toBeNull();
        expect(page.focused).not.toHaveBeenCalled();
        await runsOn(1000);
        expect(drawn('also')).toBeNull();
        expect(page.focused.mock.calls.map(([to]) => to)).toEqual([drawn('events')]);
        expect(page.said).toEqual([said]);
        await runsOn(60_000);
        expect(page.said).toHaveLength(1);
      },
    );

    it.each(ends)(
      'takes a screen reader on Also live down to the heading once (%s, %s)',
      async (state, language, said, leads) => {
        opensLive(state, undefined, language);
        page.reads = drawn('also');
        await runsOn(20_000);
        expect(page.went).toEqual([900 - 90 - 58 - 8]);
        expect(drawn('also')).not.toBeNull();
        expect(page.focused).not.toHaveBeenCalled();

        page.at['card'] = [156, 440];
        scrolls(744);
        await runsOn(400);
        expect(page.focused.mock.calls.map(([to]) => to)).toEqual([drawn('events')]);
        expect(page.said).toEqual([said]);
        expect(drawn('also')).toBeNull();
        expect(drawn('now')?.textContent).toContain(leads);
        await runsOn(60_000);
        expect(page.focused).toHaveBeenCalledOnce();
        expect(page.said).toHaveLength(1);
      },
    );

    it('ends once where the app comes back to the front as the minute turns', async () => {
      opensLive('otherEnding');
      page.reads = row;
      await act(async () => {
        vi.advanceTimersByTime(20_000);
        page.appIs('active');
      });
      expect(drawn('also')).toBeNull();
      expect(page.focused).toHaveBeenCalledTimes(1);
      expect(page.said).toEqual(['Ire Events open evening has ended.']);
    });

    it('leaves a screen reader that is anywhere else, and says nothing', async () => {
      opensLive('otherEnding');
      page.reads = drawn('events');
      await runsOn(20_000);
      expect(drawn('also')).toBeNull();
      expect(page.focused).not.toHaveBeenCalled();
      expect(page.said).toEqual([]);
    });
  });

  it('brings Your events under the folded line and focuses the event’s own row', () => {
    opensLive('twoLive');
    act(() => drawn('also')?.click());
    expect(page.went).toEqual([900 - 90 - 58 - 8]);
    expect(page.focused).not.toHaveBeenCalled();
    page.at['card'] = [156, 440];
    page.at[ROW] = [316, 90];
    comesToRest(744);
    expect(page.focused.mock.calls).toEqual([[row]]);
  });

  it('allows from the first for a folded line that large text makes taller', () => {
    opensLive('twoLive');
    act(() => page.folds(181));
    act(() => drawn('also')?.click());
    expect(page.went).toEqual([900 - 90 - 181 - 8]);
  });

  it('goes on until a row further down stands whole over the fade', () => {
    opensLive('twoLive', [1400, 200]);
    act(() => drawn('also')?.click());
    expect(page.went).toEqual([1600 - (90 + 577 - 112 - 8)]);
  });

  it('focuses the heading where two others are counted', () => {
    opensLive('threeLive');
    act(() => drawn('also')?.click());
    page.at['card'] = [156, 440];
    comesToRest(744);
    expect(page.focused.mock.calls).toEqual([[drawn('events')]]);
  });

  it('drops a second press on the way, the folded line’s too, and takes a fresh one after', () => {
    opensLive('twoLive');
    act(() => drawn('also')?.click());
    scrolls(744);
    expect(page.tapGoesOn()).toBe(true);
    act(() => drawn('folded')?.click());
    expect(page.went).toEqual([744]);

    page.at['card'] = [156, 440];
    comesToRest(744);
    expect(page.tapGoesOn()).toBe(false);
    act(() => drawn('folded')?.click());
    expect(page.went.at(-1)).toBe(0);
  });

  it('leaves the page to a finger that drags it', () => {
    opensLive('twoLive');
    act(() => drawn('also')?.click());
    act(() => page.drags());
    comesToRest(300);
    expect(page.tapGoesOn()).toBe(false);
    expect(page.focused).not.toHaveBeenCalled();
  });
});

describe('Today with no connection (sc-203809)', () => {
  it('is read again by Try again: the band goes, and the panel’s line with it', () => {
    draw('offline');
    expect(drawn('band')?.textContent).toBe('Offline · as of 18:07');
    expect(drawn('now')?.textContent).toBe('Adaeze & Tunde’s wedding | Offline · as of 18:07');

    act(() => page.retry());
    expect(drawn('band')).not.toBeNull();
    act(() => vi.advanceTimersByTime(900));
    expect(drawn('band')).toBeNull();
    expect(drawn('now')?.textContent).toBe('Adaeze & Tunde’s wedding | ');
    expect(STATES.offline.asOf).not.toBeNull();
  });
});
