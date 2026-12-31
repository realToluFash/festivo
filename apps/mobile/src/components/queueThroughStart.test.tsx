// @vitest-environment jsdom
import type { HowItsGoingRead, QueueBoardRead } from '@soirely/domain';
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, expect, it, vi } from 'vitest';

const going = vi.hoisted(() => ({ read: null as unknown }));
const queue = vi.hoisted(() => ({ board: null as unknown }));

vi.mock('react-native', () => {
  const Box = ({ children, onPress, testID }: Record<string, unknown>) => (
    <div data-testid={testID as string} onClick={onPress as () => void}>
      {children as ReactNode}
    </div>
  );

  return {
    Platform: { OS: 'ios' },
    Pressable: Box,
    View: Box,
    StyleSheet: { create: (styles: unknown) => styles },
  };
});
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'id' }));
vi.mock('../api.ts', () => ({ api: {} }));
vi.mock('../i18n/index.ts', () => ({ dateLocale: () => 'en' }));
vi.mock('../kit/useHowItsGoing.ts', () => ({
  useHowItsGoing: () => ({
    seen: { kind: 'shown', read: going.read },
    readAgain: async () => undefined,
  }),
}));
vi.mock('../kit/useQueueBoard.ts', () => ({
  useQueueBoard: () => ({
    seen: { kind: 'shown', board: queue.board },
    keep: () => undefined,
    readAgain: async () => undefined,
  }),
}));
vi.mock('../layout/useLayout.ts', () => ({ useLayout: () => ({ kind: 'phone' }) }));
vi.mock('./Buttons.tsx', () => {
  const Press = ({ label, onPress, testID }: Record<string, unknown>) => (
    <button data-testid={testID as string} onClick={onPress as () => void}>
      {label as string}
    </button>
  );

  return { PrimaryButton: Press, QuietButton: Press, SecondaryButton: Press };
});
vi.mock('./FloorScreen.tsx', () => ({ ShapeMark: () => null }));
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
  Sheet: ({ open, children }: { open: boolean; children: ReactNode }) =>
    open ? <div data-testid="sheet">{children}</div> : null,
  SheetScrollView: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock('./StatusChip.tsx', () => ({ StatusChip: () => null }));
vi.mock('./Text.tsx', () => ({
  Text: ({ children }: { children: ReactNode }) => <span>{children}</span>,
}));
vi.mock('./screenReaderFocus.ts', () => ({ moveScreenReaderFocus: () => undefined }));

const { ServiceGoing } = await import('./ServiceGoing.tsx');
const { ServiceQueue } = await import('./ServiceQueue.tsx');

const NOT_STARTED = {
  phase: 'notStarted',
  course: null,
  counts: null,
  sections: [],
  kitchen: [],
  alerts: [],
  earlier: [],
  tables: [],
} as unknown as HowItsGoingRead;

const ON = {
  ...NOT_STARTED,
  phase: 'on',
  course: { id: 'main', name: 'Mains' },
  counts: { due: 0, served: 0, onTray: 0, kitchen: 0, choice: 0, toServe: 0, notHere: 0 },
} as unknown as HowItsGoingRead;

function board(): QueueBoardRead {
  const place = (key: string) => ({
    key,
    kind: 'table' as const,
    name: key,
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
  });
  const section = { version: 1, ordered: false, people: [] };

  return {
    phase: 'notStarted',
    sections: [
      { ...section, id: 'a', name: 'Section A', places: [place('Table 1'), place('Table 2')] },
      { ...section, id: 'b', name: 'Section B', places: [place('Table 3'), place('Table 4')] },
    ],
  };
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  going.read = NOT_STARTED;
  queue.board = board();
});

it.each([
  ['phone', false],
  ['portrait', false],
  ['landscape', true],
] as const)(
  'keeps the open queue, and one being built, when service starts elsewhere: %s (sc-215894)',
  async (layout, wide) => {
    const host = document.createElement('div');
    const root = createRoot(host);
    const at = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
    const press = (id: string) => act(async () => at(id)?.click());
    let section: string | null = null;
    const draw = (started: boolean) =>
      act(async () =>
        root.render(
          <ServiceGoing
            eventId="e1"
            freshness={{ state: 'connected', asOf: new Date(0) } as never}
            wide={wide}
            started={started}
            onGoToTable={() => undefined}
            queue={{
              selected: section,
              onSelect: () => undefined,
              renderPanel: (withList) => (
                <ServiceQueue
                  eventId="e1"
                  manage
                  online
                  layout={layout}
                  section={section}
                  onSection={(id) => {
                    section = id;
                  }}
                  withList={withList}
                  {...(layout === 'phone' && {
                    sheet: {
                      open: section != null,
                      onClose: () => undefined,
                      opener: { current: null },
                    },
                  })}
                />
              ),
            }}
          />,
        ),
      );

    await draw(false);
    expect(at('going')).toBeNull();
    await press('queue.section.b');
    await draw(false);
    await press('queue.build');
    await press('queue.pick.Table 4');
    const placed = at('queue.pick.Table 4');
    expect(placed?.textContent).toContain('1');

    await draw(true);
    expect(at('queue.pick.Table 4')).toBe(placed);
    going.read = ON;
    await draw(true);

    expect(at('going')).not.toBeNull();
    expect(at('queue.section.b')).toBeNull();
    expect(at('queue.pick.Table 4')).toBe(placed);
    expect(placed?.textContent).toContain('1');
    await act(async () => root.unmount());
  },
);

it('picks the section a build starts in, so the Sections card and the Queue name the same one (sc-215894)', async () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  const at = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const press = (id: string) => act(async () => at(id)?.click());
  const picked: string[] = [];
  const draw = () =>
    act(async () =>
      root.render(
        <ServiceQueue
          eventId="e1"
          manage
          online
          layout="landscape"
          section={picked.at(-1) ?? null}
          onSection={(id) => picked.push(id)}
          withList={false}
        />,
      ),
    );
  const [a, b] = board().sections;
  queue.board = { ...board(), sections: [{ ...a, places: [] }, b] };

  await draw();
  await press('queue.build');
  expect(picked).toEqual(['b']);

  queue.board = board();
  await draw();
  expect(at('queue.pick.Table 3')).not.toBeNull();
  await press('queue.cancel');
  await press('queue.build');

  expect(at('queue.pick.Table 3')).not.toBeNull();
  expect(picked).toEqual(['b']);
  await act(async () => root.unmount());
});

it.each(['portrait', 'landscape'] as const)(
  'tells the Sections card the section it is on, picked or not, one with no tables included: %s (sc-215894)',
  async (layout) => {
    const host = document.createElement('div');
    const root = createRoot(host);
    const shown: (string | null)[] = [];
    const onShown = (section: string | null) => shown.push(section);
    const draw = (section: string | null) =>
      act(async () =>
        root.render(
          <ServiceQueue
            eventId="e1"
            manage
            online
            layout={layout}
            section={section}
            onSection={() => undefined}
            onShown={onShown}
            withList={false}
          />,
        ),
      );
    const [a, b] = board().sections;
    queue.board = { ...board(), sections: [{ ...a, places: [] }, b] };

    await draw(null);
    expect(shown.at(-1)).toBe('b');
    await draw('a');
    expect(shown.at(-1)).toBe('a');
    await act(async () => root.unmount());
  },
);
