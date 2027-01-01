// @vitest-environment jsdom
import type { ComponentProps, ReactNode } from 'react';
import { act, useContext } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { reduce, shut } from '../writeToGuests/writeFlow.ts';
import { NOT_REPLIED, flowIn, writeHref } from '../writeToGuests/writeForEvent.ts';
import type { StageFrame } from './StageFrame.tsx';
import { Grown } from './StageMarks.tsx';
import { OverviewStagesScreen } from './StageScreen.tsx';
import { hrefOf } from './overviewStagesRules.ts';
import { type Seen, arrive, eventOf, keepLetters, visitNow } from './overviewStagesVisit.ts';

const drawn = vi.hoisted(() => ({
  frame: null as unknown,
  href: null as string | null,
  routes: [] as { name: string; params?: object }[],
  dismissed: 0,
  layout: 'phone',
  boxes: [] as unknown[],
  top: 0,
  textScale: 0,
  aimed: false,
  statusRef: { current: null },
  coverRef: null as unknown,
  open: (_to: string): void => undefined,
}));

vi.mock('expo-router', () => ({
  router: {
    push: (href: string) => (drawn.href = href),
    dismiss: (pages: number) => (drawn.dismissed += pages),
  },
  useFocusEffect: () => undefined,
  useNavigation: () => ({ getState: () => ({ routes: drawn.routes }) }),
}));
vi.mock('../../components/Screen.tsx', () => ({ SETTLED_MS: 0 }));
vi.mock('../../components/screenReaderFocus.ts', () => ({ moveScreenReaderFocus: vi.fn() }));
vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ children, style }: { children: ReactNode; style: unknown }) => {
    drawn.boxes.push(style);

    return children;
  },
  useWindowDimensions: () => ({ fontScale: 1.25 }),
}));
vi.mock('react-native-safe-area-context', async () => {
  const { createContext, useContext: read } = await import('react');
  const SafeAreaInsetsContext = createContext({ top: 59, bottom: 34 });

  return { SafeAreaInsetsContext, useSafeAreaInsets: () => read(SafeAreaInsetsContext) };
});
vi.mock('expo-localization', () => ({ getLocales: () => [{ languageTag: 'en-GB' }] }));
vi.mock('../../components/settingsShell.ts', () => ({
  useShell: () => ({ layout: drawn.layout, tell: () => undefined }),
}));
vi.mock('../events/Route.tsx', () => ({
  EventsShell: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('../Behind.tsx', () => ({
  Behind: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('./StageForms.tsx', () => ({
  useEventForms: () => ({ openForm: () => undefined, forms: null, covered: false, fromTop: 0 }),
}));
vi.mock('../makeLiveQuestion/MakeLiveQuestion.tsx', () => ({ MakeLiveQuestion: () => null }));
vi.mock('../../components/ReadOut.tsx', () => ({}));
vi.mock('../../components/TodayCover.tsx', () => ({ PHONE_TAB_BAR: 0, tabBarFoot: () => 0 }));
vi.mock('./StageCards.tsx', () => ({
  ...{ ComingUpCard: () => null, FiguresCard: () => null },
  NeedsCard: ({ open }: { open: (to: string) => void }) => {
    drawn.open = open;

    return null;
  },
}));
vi.mock('./StageCover.tsx', () => ({
  StageCover: ({ statusRef }: { statusRef: unknown }) => {
    drawn.coverRef = statusRef;

    return null;
  },
}));
vi.mock('./StageCovering.tsx', () => ({
  useCovering: () => ({ panel: null }),
  useVisitEvent: ({ told }: Seen) => ({ told, setTold: () => undefined, bar: null }),
}));
vi.mock('./StageDoors.tsx', () => ({ DoorsCard: () => null, GuestsCard: () => null }));
vi.mock('./StageMarks.tsx', async () => ({ Grown: (await import('react')).createContext(1) }));
vi.mock('./StageStanding.tsx', () => ({
  StageStanding: () => null,
  useResume: () => ({
    ...{ busy: false, statusRef: drawn.statusRef },
    aimedAtResume: () => drawn.aimed,
  }),
}));
vi.mock('./StageToast.tsx', () => ({}));
vi.mock('./StageFrame.tsx', () => ({
  StageFrame: (props: ComponentProps<typeof StageFrame>) => {
    drawn.frame = props;
    drawn.top = useSafeAreaInsets().top;
    drawn.textScale = useContext(Grown) * useWindowDimensions().fontScale;

    return null;
  },
}));

let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(drawn, { frame: null, href: null, routes: [], dismissed: 0 });
  Object.assign(drawn, { layout: 'phone', boxes: [], aimed: false, coverRef: null });
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

const frame = () => drawn.frame as ComponentProps<typeof StageFrame>;

it('opens the event’s own message box from the bar once something was written in it (sc-190522)', () => {
  const event = eventOf('planning');
  arrive('planning', null);
  act(() => root.render(<OverviewStagesScreen state="planning" atEnd={false} event={null} />));

  act(() => frame().onMessages());
  expect(drawn.href).toBe(hrefOf('messages', null));

  const reminder = flowIn(visitNow(), event, NOT_REPLIED);
  keepLetters(event, shut(reduce(reminder, { do: 'write', part: { title: 'Please reply' } })));
  act(() => frame().onMessages());
  expect(drawn.href).toBe(writeHref(event, null, 'en'));

  act(() => frame().open('messages'));
  expect(drawn.href).toBe(hrefOf('messages', null));
});

it('goes back to the event’s message box where one is open behind it, and not to another event’s', () => {
  const box = (event: string) => ({ name: 'write-to-guests', params: { event } });
  arrive('planning', null);
  drawn.routes = [box(eventOf('dayLarge')), { name: 'overview-stages' }];
  act(() => root.render(<OverviewStagesScreen state="planning" atEnd={false} event={null} />));
  act(() => frame().onMessages());
  expect([drawn.dismissed, drawn.href]).toEqual([0, hrefOf('messages', null)]);

  Object.assign(drawn, { href: null });
  drawn.routes = [box(eventOf('planning')), { name: 'people' }, { name: 'overview-stages' }];
  act(() => frame().onMessages());
  expect([drawn.dismissed, drawn.href]).toEqual([2, null]);
});

it.each([
  ['setupNameKept', 564],
  ['setupNameGoes', 562],
] as const)('draws %s in its own window on a phone, at twice the text', (state, height) => {
  act(() => root.render(<OverviewStagesScreen state={state} atEnd={false} event={null} />));

  expect(drawn.boxes.flat()).toContainEqual({ width: 360, height });
  expect([drawn.top, drawn.textScale]).toEqual([24, 2]);
});

it('draws a state with a window as any other on an iPad', () => {
  drawn.layout = 'portrait';
  act(() => root.render(<OverviewStagesScreen state="setupNameKept" atEnd={false} event={null} />));

  expect([drawn.top, drawn.textScale]).toEqual([59, 1.25]);
});

const drawPage = () => {
  act(() => root.render(<OverviewStagesScreen state="planning" atEnd={false} event={null} />));
  const { children } = frame();
  act(() => root.render(children));
};

it('opens nothing from a tap that was aimed at Resume, and what is tapped otherwise (sc-204075)', () => {
  drawPage();
  drawn.aimed = true;
  act(() => drawn.open('guests'));
  expect(drawn.href).toBeNull();

  drawn.aimed = false;
  act(() => drawn.open('guests'));
  expect(drawn.href).not.toBeNull();
});

it('gives the cover the place a screen reader is taken to once Resume lands (sc-204075)', () => {
  drawPage();

  expect(drawn.coverRef).toBe(drawn.statusRef);
});
