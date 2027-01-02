// @vitest-environment jsdom
import { type ComponentType, type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { Behind } from '../events/EventFrame.tsx';
import { NightRoute } from '../night/NightScreen.tsx';
import { openedFrom } from '../openedFrom.ts';
import { TOLD } from '../overviewStages/overviewStagesSample.ts';
import { arrive } from '../overviewStages/overviewStagesVisit.ts';
import { allDatesOf } from './AllDatesModel.ts';
import { AllDatesRoute } from './AllDatesScreen.tsx';

const page = vi.hoisted(() => ({
  frame: null as {
    behind?: Behind;
    phoneBack?: { label: string };
    event?: { name: string };
    now?: Date;
    onArea?: (area: string) => void;
  } | null,
  link: {} as Record<string, string>,
  toMenu: vi.fn(),
  goBack: vi.fn(),
}));

vi.mock('expo-router', () => ({
  useRoute: () => ({ key: 'page' }),
  router: {},
  useLocalSearchParams: () => page.link,
}));
vi.mock('react-native', () => ({
  Platform: { OS: 'ios', select: (of: { ios?: unknown }) => of.ios },
  StyleSheet: { create: (styles: unknown) => styles, hairlineWidth: 1 },
  Modal: () => null,
  Pressable: () => null,
  ScrollView: () => null,
  View: () => null,
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('expo-localization', () => ({ getLocales: () => [{ languageTag: 'en-GB' }] }));
vi.mock('../events/EventFrame.tsx', () => ({
  BellRow: () => null,
  EventBellAt: { Provider: ({ children }: { children: ReactNode }) => children },
  EventFrame: (frame: object) => {
    page.frame = frame;

    return null;
  },
  useFrameWord: () => (key: string) => key,
}));
vi.mock('../events/Route.tsx', () => ({
  EventsShell: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('../../layout/useLayout.ts', () => ({ useLayout: () => ({ kind: 'tabletLandscape' }) }));
vi.mock('../../components/Buttons.tsx', () => ({ SecondaryButton: () => null }));
vi.mock('../../components/EscapeAsBack.tsx', () => ({ EscapeAsBack: () => null }));
vi.mock('../../components/ReadOut.tsx', () => ({ useReadOut: () => undefined }));
vi.mock('../../components/Screen.tsx', () => ({ SETTLED_MS: 0 }));
vi.mock('../../components/SettingsParts.tsx', () => ({ NameOrBack: () => null }));
vi.mock('../../components/Skeleton.tsx', () => ({ Arrived: () => null }));
vi.mock('../../components/Text.tsx', () => ({ Text: () => null }));
vi.mock('../../components/Timeline.tsx', () => ({
  MilestoneRow: () => null,
  OwnerKey: () => null,
}));
vi.mock('../../components/Toast.tsx', () => ({ Toast: () => null }));
vi.mock('../../components/TodayCover.tsx', () => ({ PHONE_TAB_BAR: 64 }));
vi.mock('../../components/cardFrame.ts', () => ({ cardFrame: () => null }));
vi.mock('../../components/screenReaderFocus.ts', () => ({ moveScreenReaderFocus: vi.fn() }));
vi.mock('../../steps/Lines.tsx', () => ({ DemoOnly: () => null }));
vi.mock('../../updateRequired.ts', () => ({ useModalOpen: () => undefined }));
vi.mock('../DemoScreen.tsx', () => ({ goBack: page.goBack }));
vi.mock('../overviewStages/useStageBell.tsx', () => ({ useStageBell: () => null }));
vi.mock('../overviewStages/useEventWays.ts', () => ({
  useEventWays: () => ({ Menu: page.toMenu }),
  useToGuests: () => vi.fn(),
}));
vi.mock('../night/LockScreenCard.tsx', () => ({ RunCardView: () => null }));
vi.mock('../night/MoveSheet.tsx', () => ({ MoveSheet: () => null }));
vi.mock('../queue/QueueParts.tsx', () => ({ Glyph: () => null }));

const back = vi.fn();
let root: Root;
let letGo: () => void;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  back.mockReset();
  page.frame = null;
  page.link = {};
  letGo = openedFrom.keep({ under: () => ({ screen: 'today', pages: 2 }), back });
  root = createRoot(document.createElement('div'));
});
afterEach(() => {
  act(() => root.unmount());
  letGo();
  vi.unstubAllGlobals();
});

it.each<[string, ComponentType]>([
  ['All dates', AllDatesRoute],
  ['Night', NightRoute],
])('%s keeps the event’s opener in the sidebar, beside Back to event (sc-190507)', (_, Page) => {
  act(() => root.render(<Page />));

  expect(page.frame?.phoneBack?.label).toBe('Back to event');
  expect(page.frame?.behind).toMatchObject({ name: 'today', heard: 'backTo:today' });
  page.frame?.behind?.onPress();
  expect(back).toHaveBeenCalledExactlyOnceWith(2);
});

it('All dates from an event’s Overview keeps that event, its minute and its areas (sc-190507)', () => {
  arrive('planning', null);
  page.link = { event: 'evt-wed-4' };
  act(() => root.render(<AllDatesRoute />));

  expect(page.frame).toMatchObject({
    event: { name: TOLD.planning.event.name },
    now: new Date(TOLD.planning.now),
    behind: { name: 'today' },
  });
  page.frame?.onArea?.('menu');
  expect(page.toMenu).toHaveBeenCalledOnce();
  page.frame?.onArea?.('overview');
  expect(page.goBack).toHaveBeenCalledOnce();
});

it('All dates open on an event starts again on what the next link asks for (sc-190507)', () => {
  arrive('planning', null);
  page.link = { event: 'evt-wed-4' };
  act(() => root.render(<AllDatesRoute />));
  const wedding = page.frame?.event?.name;
  page.link = { state: 'live' };
  act(() => root.render(<AllDatesRoute />));

  expect(wedding).toBe(TOLD.planning.event.name);
  expect(page.frame?.event?.name).toBe(allDatesOf('live', undefined).shown.name);
  expect(page.frame?.event?.name).not.toBe(wedding);
});
