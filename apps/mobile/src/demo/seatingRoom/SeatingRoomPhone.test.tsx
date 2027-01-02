// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { SeatingRoomPhone } from './SeatingRoomPhone.tsx';
import { SpeechProvider } from './SeatingRoomSpeech.tsx';
import { type StateKey, startOf } from './seatingRoomStates.ts';
import { sizesIn, speechIn } from './seatingRoomWords.ts';

const list = vi.hoisted(() => ({
  scrolls: () => undefined as void,
  out: new Set<string>(),
  asked: [] as string[],
}));

vi.mock('react-native', () => ({
  FlatList: () => null,
  RefreshControl: () => null,
  ScrollView: () => null,
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} },
  View: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  useWindowDimensions: () => ({ width: 375 }),
}));
vi.mock('../../components/ReadOut.tsx', () => ({ useReadOut: () => undefined }));
vi.mock('../../components/Screen.tsx', async () => {
  const { createContext } = await import('react');

  return { ScreenScroll: createContext(null), bothRefs: () => null };
});
vi.mock('../../components/keyboardWatch.ts', () => ({ putKeysAway: () => undefined }));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveScreenReaderFocus: () => undefined,
}));
vi.mock('../../components/Text.tsx', async () => ({
  TitleCap: (await import('react')).createContext<number | null>(null),
}));
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({ LOOK: {}, Notice: () => null }));
vi.mock('../layerHooks.ts', () => ({
  useLayerScroll: (_: unknown, { onScrolled }: { onScrolled: () => void }) => {
    list.scrolls = onScrolled;

    return { offset: { current: 0 }, handlers: {}, laidOut: vi.fn(), resized: vi.fn() };
  },
}));
vi.mock('../phoneFoot.tsx', () => ({ FootScroll: () => null, TabFade: () => null }));
vi.mock('../overviewStages/StageMarks.tsx', () => ({ useTextScale: () => 1 }));
vi.mock('./SeatingRoomBar.tsx', () => ({ useResultRoom: () => 0 }));
vi.mock('./SeatingRoomFrame.tsx', () => ({ useOverTabs: () => 0 }));
vi.mock('./SeatingRoomNoPlan.tsx', () => ({ NoPlanCard: () => null }));
vi.mock('./SeatingRoomParts.tsx', () => ({ Segments: () => null, shared: {} }));
vi.mock('./SeatingRoomPicture.tsx', () => ({ RoomPicture: () => null }));
vi.mock('./SeatingRoomPlaces.tsx', () => ({}));
vi.mock('./SeatingRoomTop.tsx', () => ({ Summary: () => null, Title: () => null }));
vi.mock('./SeatingRoomTray.tsx', () => ({ TrayHead: () => null, FoldedTray: () => null }));
vi.mock('./useListPlaces.ts', () => ({
  EDGE_FADE: 28,
  TABS_SPACE: 12,
  useListPlaces: () => ({
    hold: () => () => undefined,
    isAway: (key: string, then: (away: boolean) => void) => {
      list.asked.push(key);
      then(list.out.has(key));
    },
  }),
  useOpensAt: () => () => undefined,
}));

let root: Root;
let away: boolean[];

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  root = createRoot(document.createElement('div'));
  Object.assign(list, { out: new Set(), asked: [] });
  away = [];
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

function opens(state: StateKey) {
  const start = startOf(state, 'en');
  const speech = speechIn('en');
  act(() =>
    root.render(
      <SpeechProvider language="en">
        <SeatingRoomPhone
          start={start}
          floor={start.floor}
          act={() => undefined}
          sizes={sizesIn(speech, start.floor.system)}
          stays
          passes={null}
          named={false}
          onNamed={() => undefined}
          onRoom={() => undefined}
          titleRef={{ current: null }}
          onOpened={() => undefined}
          onNeedsAway={(now) => away.push(now)}
        />
      </SpeechProvider>,
    ),
  );
}

it('tells the prompt when the needs scroll out of sight, and when they are back (sc-190527)', () => {
  opens('needs');
  expect(away).toEqual([false]);

  list.out.add('needs');
  list.scrolls();
  list.out.clear();
  list.scrolls();
  expect(away).toEqual([false, true, false]);
});

it('never looks for needs that may not be seen, or that nobody saved', () => {
  list.out.add('needs');
  for (const state of ['needs-hidden', 'picked', 'found'] as const) opens(state);
  list.scrolls();

  expect(list.asked).toEqual([]);
  expect(away).not.toContain(true);
});
