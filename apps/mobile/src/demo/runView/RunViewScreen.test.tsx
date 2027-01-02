// @vitest-environment jsdom
import { type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Behind } from '../events/EventFrame.tsx';
import type { Shown } from '../events/EventsModel.ts';
import type { AreaKey } from '../events/EventsSample.ts';
import { openedFrom } from '../openedFrom.ts';
import { TOLD, shownSample } from '../overviewStages/overviewStagesSample.ts';
import { arrive } from '../overviewStages/overviewStagesVisit.ts';
import { homeRunHref } from '../todayHome/homeRun.ts';
import { STATES, type StateName } from '../todayHome/todayHomeStates.ts';
import { RUN_STATES } from './runViewModel.ts';
import { RunViewRoute } from './RunViewScreen.tsx';

interface Drawn {
  children?: ReactNode;
  testID?: string;
  style?: { flexDirection?: string } | ({ flexDirection?: string } | false)[];
}
interface Frame {
  event: Shown;
  now: Date;
  behind?: Behind;
  without?: AreaKey;
  phoneBack?: { label: string };
  onArea: (area: AreaKey) => void;
}

const page = vi.hoisted(() => ({
  kind: 'phone',
  fontScale: 1,
  link: {} as Record<string, string>,
  frame: null as unknown,
  toArea: vi.fn(),
  goBack: vi.fn(),
  toMenu: vi.fn(),
  toGuests: vi.fn(),
}));

vi.mock('expo-router', () => ({
  useRoute: () => ({ key: 'page' }),
  router: { dismissTo: vi.fn() },
  useLocalSearchParams: () => page.link,
}));
vi.mock('react-native', () => {
  const Box = ({ children, testID, style }: Drawn) => (
    <div data-testid={testID} data-flows={Object.assign({}, ...[style].flat()).flexDirection}>
      {children}
    </div>
  );

  return {
    Platform: { OS: 'ios' },
    Pressable: Box,
    ScrollView: Box,
    StyleSheet: { create: (styles: unknown) => styles },
    View: Box,
    useWindowDimensions: () => ({ fontScale: page.fontScale }),
  };
});
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 34, left: 0, right: 0 }),
}));
vi.mock('../../components/Buttons.tsx', () => ({
  PrimaryButton: ({ label }: { label: string }) => <button>{label}</button>,
  SecondaryButton: ({ label }: { label: string }) => <button>{label}</button>,
}));
vi.mock('../../components/ReadOut.tsx', () => ({ useReadOut: () => undefined }));
vi.mock('../../components/screenReaderFocus.ts', () => ({ moveScreenReaderFocus: vi.fn() }));
vi.mock('../../components/SettingsParts.tsx', () => ({
  NameOrBack: ({ plain, testID }: { plain: string; testID: string }) => (
    <button data-testid={testID}>{plain}</button>
  ),
}));
vi.mock('../../components/Text.tsx', () => ({
  Text: ({ children }: Drawn) => <span>{children} </span>,
}));
vi.mock('../../components/TodayCover.tsx', () => ({ PHONE_TAB_BAR: 64 }));
vi.mock('../../layout/useLayout.ts', () => ({
  useLayout: () => ({ kind: page.kind, width: 1180 }),
}));
vi.mock('../../reducedMotion.ts', () => ({ useReducedMotion: () => true }));
vi.mock('../../steps/Lines.tsx', () => ({ DemoOnly: () => null }));
vi.mock('../DemoScreen.tsx', () => ({ goBack: page.goBack }));
vi.mock('../events/EventFrame.tsx', () => ({
  BellRow: ({ children }: Drawn) => children,
  EventBellAt: { Provider: ({ children }: Drawn) => children },
  EventFrame: ({ children, ...frame }: Frame & Drawn) => {
    page.frame = frame;

    return <main>{children}</main>;
  },
  useFrameWord: () => (key: string) => key,
}));
vi.mock('../overviewStages/useStageBell.tsx', () => ({ useStageBell: () => null }));
vi.mock('../overviewStages/useEventWays.ts', () => ({
  useEventWays: () => ({ Menu: page.toMenu }),
  useToGuests: () => page.toGuests,
}));
vi.mock('../events/Route.tsx', () => ({ EventsShell: ({ children }: Drawn) => children }));
vi.mock('../night/NightScreen.tsx', () => ({
  RUN_NOW: new Date('2026-11-06T16:10:00Z'),
  RUN_SHOWN: { name: 'the sample' },
  toArea: page.toArea,
}));
vi.mock('../queue/QueueParts.tsx', () => ({ Glyph: () => null }));

const box = document.createElement('div');
const back = vi.fn();
let root: Root;
let letGo: () => void;

const frame = () => page.frame as Frame;
const drawn = (name: string) => box.querySelector<HTMLElement>(`[data-testid="${name}"]`);
const words = () => box.textContent?.replaceAll(/\s+/gu, ' ');
const eachWord = () => words()?.replaceAll('→ ', '').trim().split(' ').sort();

function draw(link: Record<string, string>, kind = 'phone') {
  Object.assign(page, { link, kind });
  act(() => root.render(<RunViewRoute />));
}

function openFromToday(state: StateName, kind?: string) {
  const { at, events } = STATES[state];
  const href = homeRunHref(state, events[0]!, new Date(at));
  draw(Object.fromEntries(new URL(href, 'https://demo.invalid').searchParams), kind);
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.clearAllMocks();
  page.fontScale = 1;
  letGo = openedFrom.keep({ under: () => ({ screen: 'today', pages: 1 }), back });
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  letGo();
  vi.unstubAllGlobals();
});

describe('the Run view opened from Today (sc-203809)', () => {
  it('has the event, the programme and the hour Today had', () => {
    openFromToday('late');

    expect(words()).toContain('Now 20:42');
    expect(words()).toContain('Main 12 min behind NOW Speeches Now Started 20:04 · planned 19:50');
    expect(words()).toContain('NEXT First dance 20:30 → about 20:42');
    expect(words()).not.toContain('Garden terrace');
    expect(frame().event).toMatchObject({
      name: 'Adaeze & Tunde’s wedding',
      startsAt: '2026-11-05T17:00:00Z',
    });
    expect(frame().now).toEqual(new Date(STATES.late.at));
  });

  it.each(['phone', 'tabletPortrait', 'tabletLandscape'])(
    'has one way back on a %s, named Today, and it goes to the Today under it',
    (kind) => {
      openFromToday('late', kind);

      expect(frame().phoneBack).toBeUndefined();
      expect(drawn('run.back')).toBeNull();
      expect(frame().behind).toMatchObject({ name: 'today', heard: 'backTo:today' });
      frame().behind?.onPress();
      expect(back).toHaveBeenCalledExactlyOnceWith(1);
    },
  );

  it('gives each line of a phone the whole width at the large text sizes, and says no more there', () => {
    openFromToday('late');
    const usual = eachWord();
    expect(drawn('run.head')?.dataset.flows).toBe('row');
    expect(words()).toContain('No owner yet');
    page.fontScale = 1.786;
    openFromToday('late');

    expect(drawn('run.head')?.dataset.flows).toBe('column');
    expect(eachWord()).toEqual(usual);
    openFromToday('late', 'tabletPortrait');
    expect(words()).toContain('Welcome drinks');
    expect(words()?.match(/No owner yet/gu)?.length).toBeGreaterThan(2);
  });

  it('stays where it is for Schedule, which has no page under it, and leaves for the other areas', () => {
    openFromToday('late');
    frame().onArea('schedule');
    expect(page.toArea).not.toHaveBeenCalled();
    frame().onArea('guests');
    expect(page.toArea).toHaveBeenCalledExactlyOnceWith('guests');
  });

  it('offers no choice of track where there is one', () => {
    openFromToday('between');

    expect(words()).toContain('Nothing is on');
    expect(box.querySelector('[data-testid^="run.track."]')).toBeNull();
  });
});

describe('the Run view opened from the event’s Schedule (sc-190507)', () => {
  const openFromSchedule = (kind?: string) => draw({ event: 'evt-wed-4' }, kind);
  beforeEach(() => void arrive('planning', null));

  it.each(['phone', 'tabletPortrait', 'tabletLandscape'])(
    'keeps the event as its Schedule has it and its opener beside Back to event, on a %s',
    (kind) => {
      openFromSchedule(kind);

      expect(frame().now).toEqual(new Date(TOLD.planning.now));
      expect(frame().event).toEqual(shownSample(TOLD.planning));
      expect(frame().behind).toMatchObject({ name: 'today', heard: 'backTo:today' });
      expect(frame().phoneBack).toMatchObject({ label: 'Back to event' });
    },
  );

  it.each([
    ['dayThreeKinds', 'seating'],
    ['planning', undefined],
  ] as const)('leaves out the area its reader has no part in, in %s', (state, without) => {
    arrive(state, null);
    draw({ event: TOLD[state].event.id });

    expect(frame().without).toBe(without);
  });

  it('has started nothing yet, at the event’s own hour', () => {
    openFromSchedule();

    expect(words()).toContain('Nothing is on');
    expect(words()).not.toContain('Now 19:10');
  });

  it('goes back for Schedule, and to the event’s own pages for its other areas', () => {
    openFromSchedule();
    frame().onArea('schedule');
    expect(page.goBack).toHaveBeenCalledOnce();
    frame().onArea('menu');
    frame().onArea('guests');
    expect([page.toMenu, page.toGuests].map((way) => way.mock.calls.length)).toEqual([1, 1]);
    expect(page.toArea).not.toHaveBeenCalled();
  });
});

describe('the Run view at its own links', () => {
  it('keeps its sample, both tracks and its way back to the event', () => {
    draw({ state: 'behind' }, 'tabletPortrait');

    expect(words()).toContain(`Now ${RUN_STATES.behind.clock}`);
    expect(words()).toContain('Garden terrace');
    expect(words()).toContain('Main hall');
    expect(frame()).toMatchObject({
      event: { name: 'the sample' },
      phoneBack: { label: 'Back to event' },
    });
    expect(frame().behind).toBeUndefined();
    expect(drawn('run.back')?.textContent).toBe('Back to event');
    frame().onArea('schedule');
    expect(page.toArea).toHaveBeenCalledExactlyOnceWith('schedule');
  });

  it('keeps the choice of its two tracks on a phone', () => {
    draw({});

    expect(box.querySelectorAll('[data-testid^="run.track."]')).toHaveLength(2);
  });
});
