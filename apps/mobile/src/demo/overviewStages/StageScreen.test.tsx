// @vitest-environment jsdom
import type { ComponentProps, ReactNode } from 'react';
import { act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { reduce, shut } from '../writeToGuests/writeFlow.ts';
import { NOT_REPLIED, flowIn, writeHref } from '../writeToGuests/writeForEvent.ts';
import type { StageFrame } from './StageFrame.tsx';
import { OverviewStagesScreen } from './StageScreen.tsx';
import { hrefOf } from './overviewStagesRules.ts';
import { type Seen, arrive, eventOf, keepLetters, visitNow } from './overviewStagesVisit.ts';

const drawn = vi.hoisted(() => ({ frame: null as unknown, href: null as string | null }));

vi.mock('expo-router', () => ({
  router: { push: (href: string) => (drawn.href = href) },
}));
vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  useWindowDimensions: () => ({ fontScale: 1 }),
}));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }));
vi.mock('expo-localization', () => ({ getLocales: () => [{ languageTag: 'en-GB' }] }));
vi.mock('../../components/settingsShell.ts', () => ({
  useShell: () => ({ layout: 'phone', tell: () => undefined }),
}));
vi.mock('../events/Route.tsx', () => ({
  EventsShell: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('../events/EventEdits.tsx', () => ({ EditScreen: () => null }));
vi.mock('../events/MakeLiveAsk.tsx', () => ({ MakeLiveAsk: () => null, useMakeLive: () => ({}) }));
vi.mock('../../components/ReadOut.tsx', () => ({}));
vi.mock('../../components/TodayCover.tsx', () => ({ PHONE_TAB_BAR: 0, tabBarFoot: () => 0 }));
vi.mock('./StageCards.tsx', () => ({}));
vi.mock('./StageCover.tsx', () => ({}));
vi.mock('./StageCovering.tsx', () => ({
  useCovering: () => ({ panel: null }),
  useVisitEvent: ({ told }: Seen) => ({ told, setTold: () => undefined, bar: null }),
}));
vi.mock('./StageDoors.tsx', () => ({}));
vi.mock('./StageMarks.tsx', async () => ({ Grown: (await import('react')).createContext(1) }));
vi.mock('./StageToast.tsx', () => ({}));
vi.mock('./StageFrame.tsx', () => ({
  StageFrame: (props: ComponentProps<typeof StageFrame>) => {
    drawn.frame = props;

    return null;
  },
}));

let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(drawn, { frame: null, href: null });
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
