// @vitest-environment jsdom
import { type ComponentProps, type ReactNode, act } from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { BellPlace } from '../messages/BellPlace.tsx';
import { stateOf } from '../guestList/guestListRules.ts';
import type { SeatingRoomPhone } from '../seatingRoom/SeatingRoomPhone.tsx';
import { SeatingRoomScreen } from '../seatingRoom/SeatingRoomScreen.tsx';
import { guestsIn, seatsIn, visitNow } from './overviewStagesVisit.ts';

interface BoxProps {
  children?: ReactNode;
  testID?: string;
  onPress?: () => void;
}

const app = vi.hoisted(() => ({
  went: [] as string[],
  listeners: [] as (() => boolean)[],
  /** Each effect of the page in front, in the order the page mounted it. */
  focused: new Map<object, { run: () => void | (() => void); stop: void | (() => void) }>(),
  bell: false,
  floor: null as unknown,
  act: (_: unknown) => undefined as void,
}));
const { Box } = vi.hoisted(() => ({
  Box: ({ children, testID, onPress }: BoxProps) => (
    <div data-testid={testID} onClick={onPress}>
      {children}
    </div>
  ),
}));

vi.mock('expo-router', async () => {
  const { useEffect } = await import('react');
  const navigation = { setOptions: () => undefined, getParent: () => null, getState: () => null };

  return {
    router: { dismissTo: (href: string) => void app.went.push(href) },
    useNavigation: () => navigation,
    useRoute: () => ({ key: 'page' }),
    useFocusEffect: (run: () => void | (() => void)) =>
      useEffect(() => {
        const one = { run, stop: run() };
        app.focused.set(one, one);

        return () => {
          one.stop?.();
          app.focused.delete(one);
        };
      }, [run]),
  };
});
vi.mock('react-native', () => ({
  Animated: { Value: class {} },
  BackHandler: {
    addEventListener: (_: string, pressed: () => boolean) => {
      app.listeners.push(pressed);

      return { remove: () => void app.listeners.splice(app.listeners.indexOf(pressed), 1) };
    },
  },
  PanResponder: { create: () => ({ panHandlers: {} }) },
  Platform: { OS: 'android', select: ({ android }: { android?: unknown }) => android },
  Pressable: Box,
  StyleSheet: { create: (styles: unknown) => styles, hairlineWidth: 1 },
  View: Box,
  useWindowDimensions: () => ({ fontScale: 1 }),
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0 }),
}));
vi.mock('../../components/Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('../../components/ReadOut.tsx', () => ({
  useReadOut: () => undefined,
  readOut: () => undefined,
}));
vi.mock('../../components/Screen.tsx', () => ({ SETTLED_MS: 0 }));
vi.mock('../../components/Summary.tsx', () => ({}));
vi.mock('../../components/screenReaderFocus.ts', () => ({ moveScreenReaderFocus: vi.fn() }));
vi.mock('../../components/settingsShell.ts', () => ({
  useShell: () => ({ layout: 'phone', tell: () => undefined, openSection: () => undefined }),
  useShellLayout: () => 'phone',
}));
vi.mock('../../components/Text.tsx', async () => ({
  TitleCap: (await import('react')).createContext<number | null>(null),
}));
vi.mock('../../components/TodayCover.tsx', () => ({ PHONE_TAB_BAR: 60, tabBarFoot: () => 0 }));
vi.mock('../../layout/useLayout.ts', () => ({ useWindowFrame: () => ({ width: 390 }) }));
vi.mock('../Behind.tsx', () => ({ Behind: Box }));
vi.mock('../OfflineBandBox.tsx', () => ({ useBrokenAtDot: () => ({ fitted: true, drawn: null }) }));
vi.mock('../assistant/AssistantState.tsx', () => ({ AssistantProvider: Box }));
vi.mock('../assistant/assistantModel.ts', () => ({ startOf: () => ({}) }));
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({ jewelled: () => ({}) }));
vi.mock('../events/EventFrame.tsx', () => ({
  EventBar: () => null,
  MoreSheet: () => null,
  useFrameWord: () => (key: string) => key,
}));
vi.mock('../events/Route.tsx', () => ({ EventsShell: Box }));
vi.mock('../menuSettles.ts', () => ({ openOnceSettled: () => undefined }));
vi.mock('../messages/BellPlace.tsx', () => ({
  BellPlace: ({ open }: ComponentProps<typeof BellPlace>) => {
    app.bell = open;

    return null;
  },
}));
vi.mock('../phoneFoot.tsx', () => ({ PhoneFoot: Box }));
vi.mock('./AreaOfEvent.tsx', () => ({ AreaOfEvent: () => null }));
vi.mock('./StageMarks.tsx', () => ({
  BarWords: Box,
  Dots: () => null,
  Mark: () => null,
  Words: Box,
  useTextScale: () => 1,
}));
vi.mock('./useAssistantWord.ts', () => ({
  useAssistantWord: () => ({ worded: true, widthOf: () => undefined }),
}));
vi.mock('../seatingRoom/SeatingPadPage.tsx', () => ({ SeatingPadPage: () => null }));
vi.mock('../seatingRoom/SeatingRoomAdd.tsx', () => ({ AddSheet: () => null }));
vi.mock('../seatingRoom/SeatingRoomAsk.tsx', () => ({ ShortAsk: () => null, SwapAsk: () => null }));
vi.mock('../seatingRoom/SeatingRoomBar.tsx', () => ({
  PassingBar: () => null,
  StayingBar: () => null,
  TWICE: 2,
}));
vi.mock('../seatingRoom/SeatingRoomCurrent.tsx', () => ({ CurrentSeats: () => null }));
vi.mock('../seatingRoom/SeatingRoomNeeds.tsx', () => ({ PickedNeeds: () => null }));
vi.mock('../seatingRoom/SeatingRoomSeats.tsx', () => ({ SeatsSheet: () => null }));
vi.mock('../seatingRoom/SeatingRoomStart.tsx', () => ({ StartSheet: () => null }));
vi.mock('../seatingRoom/SeatingRoomPhone.tsx', () => ({
  SeatingRoomPhone: ({ floor, act: step }: ComponentProps<typeof SeatingRoomPhone>) => {
    Object.assign(app, { floor, act: step });

    return null;
  },
}));
vi.mock('../seatingRoom/useEventHeld.ts', () => ({
  useEventHeld: () => ({ held: false, onRoom: () => undefined, onTall: () => undefined }),
}));
vi.mock('../seatingRoom/useListPlaces.ts', () => ({ EDGE_FADE: 28 }));

let host: HTMLElement;
let root: Root;

const ID = 'evt-wed-4';
const picked = () => (app.floor as { picked: string | null }).picked;
const withNoSeat = () =>
  guestsIn(visitNow(), ID)?.find(
    (one) => stateOf(one) === 'coming' && seatsIn(visitNow(), ID)?.has(one.id) === false,
  )?.id;
/** As Android has it: the listener added last hears the press, and no other. */
const androidBack = () => act(() => void app.listeners.at(-1)?.());
const openBell = () =>
  act(() => host.querySelector<HTMLElement>('[data-testid="demo.seatingRoom.bell"]')?.click());
/** A page opened over this one and gone back from: each effect here stops and runs again, child first. */
const leaveAndReturn = () =>
  act(() => {
    for (const one of app.focused.values()) one.stop?.();
    for (const one of app.focused.values()) one.stop = one.run();
  });

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.assign(app, { went: [], listeners: [], bell: false });
  app.focused.clear();
  host = document.createElement('div');
  root = createRoot(host);
  act(() => root.render(<SeatingRoomScreen state={undefined} event={ID} language="en" />));
  act(() => app.act({ act: 'pick', guestId: withNoSeat() }));
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

it.each([
  ['as the bell opens', () => undefined],
  ['back from what a notification opened', leaveAndReturn],
])(
  'closes the bell, then what is picked in the page, then the event, by Android’s Back: %s (sc-190507)',
  (_, first) => {
    expect(picked()).not.toBeNull();
    openBell();
    first();
    androidBack();
    expect([app.bell, picked() != null, app.went]).toEqual([false, true, []]);
    androidBack();
    expect([picked(), app.went]).toEqual([null, []]);
    androidBack();

    expect(app.went).toEqual(['/demo/events']);
  },
);
