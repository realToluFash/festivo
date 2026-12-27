// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { coverPills } from '../overviewStages/overviewStagesRules.ts';
import { shownSample, wentLive } from '../overviewStages/overviewStagesSample.ts';
import type { FrameProps } from './GuestListFrame.tsx';
import type { ListProps } from './GuestListPhone.tsx';
import { GuestListScreen } from './GuestListScreen.tsx';
import type { Layout, StateKey } from './guestListRules.ts';
import { longListAt } from './longList.ts';

const drawn = vi.hoisted(() => ({
  layout: 'phone' as Layout,
  frame: null as FrameProps | null,
  list: null as ListProps | null,
}));

vi.mock('react-native', () => ({
  BackHandler: { addEventListener: () => ({ remove: () => undefined }) },
  Keyboard: { dismiss: () => undefined },
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  useWindowDimensions: () => ({ fontScale: 1 }),
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
vi.mock('../../components/screenReaderFocus.ts', () => ({ moveScreenReaderFocus: vi.fn() }));
vi.mock('../../components/settingsShell.ts', () => ({
  useShell: () => ({ layout: drawn.layout, tell: () => undefined }),
}));
vi.mock('../../offline.ts', () => ({ usePullToRefresh: () => ({}) }));
vi.mock('../events/Route.tsx', () => ({
  EventsShell: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('../events/MakeLiveAsk.tsx', () => ({
  useMakeLive: (_state: string | null, _reach: unknown, onLive: (host: null) => void) => ({
    s: null,
    open: () => undefined,
    keep: () => undefined,
    confirm: () => onLive(null),
  }),
  MakeLiveAsk: ({ onKeep, onConfirm }: { onKeep: () => void; onConfirm: () => void }) => (
    <>
      <button data-testid="notYet" onClick={onKeep} />
      <button data-testid="yes" onClick={onConfirm} />
    </>
  ),
}));
vi.mock('../overviewStages/StageMarks.tsx', async () => {
  const { createContext } = await import('react');

  return { Grown: createContext(1) };
});
vi.mock('./GuestListFrame.tsx', () => ({
  phoneFoot: () => 0,
  sideOf: () => 0,
  GuestListFrame: (props: FrameProps) => {
    drawn.frame = props;

    return props.children;
  },
}));
vi.mock('./GuestListGuest.tsx', () => ({ GuestStandIn: () => null, MessageStandIn: () => null }));
vi.mock('./GuestListRead.tsx', () => ({ NotRead: () => null }));
vi.mock('./GuestListPhone.tsx', () => ({
  PhoneList: ({ props }: { props: ListProps }) => {
    drawn.list = props;

    return null;
  },
}));
vi.mock('./GuestListTable.tsx', () => ({
  GuestTable: ({ props }: { props: ListProps }) => {
    drawn.list = props;

    return null;
  },
}));

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  host = document.createElement('div');
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const draw = (state: StateKey, layout: Layout) => {
  drawn.layout = layout;
  act(() => root.render(<GuestListScreen state={state} event={null} />));
};
const press = (testID: string) =>
  act(() => host.querySelector<HTMLElement>(`[data-testid="${testID}"]`)?.click());

function seen(): { frame: FrameProps; list: ListProps } {
  const { frame, list } = drawn;
  if (frame == null || list == null) throw new Error('The list was not drawn.');

  return { frame, list };
}

describe('Make live on the guest list (sc-190518)', () => {
  const away = ({ shown, now }: FrameProps) =>
    coverPills(
      { ...shown, draft: shown.status === 'draft', zone: shown.timeZone },
      now.toISOString(),
    ).map((pill) => pill.word);

  it('changes the event’s status and nothing else: it is as far away, and nobody is invited', () => {
    draw('draft', 'landscape');
    const before = seen();
    press('yes');
    const after = seen();

    expect(away(before.frame)).toEqual(['Draft', 'In 54 days']);
    expect(away(after.frame)).toEqual(['Live', 'In 54 days']);
    expect(after.frame.now).toEqual(before.frame.now);
    expect(after.frame.shown).toMatchObject({
      id: before.frame.shown.id,
      name: before.frame.shown.name,
      venue: before.frame.shown.venue,
      hosts: before.frame.shown.hosts,
      startsAt: before.frame.shown.startsAt,
    });
    expect(after.frame.shown).toEqual(shownSample(wentLive(longListAt('draft', 'manager').told)));
    expect([after.list.stage, after.list.totals]).toEqual(['planning', before.list.totals]);
    expect(after.list.view).toBe(before.list.view);
    expect(after.list.counts).toMatchObject({ invited: 0, notYetInvited: 1000 });
    expect(after.list.caps).toMatchObject({ adds: true, readsNeeds: true });
  });

  it('leaves the draft as it was at Not yet', () => {
    draw('draft', 'landscape');
    const before = seen();
    press('notYet');
    const after = seen();

    expect(after.frame.shown).toBe(before.frame.shown);
    expect([after.list.stage, after.list.totals]).toEqual(['draft', before.list.totals]);
  });
});

describe('Try again on what changed (sc-190518)', () => {
  const look = ({ view, resets }: ListProps) => ({
    choice: view.choice,
    typed: view.typed,
    found: view.rows.map((row) => row.guest.name),
    resets,
  });
  const searched = (state: StateKey, layout: Layout) => {
    draw(state, layout);
    act(() => seen().list.onTyped('adanna'));

    return look(seen().list);
  };
  const again = () => act(() => seen().list.onChangedAgain?.());
  const answers = () => act(() => vi.runAllTimers());

  it.each(['phone', 'portrait', 'landscape'] as const)(
    'moves to what changed once it is read, and keeps the search, %s',
    (layout) => {
      const before = searched('changedFailed', layout);

      expect(before).toMatchObject({ choice: 'all', typed: 'adanna', found: ['Dr Emeka Nwosu'] });
      expect(seen().list.onChangedAgain).not.toBeNull();
      again();
      expect([look(seen().list), seen().list.onChangedAgain]).toEqual([before, null]);
      answers();
      expect(look(seen().list)).toMatchObject({ choice: 'changed', typed: 'adanna' });
      expect(seen().list.onChangedAgain).toBeNull();
    },
  );

  it('keeps the search, the filter and the list when it fails a second time, and can be pressed again', () => {
    const before = searched('changedFailedTwice', 'landscape');

    again();
    answers();
    expect(look(seen().list)).toEqual(before);
    expect(seen().list.onChangedAgain).not.toBeNull();
    again();
    answers();
    expect(look(seen().list)).toMatchObject({ choice: 'changed', typed: 'adanna' });
    expect(seen().list.onChangedAgain).toBeNull();
  });

  it('says nothing over a filter chosen while it was still reading', () => {
    draw('changedFailedTwice', 'phone');
    again();
    act(() => seen().list.onChoice('coming'));
    answers();

    expect([look(seen().list).choice, seen().list.onChangedAgain]).toEqual(['coming', null]);
  });
});
