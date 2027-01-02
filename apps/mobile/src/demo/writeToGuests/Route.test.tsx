// @vitest-environment jsdom
import {
  type ComponentProps,
  type ReactNode,
  act,
  createContext,
  useContext,
  useEffect,
} from 'react';
import { type Root, createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AREA_WORDS } from '../events/EventsWords.ts';
import { eventHref } from '../overviewStages/overviewStagesRules.ts';
import {
  type Return,
  begun,
  eventOf,
  guestsIn,
  keepVisit,
  kept as keptIn,
  relisted,
  visitNow,
} from '../overviewStages/overviewStagesVisit.ts';
import { WriteForEvent } from './Route.tsx';
import type { Composer } from './WriteComposer.tsx';
import type { WriteFrame } from './WriteFrame.tsx';
import type { MessagesList } from './WriteList.tsx';
import { writtenTo } from './writeFlow.ts';
import { ASKS_MORE } from './writeSample.ts';
import type { StateKey } from './writeStates.ts';
import { NOT_REPLIED, writeHref } from './writeForEvent.ts';
import { useFrameBack } from './backForTests.ts';

interface Page {
  key: number;
  name: string;
  params: Record<string, string>;
}

/** The app's stack of pages, by the router's own rules: every page behind stays as it is, and going to one that is not behind takes this page's place. */
const stack = vi.hoisted(() => ({ pages: [] as Page[], made: 0, changed: () => {} }));
const { Whole } = vi.hoisted(() => ({
  Whole: ({ children }: { children?: ReactNode }) => children,
}));
const Here = createContext(true);
const heard = vi.hoisted(() => [] as string[]);

const pageOf = (href: string): Page => {
  const { pathname, searchParams } = new URL(href, 'exp://demo');
  stack.made += 1;

  return {
    key: stack.made,
    name: pathname.split('/').at(-1) ?? '',
    params: Object.fromEntries(searchParams),
  };
};
const put = (pages: Page[]) => {
  stack.pages = pages;
  stack.changed();
};

vi.mock('expo-router', () => ({
  router: {
    push: (href: string) => put([...stack.pages, pageOf(href)]),
    back: () => put(stack.pages.slice(0, -1)),
    dismiss: (pages: number) => put(stack.pages.slice(0, -pages)),
    canGoBack: () => stack.pages.length > 1,
    dismissTo: (href: string) => {
      const to = pageOf(href);
      const at = stack.pages.map(({ name }) => name).lastIndexOf(to.name);
      const was = stack.pages[at];
      put(
        was == null
          ? [...stack.pages.slice(0, -1), to]
          : [...stack.pages.slice(0, at), { ...was, params: to.params }],
      );
    },
  },
  useNavigation: () => ({ getState: () => ({ routes: stack.pages }) }),
  useFocusEffect: (told: () => void) => {
    const here = useContext(Here);
    useEffect(() => {
      if (here) told();
    }, [here, told]);
  },
}));
vi.mock('../../components/Screen.tsx', () => ({ SETTLED_MS: 0 }));
vi.mock('../../components/screenReaderFocus.ts', () => ({
  moveScreenReaderFocus: vi.fn(),
  useScreenReaderOn: () => false,
}));
vi.mock('../../components/ReadOut.tsx', () => ({ readOut: (words: string) => heard.push(words) }));
vi.mock('../../components/keyboardWatch.ts', () => ({ putKeysAway: () => undefined }));
vi.mock('../../components/settingsShell.ts', () => ({
  useShell: () => ({ layout: 'phone', tell: () => undefined }),
}));
vi.mock('../../components/Text.tsx', async () => ({
  TitleCap: (await import('react')).createContext(1),
}));
vi.mock('../../components/useSystemBack.ts', () => ({
  useSystemBack: (on: boolean, systemBack: () => void) =>
    seen(useContext(Here), { systemBack: on ? systemBack : () => undefined }),
}));
vi.mock('../../layout/useLayout.ts', () => ({ useSideListWidth: () => 330 }));
vi.mock('../automaticMessages/AutomaticPane.tsx', () => ({
  AutomaticLayers: () => null,
  AutomaticPane: () => null,
}));
vi.mock('../automaticMessages/AutomaticSummary.tsx', () => ({ AutomaticSummary: () => null }));
vi.mock('../automaticMessages/AutomaticWho.tsx', () => ({ WhoReached: () => null }));
vi.mock('../automaticMessages/AutomaticWhoFoot.tsx', () => ({
  useWhoFoot: () => ({ room: 0, foot: null }),
}));
vi.mock('../coverEditor/CoverEditorKit.tsx', () => ({ LOOK: {} }));
vi.mock('../events/Route.tsx', () => ({ EventsShell: Whole }));
vi.mock('../layerHooks.ts', () => ({ hiddenBehind: () => ({}) }));
vi.mock('../Behind.tsx', () => import('../behindForTests.tsx'));
vi.mock('react-native', () => ({
  ScrollView: Whole,
  Platform: { OS: 'ios' },
  StyleSheet: { create: (styles: unknown) => styles },
  TextInput: { State: { currentlyFocusedInput: () => null } },
  View: Whole,
  useWindowDimensions: () => ({ fontScale: 1 }),
}));
vi.mock('./WriteCheck.tsx', () => ({ CheckSheet: () => null }));
vi.mock('./WriteComposer.tsx', () => ({
  Composer: ({ act: go, asOf, flow, typing, onClose }: ComponentProps<typeof Composer>) => {
    seen(useContext(Here), { go, asOf, onClose, typing, written: flow.written });

    return null;
  },
}));
vi.mock('./WriteField.tsx', () => ({ tokenNames: () => ({}) }));
vi.mock('./WriteGuestsTab.tsx', () => ({ GuestsTab: () => null }));
vi.mock('./WriteInsert.tsx', () => ({ InsertMenu: () => null }));
vi.mock('./WriteLayer.tsx', () => ({ LayerBody: Whole, Over: Whole, useSpot: () => null }));
vi.mock('./WriteNoAccess.tsx', () => ({ NoAccess: () => null }));
vi.mock('./WriteMessage.tsx', () => ({ MessagePage: () => null }));
vi.mock('./WritePreview.tsx', () => ({ PreviewAs: () => null }));
vi.mock('./WriteQuestion.tsx', () => ({ CancelQuestion: () => null, LeaveQuestion: () => null }));
vi.mock('./WriteTalk.tsx', () => ({ TalkPage: () => null, talkName: () => '' }));
vi.mock('./WriteFollowUp.tsx', () => ({ FollowPreview: () => null }));
vi.mock('./WriteQueue.tsx', () => ({ WaitingPage: () => null }));
vi.mock('./WriteToast.tsx', () => ({ BackInTheBox: () => null }));
vi.mock('./WriteTo.tsx', () => ({ ToPicker: () => null }));
vi.mock('./WriteWhen.tsx', () => ({ WhenSheet: () => null }));
vi.mock('./WriteEvent.tsx', () => ({ EventLine: () => null }));
vi.mock('./WriteFrame.tsx', () => ({
  useFrameBar: () => null,
  useFoot: () => 0,
  useGutter: () => 0,
  WriteFrame: ({ children, ...frame }: ComponentProps<typeof WriteFrame>) => {
    seen(useContext(Here), { frame });
    useFrameBack(frame);

    return children;
  },
}));
vi.mock('./WriteList.tsx', () => ({
  StartCard: () => null,
  MessagesList: ({ flow, acts }: ComponentProps<typeof MessagesList>) => {
    seen(useContext(Here), { flow, onNew: acts.onNew });

    return null;
  },
}));

interface Drawn {
  frame: Omit<ComponentProps<typeof WriteFrame>, 'children'>;
  flow: ComponentProps<typeof MessagesList>['flow'];
  onNew: () => void;
  go: ComponentProps<typeof Composer>['act'];
  asOf: string | null;
  typing: boolean;
  written: ComponentProps<typeof Composer>['flow']['written'];
  onClose: () => void;
  systemBack: () => void;
}
const boxes: { front: Partial<Drawn>; behind: Partial<Drawn> } = { front: {}, behind: {} };
const seen = (here: boolean, part: Partial<Drawn>) =>
  Object.assign(here ? boxes.front : boxes.behind, part);
let root: Root;

const WEDDING = eventOf('planning');
const OVERVIEW = eventHref(WEDDING);
const LIST = `/demo/guest-list?event=${WEDDING}`;
const BOX = writeHref(WEDDING, null, 'en');
const REMINDER = writeHref(WEDDING, NOT_REPLIED, 'en');

function Stack() {
  return stack.pages.map(({ key, name, params }, at) => (
    <Here.Provider key={key} value={at === stack.pages.length - 1}>
      {name === 'write-to-guests' && (
        <WriteForEvent
          key={`${params.event}.${params.to ?? ''}`}
          event={params.event ?? ''}
          asked={params.to ?? null}
          typed={(params.state ?? null) as StateKey | null}
          language="en"
        />
      )}
    </Here.Provider>
  ));
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  heard.length = 0;
  Object.assign(stack, { pages: [], made: 0, changed: () => root.render(<Stack />) });
  Object.assign(boxes, { front: {}, behind: {} });
  root = createRoot(document.createElement('div'));
  keepVisit(begun('planning'));
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
});

const at = (...hrefs: string[]) => act(() => put(hrefs.map(pageOf)));
const open = (href: string) => act(() => put([...stack.pages, pageOf(href)]));
const names = () => stack.pages.map(({ name }) => name);
const box = (which: keyof typeof boxes = 'front') => boxes[which] as Drawn;
const write = (title: string, which: keyof typeof boxes = 'front') =>
  act(() => box(which).go({ do: 'write', part: { title } }));
const guests = () => act(() => box().frame.onArea('guests'));
const press = (area: 'messages' | 'people') => act(() => box().frame.ways?.[AREA_WORDS[area]]?.());
const titles = ({ drafts }: Pick<Drawn['flow'], 'drafts'>) =>
  drafts.map(({ written }) => written.title);
const kept = () => titles(visitNow().letters[WEDDING] ?? { drafts: [] });

it.each([
  ['the Overview', [OVERVIEW, BOX], ['overview-stages', 'guest-list']],
  ['People', [OVERVIEW, LIST, '/demo/people', BOX], ['overview-stages', 'guest-list']],
  ['the list', [LIST, REMINDER], ['guest-list']],
])('Guests opens the event’s own list from a box opened on %s (sc-190518)', (_on, pages, left) => {
  at(...pages);
  guests();

  expect(names()).toEqual(left);
  expect(stack.pages.at(-1)?.params).toMatchObject({ event: WEDDING });
});

it('Guests closes a guest’s page left open on the list, each time it is pressed', () => {
  vi.useFakeTimers();
  at(LIST, REMINDER);
  guests();
  const first = stack.pages.at(-1)?.params.n;
  vi.advanceTimersByTime(1000);
  open(REMINDER);
  guests();

  expect(first).toBeDefined();
  expect(stack.pages.at(-1)?.params.n).not.toBe(first);
  vi.useRealTimers();
});

it('Back is the event’s own on Messages, and leaves a reminder for the page it was opened from (sc-190507)', () => {
  at(LIST, OVERVIEW, BOX);
  expect(box().frame.leave).toBeUndefined();

  at(LIST, OVERVIEW, REMINDER);
  act(() => box().frame.leave?.());

  expect(names()).toEqual(['guest-list', 'overview-stages']);
});

it('opens to one guest with a state’s words typed and the keyboard up, by a link that says so', () => {
  const id = guestsIn(begun('planning'), WEDDING)?.[0]?.id ?? '';
  const to = { kind: 'chosen', ids: [id] };
  at(OVERVIEW, writeHref(WEDDING, id, 'en', 'typing-one'));
  expect([box().typing, box().written]).toEqual([
    true,
    expect.objectContaining({ to, wire: ASKS_MORE }),
  ]);
  at(OVERVIEW, writeHref(WEDDING, id, 'en'));

  expect(box().written).toMatchObject({ to, wire: '' });
});

describe('Close on a reminder another page asked for (sc-190512, OV-42)', () => {
  const FILTERED = `${LIST}&filter=noreply`;
  const GUEST = `/demo/guest-page?event=${WEDDING}`;
  const ONE = writeHref(WEDDING, guestsIn(begun('planning'), WEDDING)?.[0]?.id ?? '', 'en');

  it.each([
    ['Close', 'the list as it was filtered', FILTERED, REMINDER, () => box().onClose()],
    [
      'The system’s Back',
      'the list as it was filtered',
      FILTERED,
      REMINDER,
      () => box().systemBack(),
    ],
    ['Close', 'the guest’s own page', GUEST, ONE, () => box().onClose()],
  ])('%s goes back to %s while nothing is written', (_by, _to, from, asked, leaves) => {
    at(OVERVIEW, from, asked);
    expect(box().flow.page.kind).toBe('compose');
    const behind = stack.pages[1];
    act(leaves);

    expect(stack.pages.at(-1)).toBe(behind);
    expect(kept()).toEqual([]);
  });

  it('shows what was written as a row in Messages', () => {
    at(FILTERED, REMINDER);
    write('Please reply');
    act(() => box().onClose());

    expect(names()).toEqual(['guest-list', 'write-to-guests']);
    expect(box().flow.page.kind).toBe('list');
    expect(kept()).toEqual(['Please reply']);
  });

  it('stays in Messages for the next blank message, which was begun there', () => {
    at(FILTERED, REMINDER);
    write('Please reply');
    act(() => box().onClose());
    act(() => box().onNew());
    act(() => box().onClose());

    expect(names()).toEqual(['guest-list', 'write-to-guests']);
    expect(box().flow.page.kind).toBe('list');
  });
});

it('is one box: Messages on People goes back to it, as it was left (sc-190522)', () => {
  at(LIST, REMINDER);
  write('Please reply');
  press('people');
  expect(names()).toEqual(['guest-list', 'write-to-guests', 'people']);
  press('messages');

  expect(names()).toEqual(['guest-list', 'write-to-guests']);
  expect([box().flow.page.kind, box().flow.written.title]).toEqual(['compose', 'Please reply']);
});

it('never puts older words over newer ones, where a second reminder is opened over the first', () => {
  at(OVERVIEW, REMINDER);
  write('Please reply');
  open(LIST);
  open(REMINDER);
  write('A second one');
  expect(kept()).toEqual(['A second one', 'Please reply']);
  write('Typed behind', 'behind');
  expect(kept()).toEqual(['A second one', 'Please reply']);

  act(() => put(stack.pages.slice(0, -2)));
  expect(titles(box().flow)).toEqual(['A second one', 'Please reply']);
  act(() => box().onNew());
  write('A third');
  expect(kept()).toEqual(['A third', 'A second one', 'Please reply']);
});

it('counts the guests again where the list has changed since the box was left', () => {
  at(OVERVIEW, BOX);
  const before = box().flow.people.length;
  press('people');
  act(() =>
    keepVisit(relisted(visitNow(), WEDDING, (guestsIn(visitNow(), WEDDING) ?? []).slice(1))),
  );
  press('messages');

  expect(box().flow.people).toHaveLength(before - 1);
});

it.each([
  ['on a connection', null, 1],
  ['offline', '09:36', 0],
])(
  'tells a screen reader a message is scheduled only where it is: %s (sc-190518)',
  (_on, offlineAsOf, times) => {
    const visit = begun('planning');
    const wedding = visit.events[WEDDING];
    if (wedding == null) throw new Error('the wedding is not open');
    keepVisit({
      ...visit,
      events: { [WEDDING]: { ...wedding, told: { ...wedding.told, offlineAsOf } } },
    });
    at(LIST, REMINDER);
    write('Please reply');
    act(() => box().go({ do: 'schedule', goesAt: '2026-10-25T09:00:00Z' }));

    expect(heard).toHaveLength(times);
    expect(visitNow().letters[WEDDING]?.messages).toHaveLength(times);
  },
);

describe('a reminder prepared offline (sc-190518, GL-05)', () => {
  const offline = (returns: Partial<Return> = {}) => {
    const visit = begun('planning');
    const wedding = visit.events[WEDDING];
    const owed = guestsIn(visit, WEDDING)?.find((one) => one.reply === 'noReply' && one.invited);
    if (wedding == null || owed == null) throw new Error('the wedding is not open');
    keepVisit(
      keptIn(visit, WEDDING, {
        told: { ...wedding.told, offlineAsOf: '09:36' },
        returns: { alone: false, fails: 0, replied: owed.name, ...returns },
      }),
    );
    at(LIST, REMINDER);
    act(() =>
      box().go({
        do: 'write',
        part: { title: 'Please reply', wire: 'Can you come?', channels: ['email', 'sms'] },
      }),
    );
  };
  const written = () => box().flow.written;
  const count = () => writtenTo(box().flow).length;
  const waits = (time: number) => act(() => vi.advanceTimersByTime(time));
  const tryAgain = () => {
    act(() => box().frame.onRetry?.());
    waits(1200);
  };

  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ['when asked', {}, () => tryAgain()],
    ['by itself, as the connection comes back', { alone: true }, () => waits(5000)],
  ])('counts again %s, keeps what was written and sends nothing', (_when, returns, reads) => {
    offline(returns);
    const before = count();
    const was = written();
    expect(box().asOf).toBe('09:36');
    expect(box().frame.offlineAsOf).toBe('09:36');
    reads();

    expect(count()).toBe(before - 1);
    expect([box().asOf, box().frame.offlineAsOf]).toEqual([null, null]);
    expect(written()).toBe(was);
    expect(box().flow.messages).toEqual([]);
    act(() => box().go({ do: 'schedule', goesAt: '2026-10-25T09:00:00Z' }));
    expect(box().flow.messages).toHaveLength(1);
  });

  it('keeps the last count and its time after a read that fails, and says so once', () => {
    offline({ fails: 1 });
    const before = count();
    tryAgain();
    expect([count(), box().asOf]).toEqual([before, '09:36']);
    expect(heard).toEqual(['Still offline']);
    act(() => box().go({ do: 'schedule', goesAt: '2026-10-25T09:00:00Z' }));
    expect(box().flow.messages).toEqual([]);
    tryAgain();

    expect([count(), box().asOf]).toEqual([before - 1, null]);
  });

  it('keeps the words where nobody is left to write to, and says that on Send', () => {
    offline();
    act(() =>
      keepVisit(
        relisted(
          visitNow(),
          WEDDING,
          (guestsIn(visitNow(), WEDDING) ?? []).map((one) => ({ ...one, reply: 'coming' })),
        ),
      ),
    );
    tryAgain();
    act(() => box().go({ do: 'send' }));

    expect([count(), box().flow.problem, box().flow.page.kind]).toEqual([0, 'nobody', 'compose']);
    expect(written().title).toBe('Please reply');
  });
});
