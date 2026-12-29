// @vitest-environment jsdom
import { act, type ReactNode, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { type Pad, type Step, padOf } from './seatingPad.ts';
import { SeatingPadRoom } from './SeatingPadRoom.tsx';
import { padPlayed } from './seatingPadStates.ts';
import { TOP, WEDDING } from './seatingRoomSample.ts';
import { SpeechProvider } from './SeatingRoomSpeech.tsx';
import { floorOf } from './seatingRoomStates.ts';
import type { Language } from './seatingRoomWords.ts';

vi.mock('react-native', () => {
  const Box = ({ children }: { children?: ReactNode }) => <div>{children}</div>;

  return {
    Platform: { OS: 'ios', select: ({ ios }: { ios: unknown }) => ios },
    StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {}, hairlineWidth: 1 },
    View: Box,
    Pressable: Box,
  };
});
vi.mock('react-native-gesture-handler', () => {
  const Box = ({ children }: { children?: ReactNode }) => children;

  return { GestureDetector: Box, GestureHandlerRootView: Box };
});
vi.mock('react-native-reanimated', () => ({
  default: { View: ({ children }: { children?: ReactNode }) => children },
  useAnimatedReaction: () => undefined,
}));
vi.mock('react-native-worklets', () => ({ scheduleOnRN: () => undefined }));
vi.mock('../../components/seating/SeatingRoomLayers.tsx', () => {
  const Box = ({ children }: { children?: ReactNode }) => children;

  return {
    DragTip: () => null,
    HandleTargets: () => <i data-testid="handles" />,
    OnItem: Box,
    RoomLayer: Box,
    TapBox: Box,
    steady: (at: unknown) => at,
  };
});
vi.mock('../../components/seating/useRoomGestures.ts', () => ({
  useRoomGestures: ({ grips }: { grips: readonly unknown[] }) => ({
    gesture: null,
    live: null,
    places: grips.map(() => ({ set: () => undefined })),
    dragged: null,
  }),
}));
vi.mock('../../components/Title.tsx', () => ({
  MeasuredWords: ({
    words,
    onWidth,
  }: {
    words: readonly string[];
    onWidth: (word: string, width: number) => void;
  }) => {
    useEffect(() => words.forEach((word) => onWidth(word, 5 * word.length)));

    return null;
  },
}));
vi.mock('../overviewStages/StageMarks.tsx', () => ({ useTextScale: () => 1 }));
vi.mock('./SeatingPadDrawing.tsx', () => ({
  ChairRing: () => null,
  ChosenFrame: ({ item }: { item: { one: { id: string } } }) => (
    <i data-testid="frame">{item.one.id}</i>
  ),
  ItemPicture: () => null,
  ItemWords: ({ count, wide }: { count: string; wide: number | null }) => (
    <i data-testid="count">{`${count}: ${wide}`}</i>
  ),
  RoomGround: () => null,
  hidden: {},
  inkOf: () => '',
}));

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

function drawn(pad: Pad, language: Language = 'en') {
  act(() =>
    root.render(
      <SpeechProvider language={language}>
        <SeatingPadRoom
          pad={pad}
          plan={pad.floor.plan!}
          view={{ s: 0.4, ox: 0, oy: 0 }}
          size={{ w: 1180, h: 820 }}
          over={null}
          hold={() => () => undefined}
          act={() => undefined}
          onView={() => undefined}
          onMoving={() => undefined}
          onFloor={() => undefined}
        />
      </SpeechProvider>,
    ),
  );
  const found = (id: string) =>
    [...host.querySelectorAll(`[data-testid="${id}"]`)].map(({ textContent }) => textContent);

  return { framed: found('frame'), handles: found('handles').length, counts: found('count') };
}

const TAP: Step = { pad: 'tapPlace', placeId: TOP };
const OPENED_AND_CLOSED: Step[] = [
  { act: 'tray', open: true },
  { act: 'tray', open: false },
];

it('outlines the chosen table in Arrange, with its handles', () => {
  const pad = padPlayed(padOf(floorOf(WEDDING)), TAP);

  expect(pad.mode).toBe('arrange');
  expect(drawn(pad)).toMatchObject({ framed: [TOP], handles: 1 });
});

it.each([
  ['whoever manages seating', true],
  ['whoever may only view', false],
])('outlines it in Seat too, without the handles, for %s', (_, manageSeating) => {
  const floor = floorOf(WEDDING);
  const start = padOf({ ...floor, may: { ...floor.may, manageSeating } });
  const pad = padPlayed(start, ...OPENED_AND_CLOSED, TAP);

  expect(pad).toMatchObject({ mode: 'seat', chosen: TOP });
  expect(drawn(pad)).toMatchObject({ framed: [TOP], handles: 0 });
  expect(drawn(padPlayed(pad, TAP)).framed).toEqual([]);
});

it('gives each table the width of its own count, measured in the language in use', () => {
  const { counts } = drawn(padOf(floorOf(WEDDING)), 'fr');

  expect(counts).toEqual(expect.arrayContaining(['10 sur 10: 45', '8 sur 10: 40']));
});
