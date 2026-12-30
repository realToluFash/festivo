// @vitest-environment jsdom
import { type ReactNode, type Ref, act, useImperativeHandle } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Panel } from './todayHomeRules.ts';
import { STATES, type StateName } from './todayHomeStates.ts';
import { TodayHomeScreen } from './TodayHomeScreen.tsx';

interface Drawn {
  children?: ReactNode;
  testID?: string;
  onLayout?: (event: object) => void;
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
}));

vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ children, testID, onLayout }: Drawn) => {
    if (testID != null && onLayout != null) page.laid[testID.split('.').at(-1) ?? ''] = onLayout;

    return <div data-testid={testID}>{children}</div>;
  },
  useWindowDimensions: () => ({ fontScale: 1 }),
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 34, left: 0, right: 0 }),
}));
vi.mock('../../components/intoView.ts', () => ({ SETTLED_MS: 50 }));
vi.mock('../../components/ReadOut.tsx', () => ({ useReadOut: () => undefined }));
vi.mock('../../components/screenReaderFocus.ts', () => ({ moveScreenReaderFocus: vi.fn() }));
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
    contentContainerStyle: { minHeight },
  }: {
    ref: Ref<object>;
    children: ReactNode;
    onScroll: typeof page.scroll;
    onContentSizeChange: (wide: number, tall: number) => void;
    covered: () => number;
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
      room: minHeight,
    });

    return <main>{children}</main>;
  },
  PhoneFoot: ({ children }: Drawn) => children,
  TabFade: () => null,
}));
vi.mock('../settings/Frame.tsx', () => ({ Landscape: ({ children }: Drawn) => children }));
vi.mock('../TopBars.tsx', () => ({
  PhoneTabs: () => null,
  PhoneTop: ({ title }: { title: string | null }) => <h1>{title}</h1>,
  TopBell: () => null,
  UprightTop: () => null,
}));
vi.mock('./HomeEvents.tsx', () => ({ HomeEvents: () => <i data-testid="events" /> }));
vi.mock('./HomeFirst.tsx', () => ({
  FirstSteps: () => <i data-testid="steps" />,
  NoEventsYet: () => <i data-testid="none" />,
}));
vi.mock('./HomeFolded.tsx', () => ({
  HomeFolded: ({ onPress }: { onPress: () => void }) => (
    <button data-testid="folded" onClick={onPress} />
  ),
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
  useHomePlaces: () => ({ nodes: new Map(), from: () => undefined }),
}));
vi.mock('./HomeSide.tsx', () => ({ HomeSide: () => null }));
vi.mock('./HomeWeek.tsx', () => ({ HomeWeek: () => <i data-testid="week" /> }));
vi.mock('./useTodayClock.ts', () => ({
  useTodayClock: (at: string) => new Date(at),
}));

const box = document.createElement('div');
let root: Root;

const drawn = (name: string) => box.querySelector<HTMLElement>(`[data-testid="${name}"]`);
const draw = (state: StateName, holds = true) =>
  act(() => root.render(<TodayHomeScreen state={state} language="en" holds={holds} />));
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
