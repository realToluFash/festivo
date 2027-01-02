// @vitest-environment jsdom
import type { ComponentProps, PropsWithChildren, ReactNode, RefObject } from 'react';
import { act, useEffect } from 'react';
import type { ViewInstance } from 'react-native';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MAKING_MS } from '../events/MakeLive.ts';
import type { MakeLiveQuestion } from '../makeLiveQuestion/MakeLiveQuestion.tsx';
import { MAKING_SEEN_MS } from '../makeLiveQuestion/useMakeLiveQuestion.ts';
import type { StageFrame } from './StageFrame.tsx';
import { OverviewStagesScreen } from './StageScreen.tsx';
import { type StageState, WORDS } from './overviewStagesRules.ts';

const drawn = vi.hoisted(() => ({
  frame: null as unknown,
  frames: 0,
  tells: [] as string[],
  focused: [] as unknown[],
  question: null as unknown,
}));

vi.mock('expo-router', () => ({
  router: {},
  useFocusEffect: () => undefined,
  useNavigation: () => ({}),
}));
vi.mock('expo-localization', () => ({ getLocales: () => [{ languageTag: 'en-GB' }] }));
vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  useWindowDimensions: () => ({ width: 393, height: 852, fontScale: 1 }),
}));
vi.mock('react-native-safe-area-context', async () => ({
  SafeAreaInsetsContext: (await import('react')).createContext(null),
  useSafeAreaInsets: () => ({ top: 20, bottom: 0 }),
}));
vi.mock('../../components/settingsShell.ts', () => ({
  useShell: () => ({ layout: 'phone', tell: (words: string) => drawn.tells.push(words) }),
  useShellLayout: () => 'phone',
}));
vi.mock('../../components/ReadOut.tsx', () => ({}));
vi.mock('../../components/Screen.tsx', () => ({ SETTLED_MS: 500 }));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveKeysBack: (view: unknown) => drawn.focused.push(view),
}));
vi.mock('../../components/TodayCover.tsx', () => ({ PHONE_TAB_BAR: 64, tabBarFoot: () => 12 }));
vi.mock('../Behind.tsx', () => ({
  Behind: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('./StageForms.tsx', () => ({
  useEventForms: () => ({ openForm: () => undefined, forms: null, covered: false, fromTop: 0 }),
}));
vi.mock('../events/Route.tsx', () => ({
  EventsShell: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('../makeLiveQuestion/MakeLiveQuestion.tsx', () => ({
  MakeLiveQuestion: (props: ComponentProps<typeof MakeLiveQuestion>) => {
    drawn.question = props;

    return null;
  },
}));
vi.mock('./StageCards.tsx', () => ({}));
vi.mock('./StageCover.tsx', () => ({}));
vi.mock('./StageCopying.tsx', () => ({
  useCopying: () => ({ open: () => undefined, screen: null }),
}));
vi.mock('./StageCovering.tsx', async () => {
  const { useState } = await import('react');

  return {
    useCovering: () => ({ panel: null }),
    useVisitEvent: (seen: { told: object }) => {
      const [told, setTold] = useState(seen.told);

      return { told, setTold, bar: null };
    },
  };
});
vi.mock('./StageDoors.tsx', () => ({}));
vi.mock('./StageMarks.tsx', async () => ({ Grown: (await import('react')).createContext(1) }));
vi.mock('./HeldSpot.tsx', () => ({ HeldSpot: ({ children }: PropsWithChildren) => children }));
vi.mock('./StageStanding.tsx', () => ({
  useResume: () => ({ busy: false }),
}));
vi.mock('./StageToast.tsx', () => ({}));
vi.mock('./StageFrame.tsx', () => ({
  StageFrame: function Frame(props: ComponentProps<typeof StageFrame>) {
    const { neededRef } = props;
    useEffect(() => {
      drawn.frame = props;
    });
    useEffect(() => {
      drawn.frames += 1;
      (neededRef as RefObject<unknown>).current = 'Needed to go live';
    }, [neededRef]);

    return null;
  },
}));

let root: Root;
let host: HTMLElement;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  Object.assign(drawn, { frame: null, frames: 0, tells: [], focused: [], question: null });
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const frame = () => drawn.frame as ComponentProps<typeof StageFrame>;
const question = () => drawn.question as ComponentProps<typeof MakeLiveQuestion>;
const makeLive = { called: 'Make live' } as unknown as ViewInstance;
const open = (state: StageState, atEnd = false) =>
  act(() => root.render(<OverviewStagesScreen state={state} atEnd={atEnd} event={null} />));
const ask = (state: StageState) => {
  open(state);
  act(() => frame().open('makeLive', makeLive));
};
const confirm = () => {
  act(() => question().onConfirm());
  expect(question().ask.at).toBe('making');
  act(() => void vi.advanceTimersByTime(MAKING_MS));
};
const settle = () => act(() => void vi.advanceTimersByTime(500));

describe('Make live’s question (sc-190512)', () => {
  it.each([
    ['setup', 'Adaeze & Tunde’s wedding'],
    ['setupTobe', 'Adaeze & Tobe’s wedding'],
    ['setupLongWord', 'Oluwadamilare’s birthday'],
  ] as const)('is asked of %s’s event', (state, name) => {
    open(state);
    expect(question().ask.at).toBe('closed');
    ask(state);

    expect([question().ask.at, question().name]).toEqual(['asking', name]);
    expect(question().opener.current).toBe(makeLive);
  });

  it('goes back to the same draft at the same place', () => {
    ask('setup');
    const before = frame().event;
    act(() => question().onKeep());

    expect(question().ask.at).toBe('closed');
    expect(frame().event).toBe(before);
    expect([frame().fromTop, drawn.frames, drawn.tells]).toEqual([0, 1, []]);
  });

  it('publishes that event alone, says so, and has the page bring Send invitations into view', () => {
    ask('setupTobe');
    act(() => question().onConfirm());
    expect(frame().fromTop).toBe(0);
    act(() => void vi.advanceTimersByTime(MAKING_MS));

    expect([question().ask.at, frame().fromTop, drawn.tells]).toEqual([
      'closed',
      1,
      [WORDS.madeLive],
    ]);
    expect([frame().event.name, frame().event.stage]).toEqual([
      'Adaeze & Tobe’s wedding',
      'planning',
    ]);
    expect(frame().event.needs.rows[0]?.key).toBe('invite');
  });
});

describe('a draft that is no longer as it was asked about (sc-190512)', () => {
  it('stays a draft after a try that fails, and goes live at the next', () => {
    open('makeLiveFails');
    confirm();
    expect([question().ask.at, frame().event.stage, drawn.tells]).toEqual(['failed', 'setup', []]);
    confirm();
    expect([question().ask.at, frame().event.stage]).toEqual(['closed', 'planning']);
  });

  it('is asked about again under its new name before anything is made live', () => {
    open('makeLiveRenames');
    const { ask: before, name } = question();
    confirm();
    expect(question().name).toBe('Adaeze & Tunde’s white wedding');
    expect(question().name).not.toBe(name);
    expect(question().ask).not.toEqual(before);
    expect([question().ask.at, frame().event.stage, drawn.tells]).toEqual(['asking', 'setup', []]);
    confirm();
    expect([question().ask.at, frame().event.stage]).toEqual(['closed', 'planning']);
  });

  it('is shown live behind the app’s message where somebody else made it so', () => {
    open('makeLiveTaken');
    confirm();
    expect([question().ask.at, frame().event.stage, drawn.tells]).toEqual([
      'changed',
      'planning',
      [],
    ]);
    act(() => question().onKeep());
    settle();
    expect([question().ask.at, frame().event.stage]).toEqual(['closed', 'planning']);
    expect(drawn.focused).toEqual([]);
  });

  it.each([
    ['makeLiveHostGoes', 'addHost'],
    ['makeLiveEnds', 'changeDates'],
  ] as const)(
    '%s goes back to what it needs, in view and focused, with no toast',
    (state, step) => {
      open(state);
      act(() => question().onKeep());
      act(() => frame().open('makeLive', makeLive));
      expect(question().opener.current).toBe(makeLive);
      confirm();

      expect(question().ask.at).toBe('closed');
      expect(question().opener.current).toBeNull();
      expect([frame().event.stage, frame().event.setUp?.step]).toEqual(['setup', step]);
      expect([frame().fromTop, drawn.tells, drawn.focused]).toEqual([1, [], []]);
      settle();
      expect(drawn.focused).toEqual(['Needed to go live']);
    },
  );
});

describe('a link to the question', () => {
  it.each([
    ['makeLive', 'asking'],
    ['makeLiveMaking200', 'making'],
    ['makeLiveFailed200', 'failed'],
    ['makeLiveRenamed200', 'asking'],
    ['makeLiveByOther', 'changed'],
    ['setup', 'closed'],
  ] as const)('%s opens it %s', (state, at) => {
    open(state);

    expect(question().ask.at).toBe(at);
  });

  it.each(['makeLiveHostGone', 'setupEndedAsked'] as const)(
    '%s opens where the question has closed on what the draft needs',
    (state) => {
      open(state);
      settle();

      expect([question().ask.at, frame().fromTop, drawn.tells]).toEqual(['closed', 1, []]);
      expect(drawn.focused).toEqual(['Needed to go live']);
    },
  );

  it('at its end opens the question there, and not the page', () => {
    open('makeLive', true);
    expect([question().atEnd, frame().atEnd]).toEqual([true, false]);
    open('setup', true);
    expect([question().ask.at, frame().atEnd]).toEqual(['closed', true]);
  });

  it('keeps Making live… long enough to be looked at, and then answers', () => {
    open('makeLiveMaking200');
    act(() => question().onKeep());
    act(() => question().onConfirm());
    act(() => void vi.advanceTimersByTime(MAKING_SEEN_MS - 1));
    expect(question().ask.at).toBe('making');
    act(() => void vi.advanceTimersByTime(1));

    expect([question().ask.at, frame().event.stage]).toEqual(['closed', 'planning']);
    expect(drawn.tells).toEqual([WORDS.madeLive]);
  });
});
