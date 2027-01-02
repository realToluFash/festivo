// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { Pad, Step } from './seatingPad.ts';
import { SeatingPadPage } from './SeatingPadPage.tsx';
import { padPlayed, padStartOf } from './seatingPadStates.ts';
import { SpeechProvider } from './SeatingRoomSpeech.tsx';
import { table } from './seatingRoomSample.ts';

type Way = (() => void) | null;

const page = vi.hoisted(() => ({
  swipe: null as Way,
  android: null as Way,
  pad: null as unknown,
  act: (_step: unknown) => undefined as void,
}));

vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} },
  Pressable: () => null,
  View: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}));
vi.mock('react-native-gesture-handler', () => ({ GestureHandlerRootView: () => null }));
vi.mock('../../components/keyboardWatch.ts', () => ({ putKeysAway: () => undefined }));
vi.mock('../../components/settingsShell.ts', () => ({
  useShell: () => ({ tell: () => undefined }),
  useShellLayout: () => 'landscape',
}));
vi.mock('../../components/useSystemBack.ts', () => ({
  useSystemBack: (active: boolean, onBack: () => void) => {
    page.android = active ? onBack : null;
  },
}));
vi.mock('../Behind.tsx', () => ({
  Behind: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}));
vi.mock('../overviewStages/StageMarks.tsx', () => ({ useTextScale: () => 1 }));
vi.mock('../writeToGuests/WriteLayer.tsx', () => ({ useKeysAtFoot: () => 0 }));
vi.mock('./SeatingPadFrame.tsx', () => ({
  SeatingPadFrame: ({ closes }: { closes: Way }) => {
    page.swipe = closes;

    return null;
  },
}));
vi.mock('./SeatingPadCurrent.tsx', () => ({}));
vi.mock('./SeatingPadBar.tsx', () => ({}));
vi.mock('./SeatingPadChair.tsx', () => ({}));
vi.mock('./SeatingPadEmpty.tsx', () => ({}));
vi.mock('./SeatingPadGuestRows.tsx', () => ({}));
vi.mock('./SeatingPadGuests.tsx', () => ({}));
vi.mock('./SeatingPadItem.tsx', () => ({}));
vi.mock('./SeatingPadList.tsx', () => ({}));
vi.mock('./SeatingPadMenus.tsx', () => ({}));
vi.mock('./SeatingPadRoom.tsx', () => ({}));
vi.mock('./SeatingPadSettings.tsx', () => ({ DeleteAsk: () => null, SettingsSheet: () => null }));
vi.mock('./SeatingPadTables.tsx', () => ({}));
vi.mock('./SeatingPadTools.tsx', () => ({}));
vi.mock('./SeatingPadWords.tsx', () => ({ usePadGrown: () => false }));
vi.mock('./SeatingRoomAsk.tsx', () => ({ SwapAsk: () => null }));
vi.mock('./SeatingRoomStart.tsx', () => ({ StartSheet: () => null }));
vi.mock('./useGuestDrag.ts', () => ({}));
vi.mock('./usePadPlaces.ts', () => ({}));
vi.mock('./useSeatingPad.ts', () => ({
  useSeatingPad: () => ({ start: {}, pad: page.pad, act: page.act }),
}));

let root: Root;
let pad: Pad;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

function draw() {
  page.pad = pad;
  page.act = (step) => {
    pad = padPlayed(pad, step as Step);
    draw();
  };
  root.render(
    <SpeechProvider language="en">
      <SeatingPadPage state={undefined} />
    </SpeechProvider>,
  );
}

function play(...steps: Step[]) {
  pad = padPlayed(padStartOf('room', 'en').pad, ...steps);
  act(draw);
}

it('has nothing to close in the room as it opens', () => {
  play();

  expect([page.swipe, page.android]).toEqual([null, null]);
});

it.each(['swipe', 'android'] as const)(
  'puts down a chair picked with the tray folded before it leaves the event, by %s (sc-190507)',
  (way) => {
    const chair = { kind: 'table', id: table(7), seat: 1 } as const;
    play({ pad: 'tapChair', chair }, { pad: 'seatAGuest', chair }, { act: 'tray', open: false });
    expect(pad.floor).toMatchObject({ chair, tray: false, picked: null });
    act(() => page[way]?.());

    expect(pad.floor.chair).toBeNull();
    expect([page.swipe, page.android]).toEqual([null, null]);
  },
);
