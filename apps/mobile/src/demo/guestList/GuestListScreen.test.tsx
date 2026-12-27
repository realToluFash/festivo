// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { coverPills } from '../overviewStages/overviewStagesRules.ts';
import { shownSample, wentLive } from '../overviewStages/overviewStagesSample.ts';
import { begun, eventOf, keepVisit } from '../overviewStages/overviewStagesVisit.ts';
import type { FrameProps } from './GuestListFrame.tsx';
import type { ListProps } from './GuestListPhone.tsx';
import { GuestListScreen } from './GuestListScreen.tsx';
import type { Choice, Layout, StateKey } from './guestListRules.ts';
import { longListAt } from './longList.ts';

const drawn = vi.hoisted(() => ({
  layout: 'phone' as Layout,
  frame: null as FrameProps | null,
  list: null as ListProps | null,
  saw: null as ((list: ListProps) => void) | null,
}));

vi.mock('react-native', () => ({
  BackHandler: { addEventListener: () => ({ remove: () => undefined }) },
  Keyboard: { dismiss: () => undefined },
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  useWindowDimensions: () => ({ fontScale: 1 }),
}));
vi.mock('expo-router', () => ({ router: {}, useNavigation: () => ({}) }));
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
    drawn.saw?.(props);

    return null;
  },
}));
vi.mock('./GuestListTable.tsx', () => ({
  GuestTable: ({ props }: { props: ListProps }) => {
    drawn.list = props;
    drawn.saw?.(props);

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
  act(() => root.render(<GuestListScreen state={state} event={null} filter={null} />));
};
const link = (event: string, filter: Choice | null = null) => {
  act(() =>
    root.render(
      <GuestListScreen key={`${event}.${filter}`} state="top" event={event} filter={filter} />,
    ),
  );

  return seen();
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

describe('an event’s own list, opened and gone back to (sc-190518)', () => {
  const WEDDING = eventOf('day');
  const GALA = eventOf('dayLarge');
  const stands = ({ frame, list }: ReturnType<typeof seen>) => ({
    event: frame.shown.id,
    choice: list.view.choice,
    typed: list.view.typed,
    top: list.startAt == null ? null : list.view.rows[list.startAt]?.guest.id,
    folds: [...list.pressed],
  });

  it.each(['phone', 'portrait', 'landscape'] as const)(
    'keeps each event’s filter, search, folds and place, with the other opened between, %s',
    (layout) => {
      drawn.layout = layout;
      keepVisit(begun('day'));
      const list = () => seen().list;
      link(WEDDING, 'noReply');
      expect(stands(seen())).toMatchObject({ event: WEDDING, choice: 'noReply', top: null });
      expect(list().view.rows).toHaveLength(14);
      act(() => list().onTyped('a'));
      const row = list().view.rows[4];
      if (row == null) throw new Error('there are too few guests');
      act(() => list().onFold(row, true));
      act(() => list().onPlace(row.guest.id));
      link(GALA);
      expect(stands(seen())).toEqual({
        event: GALA,
        choice: 'all',
        typed: '',
        top: null,
        folds: [],
      });
      act(() => list().onTyped('o'));
      const back = {
        event: WEDDING,
        choice: 'noReply',
        typed: 'a',
        top: row.guest.id,
        folds: [[row.guest.id, true]],
      };
      expect(stands(link(WEDDING))).toEqual(back);
      expect(stands(link(GALA)).typed).toBe('o');
      expect(stands(link(WEDDING, 'coming'))).toEqual({
        ...back,
        choice: 'coming',
        typed: '',
        top: null,
        folds: [],
      });
    },
  );

  it('forgets the place once the list is narrowed again, as it then stands at its top', () => {
    drawn.layout = 'phone';
    keepVisit(begun('day'));
    const { list } = link(WEDDING);
    act(() => list.onPlace(list.view.rows[60]?.guest.id ?? null));
    act(() => seen().list.onChoice('coming'));
    link(GALA);

    expect(stands(link(WEDDING))).toMatchObject({ choice: 'coming', top: null });
  });

  it('draws nothing of another event’s list on the way in', () => {
    keepVisit(begun('day'));
    link(GALA);
    const first: string[] = [];
    drawn.saw = ({ view }) => {
      for (const one of view.rows) first.push(one.guest.id);
    };
    link(WEDDING);
    drawn.saw = null;

    expect(first.length).toBeGreaterThan(0);
    expect(first.every((id) => id.startsWith(`${WEDDING}.`))).toBe(true);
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
