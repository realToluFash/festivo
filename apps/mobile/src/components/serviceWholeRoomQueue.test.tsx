// @vitest-environment jsdom
import type { FloorRead, HowItsGoingRead, QueueBoardRead } from '@soirely/domain';
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, expect, it, vi } from 'vitest';

const reads = vi.hoisted(() => ({
  floor: null as unknown,
  going: null as unknown,
  board: null as unknown,
}));

vi.mock('react-native', () => {
  const Box = ({ children, onPress, testID, accessibilityState }: Record<string, unknown>) => (
    <div
      data-testid={testID as string}
      data-selected={(accessibilityState as { selected?: boolean } | undefined)?.selected}
      onClick={onPress as () => void}
    >
      {children as ReactNode}
    </div>
  );

  return {
    Platform: { OS: 'ios' },
    Pressable: Box,
    ScrollView: Box,
    View: Box,
    StyleSheet: { create: (styles: unknown) => styles },
    findNodeHandle: () => null,
  };
});
vi.mock('react-native-svg', () => ({
  default: () => null,
  Circle: () => null,
  Defs: () => null,
  Text: () => null,
}));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: async () => null, setItem: async () => undefined },
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'id' }));
vi.mock('../../modules/keyboard-focus/index.ts', () => ({ keyOrderModule: null }));
vi.mock('../../modules/screen-reader-focus/index.ts', () => ({
  screenReaderFocusModule: null,
  TabCycleView: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock('../api.ts', () => ({ api: {} }));
vi.mock('../i18n/index.ts', () => ({ dateLocale: () => 'en' }));
vi.mock('../kit/useFloor.ts', () => ({
  useFloor: () => ({
    seen: { kind: 'shown', floor: reads.floor },
    freshness: { state: 'connected', asOf: new Date(0) },
    retry: () => undefined,
  }),
}));
vi.mock('../kit/useHowItsGoing.ts', () => ({
  useHowItsGoing: () => ({
    seen: { kind: 'shown', read: reads.going },
    readAgain: async () => undefined,
  }),
}));
vi.mock('../kit/useQueueBoard.ts', () => ({
  useQueueBoard: () => ({
    seen: { kind: 'shown', board: reads.board },
    keep: () => undefined,
    readAgain: async () => undefined,
  }),
}));
vi.mock('../layout/useLayout.ts', () => ({ useLayout: () => ({ kind: 'tablet' }) }));
vi.mock('./Buttons.tsx', () => ({
  PrimaryButton: () => null,
  QuietButton: () => null,
  SecondaryButton: () => null,
}));
vi.mock('./FloorRequests.tsx', () => ({ ClosedRequests: () => null, RequestsPart: () => null }));
vi.mock('./FloorScreen.tsx', () => ({
  FlagWords: () => null,
  HatchPattern: () => null,
  Part: () => null,
  SHAPE_OF_WORD: {},
  ShapeMark: () => null,
  WordLine: () => null,
}));
vi.mock('./Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('./GiveSheet.tsx', () => ({ GiveSheet: () => null }));
vi.mock('./QueueParts.tsx', () => ({
  ControlButton: () => null,
  ControlGap: () => null,
  PlaceNumber: () => null,
  TagPill: () => null,
}));
vi.mock('./ReadOut.tsx', () => ({ useReadOut: () => undefined }));
vi.mock('./RunOutPanel.tsx', () => ({
  Refusal: () => null,
  RunOutPanel: () => null,
  useRunOutChoice: () => ({ panel: {} }),
}));
vi.mock('./Screen.tsx', () => ({ SETTLED_MS: 0 }));
vi.mock('./Sheet.tsx', () => ({
  SHEET_GRABBER_STRIP: 0,
  Sheet: () => null,
  SheetScrollView: () => null,
}));
vi.mock('./StatusChip.tsx', () => ({ StatusChip: () => null }));
vi.mock('./Text.tsx', () => ({
  Text: ({ children }: { children: ReactNode }) => <span>{children}</span>,
}));
vi.mock('./Title.tsx', () => ({ MeasuredWords: () => null }));
vi.mock('./screenReaderFocus.ts', () => ({ moveScreenReaderFocus: () => undefined }));
vi.mock('./screenReaderNow.ts', () => ({ screenReaderNow: () => false }));

const { ServiceWholeRoom } = await import('./ServiceWholeRoom.tsx');

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const goingSection = {
    people: 1,
    due: 0,
    served: 0,
    toServe: 0,
    behind: false,
    leftEach: null,
    waiters: [],
  };
  const queueSection = { version: 1, ordered: false, people: [] };
  const place = {
    key: 'Table 1',
    kind: 'table',
    name: 'Table 1',
    seats: [],
    seated: 8,
    offered: false,
    toServe: 0,
    owed: 0,
    owedSince: null,
    served: false,
    trays: [],
    course: { due: 0, served: 0, choice: 0, onTray: 0, kitchen: 0 },
    flags: [],
  };
  reads.floor = {
    event: 'e1',
    courses: [],
    tables: [],
    yours: [],
    floorLead: null,
    requests: [],
    manage: true,
  } satisfies FloorRead;
  reads.going = {
    phase: 'on',
    course: { id: 'main', name: 'Mains' },
    counts: { due: 0, served: 0, onTray: 0, kitchen: 0, choice: 0, toServe: 0, notHere: 0 },
    sections: [
      { ...goingSection, id: 'a', name: 'Section A' },
      { ...goingSection, id: 'b', name: 'Section B' },
    ],
    kitchen: [],
    alerts: [],
    earlier: [],
    tables: [],
  } as unknown as HowItsGoingRead;
  // The queue opens on the first section with a table, so B here, not the first row.
  reads.board = {
    phase: 'on',
    sections: [
      { ...queueSection, id: 'a', name: 'Section A', places: [] },
      { ...queueSection, id: 'b', name: 'Section B', places: [place] },
    ],
  } as unknown as QueueBoardRead;
});

it.each(['column', 'side'] as const)(
  'marks the section the Queue is on in the Sections card before anybody picks one: %s (sc-215894)',
  async (shape) => {
    const host = document.createElement('div');
    const root = createRoot(host);
    const row = (id: string) =>
      host.querySelector<HTMLElement>(`[data-testid="going.select.${id}"]`);
    const marked = () => ['a', 'b'].filter((id) => row(id)?.dataset.selected === 'true');

    await act(async () =>
      root.render(
        <ServiceWholeRoom eventId="e1" phase="on" shape={shape} top={null} contentStyle={null} />,
      ),
    );
    expect(row('a')).not.toBeNull();
    expect(marked()).toEqual(['b']);

    await act(async () => row('a')?.click());
    expect(marked()).toEqual(['a']);
    await act(async () => root.unmount());
  },
);
