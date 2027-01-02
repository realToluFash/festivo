// @vitest-environment jsdom
import { type ComponentProps, type ReactNode, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { moveScreenReaderFocus } from '../../components/screenReaderFocus.ts';
import { coverPills } from '../overviewStages/overviewStagesRules.ts';
import { retried, shownSample, wentLive } from '../overviewStages/overviewStagesSample.ts';
import {
  begun,
  begunAt,
  eventOf,
  keepVisit,
  kept,
  listGuests,
  listedIn,
  openEvent,
  triedAgain,
  visitNow,
} from '../overviewStages/overviewStagesVisit.ts';
import type { MakeLiveQuestion } from '../makeLiveQuestion/MakeLiveQuestion.tsx';
import type { Ask, Outcome } from '../makeLiveQuestion/makeLiveQuestionRules.ts';
import type { GuestPage } from '../guestPage/GuestPage.tsx';
import type { RecordSheet } from '../guestPage/GuestPageRecord.tsx';
import { menuOf, sectionsOf } from '../guestPage/guestPageRules.ts';
import type { FrameProps } from './GuestListFrame.tsx';
import type { ListProps } from './GuestListPhone.tsx';
import { GuestPageScreen, Guests, GuestsShell } from '../guestPage/GuestPageScreen.tsx';
import { type Act, reduce } from '../writeToGuests/writeFlow.ts';
import { NOT_REPLIED, flowIn } from '../writeToGuests/writeForEvent.ts';
import { GuestListRoute } from './Route.tsx';
import {
  type Choice,
  type Guest,
  type Layout,
  type StateKey,
  startFor,
  stateOf,
} from './guestListRules.ts';
import { LONG_LIST, longListAt } from './longList.ts';

const drawn = vi.hoisted(() => ({
  layout: 'phone' as Layout,
  frame: null as FrameProps | null,
  list: null as ListProps | null,
  saw: null as ((list: ListProps) => void) | null,
  href: null as string | null,
  page: null as ComponentProps<typeof GuestPage> | null,
  question: null as ComponentProps<typeof MakeLiveQuestion> | null,
  record: null as ComponentProps<typeof RecordSheet> | null,
  fontScale: 1,
  beside: 0,
  toFront: null as (() => void) | null,
}));

const aloud = vi.hoisted((): string[] => []);

vi.mock('../Behind.tsx', () => import('../behindForTests.tsx'));
vi.mock('react-native', () => ({
  BackHandler: { addEventListener: () => ({ remove: () => undefined }) },
  Keyboard: { dismiss: () => undefined },
  StyleSheet: { create: (styles: unknown) => styles },
  View: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  useWindowDimensions: () => ({ fontScale: drawn.fontScale }),
}));
vi.mock('expo-router', async () => {
  const { useEffect } = await import('react');

  return {
    router: { push: (href: string) => (drawn.href = href) },
    useFocusEffect: (run: () => void) =>
      useEffect(() => {
        drawn.toFront = run;
        run();
      }, [run]),
    useNavigation: () => ({}),
  };
});
vi.mock('../../components/Screen.tsx', () => ({ SETTLED_MS: 0 }));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
vi.mock('../../components/ReadOut.tsx', async () => {
  const { useEffect } = await import('react');

  return {
    readOut: (words: string) => aloud.push(words),
    useReadOut: (words: string | null) =>
      useEffect(() => {
        if (words != null) aloud.push(words);
      }, [words]),
  };
});
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveScreenReaderFocus: vi.fn(),
  useScreenReaderOn: () => false,
}));
vi.mock('../../components/settingsShell.ts', () => ({
  useShell: () => ({ layout: drawn.layout, tell: () => undefined }),
}));
vi.mock('../newDates/YetToConfirm.tsx', () => ({
  DatesFigures: () => null,
  YetToConfirm: () => null,
  useAnswerArrives: () => undefined,
}));
vi.mock('../../offline.ts', () => ({ usePullToRefresh: () => ({}) }));
vi.mock('../events/Route.tsx', () => ({
  EventsShell: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('../makeLiveQuestion/useMakeLiveQuestion.ts', () => ({
  useMakeLiveQuestion: (ask: Ask, makes: () => Outcome) => ({
    ask,
    open: () => undefined,
    keep: () => undefined,
    confirm: makes,
  }),
}));
vi.mock('../makeLiveQuestion/MakeLiveQuestion.tsx', () => ({
  MakeLiveQuestion: (props: ComponentProps<typeof MakeLiveQuestion>) => {
    drawn.question = props;

    return (
      <>
        <button data-testid="notYet" onClick={props.onKeep} />
        <button data-testid="yes" onClick={props.onConfirm} />
      </>
    );
  },
}));
vi.mock('../overviewStages/StageMarks.tsx', async () => {
  const { createContext } = await import('react');

  return { Grown: createContext(1) };
});
vi.mock('../../components/GuestInvitation.tsx', () => ({ MarkInvited: () => null }));
vi.mock('../../components/Summary.tsx', () => ({ PageToast: () => null }));
vi.mock('../../components/Text.tsx', async () => {
  const { createContext } = await import('react');

  return { TitleCap: createContext(1) };
});
vi.mock('../layerHooks.ts', () => ({ hiddenBehind: () => ({}) }));
vi.mock('../addingGuests/AddingGuestsScreen.tsx', async () => {
  const { Guests } = await import('../guestPage/GuestPageScreen.tsx');

  return { AddingTo: (list: ComponentProps<typeof Guests>) => <Guests {...list} /> };
});
vi.mock('../../components/TodayCover.tsx', () => ({ PHONE_TAB_BAR: 0, tabBarFoot: () => 0 }));
vi.mock('../../components/useSystemBack.ts', () => ({ useSystemBack: () => undefined }));
vi.mock('../editGuest/EditGuest.tsx', () => ({ EditGuest: () => null }));
vi.mock('../guestPage/GuestPage.tsx', () => ({
  GuestPage: (props: ComponentProps<typeof GuestPage>) => {
    drawn.page = props;

    return null;
  },
}));
vi.mock('../guestPage/GuestPageMenu.tsx', () => ({
  BarDots: () => null,
  GuestMenu: () => null,
}));
vi.mock('../guestPage/GuestPageRecord.tsx', () => ({
  AgreeSheet: () => null,
  RecordSheet: (props: ComponentProps<typeof RecordSheet>) => {
    drawn.record = props;

    return null;
  },
}));
vi.mock('../guestPage/GuestPageSheets.tsx', () => ({
  ReplaceAsk: () => null,
  StandInSheet: () => null,
  TellSheet: () => null,
}));
vi.mock('./GuestListFrame.tsx', () => ({
  phoneFoot: () => 0,
  sideOf: () => 0,
  GuestListFrame: (props: FrameProps) => {
    drawn.frame = props;

    return props.children;
  },
}));
vi.mock('./GuestListGuest.tsx', () => ({ GuestStandIn: () => null }));
vi.mock('./GuestListRead.tsx', () => ({ NotRead: () => null }));
vi.mock('./GuestListPhone.tsx', () => ({
  PhoneList: ({ props, beside }: { props: ListProps; beside: boolean }) => {
    drawn.list = props;
    if (beside) drawn.beside += 1;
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
  act(() => root.render(<GuestListRoute state={state} event={null} filter={null} language="en" />));
};
const link = (event: string, filter: Choice | null = null) => {
  act(() =>
    root.render(
      <GuestListRoute
        key={`${event}.${filter}`}
        state="top"
        event={event}
        filter={filter}
        language="en"
      />,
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

describe('a link to Make live’s question (sc-190512)', () => {
  const WINDOW = { width: 360, height: 640, textScale: 2 };

  it.each([
    ['draft', 'phone', 'closed', false, null],
    ['draftAsked', 'phone', 'asking', false, null],
    ['draftAskedEnd', 'phone', 'asking', true, null],
    ['draftAsked200', 'phone', 'asking', false, WINDOW],
    ['draftAsked200End', 'phone', 'asking', true, WINDOW],
    ['draftAsked200', 'portrait', 'asking', false, null],
  ] as const)(
    '%s on %s opens it %s, in the link’s language',
    (state, layout, at, atEnd, drawnIn) => {
      drawn.layout = layout;
      act(() =>
        root.render(<GuestListRoute state={state} event={null} filter={null} language="fr" />),
      );

      expect(drawn.question?.ask.at).toBe(at);
      expect(drawn.question).toMatchObject({
        atEnd,
        language: 'fr',
        name: seen().frame.shown.name,
      });
      if (drawnIn == null) expect(drawn.question?.drawnIn).toBeNull();
      else expect(drawn.question?.drawnIn).toMatchObject(drawnIn);
    },
  );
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

  it.each([
    ['phone', 'Winter charity gala', 'Adaeze & Tunde’s wedding'],
    ['portrait', 'Winter charity gala', 'Adaeze & Tunde’s wedding'],
    ['landscape', undefined, undefined],
  ] as const)(
    'names the event the list is of, but for the sidebar’s, %s',
    (layout, gala, wedding) => {
      drawn.layout = layout;
      keepVisit(begun('day'));

      expect(link(GALA).list.event?.name).toBe(gala);
      expect(link(WEDDING).list.event?.name).toBe(wedding);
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

describe('what is read of contacts, said on the list (sc-190517)', () => {
  it.each(['phone', 'landscape'] as const)('hands the note on to the list, %s', (layout) => {
    drawn.layout = layout;
    keepVisit(begun('day'));
    const opened = openEvent(eventOf('day'));
    const note = 'Soirely reads every contact.';
    act(() =>
      root.render(
        <GuestsShell language="en" views={false}>
          <Guests seen={opened} list={startFor(opened.told)} filter={null} contactsNote={note} />
        </GuestsShell>,
      ),
    );

    expect(seen().list.contactsNote).toBe(note);
  });
});

describe('a guest’s page, opened from the list (sc-190519)', () => {
  const WEDDING = eventOf('planning');
  const page = () => {
    if (drawn.page == null) throw new Error('no page is drawn');

    return drawn.page;
  };
  const told = () => {
    const seen = visitNow().events[WEDDING];
    if (seen == null) throw new Error('the wedding is not in the visit');

    return seen.told;
  };
  const opens = (which: (guest: Guest) => boolean) => {
    const row = seen().list.view.rows.find(({ guest }) => which(guest));
    if (row == null) throw new Error('nobody on the list is like that');
    act(() => seen().list.onOpen(row.guest, null));

    return row.guest;
  };
  const figures = () => {
    const { list } = seen();
    const { guests, unseated } = told();

    return {
      list: [list.counts.coming, list.counts.noReply],
      overview: [guests.coming, guests.noReply, unseated],
      events: listGuests(listedIn(visitNow()))[WEDDING],
    };
  };

  beforeEach(() => {
    drawn.page = null;
    drawn.record = null;
    drawn.fontScale = 1;
  });

  it('has the whole page on an iPad on its side from the second accessibility size, a companion’s row too, and stays open as the text size crosses it', () => {
    keepVisit(begun('planning'));
    const sized = (fontScale: number) => {
      drawn.fontScale = fontScale;
      drawn.beside = 0;
      draw('top', 'landscape');

      return [drawn.page?.open.alone, drawn.beside > 0];
    };
    expect(sized(2.14)).toEqual([undefined, false]);
    const row = seen().list.view.rows.find(({ guest }) => guest.companions.length > 0);
    const companion = row?.guest.companions[0];
    if (row == null || companion == null) throw new Error('nobody on the list brings a companion');
    act(() => seen().list.onOpen(row.guest, companion));

    expect([page().open.companion, page().open.pane]).toEqual([companion.id, true]);
    expect(sized(2.14)).toEqual([true, false]);
    expect(sized(1.79)).toEqual([false, true]);
    expect(sized(2.35)).toEqual([true, false]);
    expect(page().open.guest.id).toBe(row.guest.id);

    act(() => page().open.onClose());
    expect(seen().list.returned).toEqual({ guest: row.guest.id });
  });

  it('stays open beside a list whose search or filter leaves the guest out, marked until they are back', () => {
    keepVisit(begun('planning'));
    drawn.layout = 'landscape';
    link(WEDDING);
    const guest = opens((one) => stateOf(one) === 'coming');
    const stands = () => [page().open.guest.id, page().open.outside];
    expect(stands()).toEqual([guest.id, false]);
    act(() => seen().list.onChoice('noReply'));
    expect(stands()).toEqual([guest.id, true]);
    act(() => seen().list.onChoice('all'));
    expect(stands()).toEqual([guest.id, false]);
    act(() => seen().list.onTyped('okonkwo-smith'));
    expect(stands()).toEqual([guest.id, true]);
    act(() => seen().list.onTyped(guest.name));
    expect(stands()).toEqual([guest.id, false]);

    act(() => seen().list.onChoice('noReply'));
    act(() => seen().list.onTyped(''));
    const other = opens((one) => stateOf(one) === 'noReply');
    expect(stands()).toEqual([other.id, false]);
  });

  it('is about the event the list is of', () => {
    keepVisit(begun('day'));
    drawn.layout = 'phone';
    for (const event of [eventOf('dayLarge'), eventOf('day')]) {
      link(event);
      opens(() => true);
      expect(page().event.id).toBe(event);
      act(() => page().open.onClose());
    }
  });

  it('is not marked where the page has the list’s room', () => {
    keepVisit(begun('planning'));
    for (const [layout, fontScale] of [
      ['phone', 1],
      ['portrait', 1],
      ['landscape', 2.14],
    ] as const) {
      Object.assign(drawn, { layout, fontScale });
      link(WEDDING, 'coming');
      opens(() => true);
      act(() => seen().list.onChoice('noReply'));
      expect(page().open.outside).toBe(false);
      act(() => page().open.onClose());
    }
  });

  it.each(['phone', 'portrait', 'landscape'] as const)(
    'records a reply there, and the list, the Overview and Events all count it, %s',
    (layout) => {
      drawn.layout = layout;
      keepVisit(begun('planning'));
      link(WEDDING, 'noReply');
      const guest = opens((one) => stateOf(one) === 'noReply' && one.companions.length === 0);
      const before = figures();
      expect(page().guest).toMatchObject({ id: guest.id, fullName: guest.name, repliedAt: null });
      act(() => page().onAction('record', null));
      expect(drawn.record?.open).toBe(true);
      act(() =>
        drawn.record?.onSave({
          answer: 'coming',
          how: 'phone',
          companions: new Set(),
          holder: true,
        }),
      );
      expect(figures()).toEqual(before);
      act(() => vi.runAllTimers());

      const [coming = 0, noReply = 0] = before.list;
      expect(figures()).toEqual({
        list: [coming + 1, noReply - 1],
        overview: [
          (before.overview[0] ?? 0) + 1,
          (before.overview[1] ?? 0) - 1,
          (before.overview[2] ?? 0) + 1,
        ],
        events: {
          ...before.events,
          coming: (before.events?.coming ?? 0) + 1,
          replied: (before.events?.replied ?? 0) + 1,
        },
      });
      expect(page().guest).toMatchObject({ reply: 'coming', replyRecorded: { how: 'phone' } });
      link(WEDDING, 'coming');
      opens((one) => one.id === guest.id);
      expect(page().guest).toMatchObject({ reply: 'coming', replyRecorded: { how: 'phone' } });
    },
  );

  it('keeps needs and access requests from a member who only views, and refuses them every change', () => {
    const sections = () => {
      const { guest, stands } = page();

      return sectionsOf(guest, stands, { conversation: false });
    };
    keepVisit(begun('canView'));
    link(WEDDING);
    opens((one) => stateOf(one) === 'coming');
    expect(sections()).not.toContain('needs');
    expect(menuOf(page().guest, page().stands)).toEqual([]);

    keepVisit(begun('planning'));
    link(WEDDING, 'coming');
    opens((one) => one.needs.length + one.allergies.length > 0);
    expect(sections()).toContain('needs');
    const needs = page().guest.needs ?? { allergies: [], diet: [], access: [] };
    expect(needs.allergies.length + needs.diet.length + needs.access.length).toBeGreaterThan(0);
  });

  it('changes nothing while offline, and takes the change once Try again has read', () => {
    keepVisit(begun('dayOffline'));
    link(WEDDING, 'noReply');
    const { frame } = seen();
    expect(frame.offlineAsOf).toBe(told().offlineAsOf);
    expect(frame.offlineAsOf).not.toBeNull();
    const guest = opens(() => true);
    act(() => page().onAction('reopenFirst', null));
    act(() => vi.runAllTimers());
    expect(page().guest.repliesReopened ?? null).toBeNull();
    expect(page().visit.said).toBe('notReopened');

    act(() => frame.onRetry());
    act(() => vi.runAllTimers());
    expect([seen().frame.offlineAsOf, told().offlineAsOf]).toEqual([null, null]);
    act(() => page().onAction('reopenFirst', null));
    act(() => vi.runAllTimers());
    expect(page().guest).toMatchObject({ id: guest.id, repliesReopened: { by: 'Folake Adeyemi' } });
  });

  it('is offline while the visit is, whichever page changed that', () => {
    keepVisit(begun('dayOffline'));
    link(WEDDING);
    const offline = told();
    act(() => keepVisit(kept(visitNow(), WEDDING, { told: retried(offline) })));
    expect(seen().frame.offlineAsOf).toBeNull();
    act(() => keepVisit(begun('dayOffline')));

    expect(seen().frame.offlineAsOf).toBe(offline.offlineAsOf);
  });

  it.each(['phone', 'portrait', 'landscape'] as const)(
    'reads again from its own offline link, once another demo has begun the visit elsewhere, %s',
    (layout) => {
      drawn.layout = layout;
      act(() => root.render(<GuestPageScreen state="offline" language="en" />));
      const { id } = page().open.guest;
      expect(seen().frame.offlineAsOf).toBe('09:36');
      act(() => keepVisit(begun('dayLarge')));
      expect(visitNow().events[LONG_LIST.id]).toBeUndefined();

      act(() => drawn.toFront?.());
      expect([page().open.guest.id, seen().frame.offlineAsOf]).toEqual([id, '09:36']);
      act(() => seen().frame.onRetry());
      act(() => vi.runAllTimers());
      expect(seen().frame.offlineAsOf).toBeNull();
      expect(visitNow().events[LONG_LIST.id]?.told.offlineAsOf).toBeNull();

      act(() => drawn.toFront?.());
      expect(seen().frame.offlineAsOf).toBeNull();
    },
  );

  describe('after a guest’s link could not be replaced', () => {
    const again = () => {
      act(() => seen().frame.onRetry());
      act(() => vi.runAllTimers());
    };
    const now = () => ({
      offline: seen().frame.offlineAsOf,
      said: page().visit.said,
      link: page().guest.linkReplacement?.notice,
      manages: page().stands.manages,
      adds: seen().frame.onAdd != null,
    });
    const FAILED = { offline: '09:36', said: 'notReplacedOffline', link: undefined, manages: true };

    it.each([
      ['try-link-kept', { said: 'linkKept', link: undefined, manages: true, adds: true }],
      ['try-link-kept-view', { said: 'linkKept', link: undefined, manages: false, adds: false }],
      ['try-link-changed', { said: 'linkChanged', link: 'unsent', manages: true, adds: true }],
    ] as const)('says what is true of it only once a read goes through, %s', (state, found) => {
      drawn.layout = 'landscape';
      act(() => root.render(<GuestPageScreen state={state} language="en" />));
      expect(now()).toMatchObject(FAILED);
      again();
      expect(now()).toMatchObject(FAILED);
      again();

      expect(now()).toEqual({ offline: null, ...found });
    });

    it.each([
      ['link-kept', 'linkKept', true],
      ['link-kept-draft', 'linkKept', true],
      ['link-kept-view', 'linkKept', false],
      ['link-changed', 'linkChanged', true],
    ] as const)('opens as it stands then, %s', (state, said, manages) => {
      act(() => root.render(<GuestPageScreen state={state} language="en" />));

      expect(now()).toMatchObject({ offline: null, said, manages });
    });

    it('says nothing on another guest’s page opened before the answer, nor back on theirs', () => {
      drawn.layout = 'landscape';
      act(() => root.render(<GuestPageScreen state="not-replaced-offline" language="en" />));
      const { guest: theirs } = page().open;
      act(() => seen().frame.onRetry());
      act(() => page().onLeft(theirs.id));
      opens((one) => one.name === 'Dr Emeka Nwosu');
      act(() => vi.runAllTimers());
      expect(now()).toMatchObject({ offline: null, said: null });
      act(() => page().onLeft(page().open.guest.id));
      opens((one) => one.id === theirs.id);

      expect(now()).toMatchObject({ offline: null, said: null });
    });

    it('stays as it was found once the page is come back to', () => {
      act(() => root.render(<GuestPageScreen state="try-link-kept-view" language="en" />));
      again();
      again();
      act(() => drawn.toFront?.());

      expect(now()).toMatchObject({ offline: null, said: 'linkKept', manages: false });
    });

    it('leaves the screen reader on the page that is open, and not on the list’s title behind it', () => {
      vi.mocked(moveScreenReaderFocus).mockClear();
      act(() => root.render(<GuestPageScreen state="not-replaced-offline" language="en" />));
      again();

      expect(moveScreenReaderFocus).not.toHaveBeenCalled();
    });
  });

  it('opens again as its own state, once another link has begun its event as another', () => {
    act(() => root.render(<GuestPageScreen state="draft" language="en" />));
    act(() => keepVisit(begunAt(longListAt('planning', 'manager'))));
    act(() => drawn.toFront?.());

    expect(seen().frame.shown.status).toBe('draft');
  });

  it('opens on the long list too, with a page of its own for each guest', () => {
    draw('top', 'phone');
    opens((one) => one.name === 'Dr Emeka Nwosu');

    expect(page().guest).toMatchObject({ greetAs: 'Dr Nwosu', email: 'emeka.nwosu@example.com' });
  });

  it('sends a reminder in the event’s own message box: to everybody owed, or to the guest it is sent from', () => {
    drawn.layout = 'phone';
    keepVisit(begun('planning'));
    link(WEDDING);
    act(() => seen().list.onReminder({ current: null }));
    expect(drawn.href).toBe(`/demo/write-to-guests?event=${WEDDING}&to=noReply&words=en`);

    const guest = opens((one) => one.reply === 'noReply');
    act(() => page().onAction('remind', null));
    expect(drawn.href).toBe(`/demo/write-to-guests?event=${WEDDING}&to=${guest.id}&words=en`);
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

describe('a reminder prepared offline (sc-190522)', () => {
  const sent = (asked: string) => {
    const written = reduce(flowIn(visitNow(), LONG_LIST.id, asked), {
      do: 'write',
      part: { wire: 'Please reply' },
    });
    const pressed = (one: Act) => {
      const { refused, missed, messages, written: left } = reduce(written, one);

      return {
        refused,
        missed: missed?.why ?? null,
        states: messages.map(({ state }) => state),
        words: left.wire,
      };
    };

    return [
      pressed({ do: 'confirm', at: '2026-10-24T08:41:00Z', without: null }),
      pressed({ do: 'schedule', goesAt: '2026-10-25T09:00:00Z' }),
    ];
  };
  const NOT_SENT = [
    { refused: true, missed: null, states: [], words: 'Please reply' },
    { refused: false, missed: 'offline', states: [], words: 'Please reply' },
  ];
  const SENT = [
    { refused: false, missed: null, states: ['counting'], words: '' },
    { refused: false, missed: null, states: ['scheduled'], words: '' },
  ];

  it.each(['phone', 'portrait', 'landscape'] as const)(
    'is neither sent nor scheduled from the list’s own offline link until Try again is answered, %s',
    (layout) => {
      draw('offline', layout);
      expect(sent(NOT_REPLIED)).toEqual(NOT_SENT);

      act(() => seen().frame.onRetry());
      act(() => vi.runAllTimers());
      expect(seen().frame.offlineAsOf).toBeNull();
      expect(sent(NOT_REPLIED)).toEqual(SENT);
    },
  );

  it('is read again in the message, and the list behind it is then up to date too', () => {
    draw('remindOffline', 'phone');
    const reminder = () => seen().list.reminder;
    expect([seen().frame.offlineAsOf, reminder()]).toEqual(['09:36', 214]);
    act(() => keepVisit(triedAgain(visitNow(), LONG_LIST.id)));

    expect([seen().frame.offlineAsOf, reminder()]).toEqual([null, 213]);
  });

  it('stays offline after a try that fails, and takes the next', () => {
    draw('remindFails', 'phone');
    act(() => keepVisit(triedAgain(visitNow(), LONG_LIST.id)));
    expect(seen().frame.offlineAsOf).toBe('09:36');
    act(() => keepVisit(triedAgain(visitNow(), LONG_LIST.id)));

    expect(seen().frame.offlineAsOf).toBeNull();
  });

  it.each(['phone', 'portrait', 'landscape'] as const)(
    'keeps the last good time and count when Try again on the list fails, and takes the next, %s',
    (layout) => {
      draw('remindFails', layout);
      const tries = () => {
        aloud.length = 0;
        act(() => seen().frame.onRetry());
        act(() => vi.runAllTimers());

        return [seen().frame.offlineAsOf, seen().list.reminder, ...aloud];
      };

      expect(tries()).toEqual(['09:36', 214, 'Offline · as of 09:36']);
      expect(tries()).toEqual([null, 213]);
    },
  );

  it.each(['phone', 'portrait', 'landscape'] as const)(
    'reads how many a search shows, and nothing once it is cleared, %s',
    (layout) => {
      draw('top', layout);
      aloud.length = 0;
      act(() => seen().list.onTyped('Nwosu'));
      act(() => seen().list.onTyped('Nwosu zz'));
      act(() => seen().list.onTyped(''));
      expect(aloud).toEqual(['3 of 1,000 shown', '0 of 1,000 shown']);
    },
  );

  it('is neither sent nor scheduled from a guest’s page opened offline, and is both from one that is not', () => {
    drawn.layout = 'phone';
    const guest = () => visitNow().lists[LONG_LIST.id]?.[0]?.id ?? '';
    act(() => root.render(<GuestPageScreen key="offline" state="offline" language="en" />));
    expect(sent(guest())).toEqual(NOT_SENT);

    act(() => root.render(<GuestPageScreen key="noReply" state="no-reply" language="en" />));
    expect(sent(guest())).toEqual(SENT);
  });
});
