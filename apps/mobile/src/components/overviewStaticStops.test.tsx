import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ConversationCountsRead, DatesLoad, EventNeed } from '../kit/eventNeeds.ts';
import type { CardStep, DayTile } from '../kit/eventsList.ts';
import { EventCard } from './EventCard.tsx';
import { EventNeedsCard } from './EventNeeds.tsx';

type Props = Record<string, unknown>;

const native = vi.hoisted(() => ({
  os: 'android',
  views: [] as Record<string, unknown>[],
  pressables: [] as Record<string, unknown>[],
  actions: [] as Record<string, unknown>[],
  retryFocus: {} as Record<string, unknown>,
}));
const card = vi.hoisted(() => ({
  step: null as unknown,
  tiles: null as unknown,
}));

vi.mock('react-native', () => ({
  Platform: {
    get OS() {
      return native.os;
    },
  },
  Pressable: (props: Props) => {
    native.pressables.push(props);
    return null;
  },
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} },
  View: ({ children, ...props }: { children?: React.ReactNode }) => {
    native.views.push(props);
    return props['importantForAccessibility' as keyof typeof props] === 'no-hide-descendants' ? (
      <div data-hidden>{children}</div>
    ) : (
      children
    );
  },
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../i18n/index.ts', () => ({ dateLocale: () => 'en' }));
vi.mock('../signedIn.ts', () => ({ rereadOrganisations: () => undefined }));
vi.mock('../tappedSwitch.ts', () => ({ useTappedSwitch: () => undefined }));
vi.mock('../layout/useLayout.ts', () => ({ useLayout: () => ({ kind: 'phone' }) }));
vi.mock('../layout/useWindowDimensions.ts', () => ({ useWindowDimensions: () => ({}) }));
vi.mock('../kit/eventsList.ts', () => ({
  cardStep: () => card.step,
  cardTags: () => [],
  dayTiles: () => card.tiles,
  rowLine: () => 'line',
}));
vi.mock('../kit/scrim.ts', () => ({ scrimFor: () => ({}) }));
vi.mock('./Text.tsx', () => ({
  Text: ({ children }: { children?: React.ReactNode }) => children,
  TitleCap: {},
}));
vi.mock('./Title.tsx', () => ({ WholeWords: () => null }));
vi.mock('./Cover.tsx', () => ({ Confetti: () => null, Cover: () => null, CARD_PIECES: [] }));
vi.mock('./EventMesh.tsx', () => ({ EventMesh: () => null, eventColour: () => '' }));
vi.mock('./EventThumb.tsx', () => ({ Fill: () => null, PhotoFill: () => null, hidden: {} }));
vi.mock('./Glyph.tsx', () => ({ Glyph: () => null }));
vi.mock('./TodayCover.tsx', () => ({ Glass: () => null }));
vi.mock('./TodayParts.tsx', () => ({
  Panel: ({ children }: { children?: React.ReactNode }) => children,
  SectionHead: ({ title, count }: { title: string; count?: number }) => `${title}|${count ?? ''}`,
}));
vi.mock('./AppFrame.tsx', () => ({ FrameSwitched: {} }));
vi.mock('./AnswerHeading.tsx', () => ({ AnswerHeading: () => null }));
vi.mock('./Initials.tsx', () => ({ Initials: () => null }));
vi.mock('./ReadOut.tsx', () => ({ useReadOut: () => undefined }));
vi.mock('./RetryFocus.tsx', () => ({
  RetryFocus: ({ children, ...props }: { children?: React.ReactNode }) => {
    native.retryFocus = props;
    return children;
  },
  useRetryFocus: (retry: () => void) => ({ asked: 0, retry, retryRef: null }),
}));
vi.mock('./SettingsParts.tsx', () => ({ Avatar: () => null, Back: () => null }));
vi.mock('./StatusMark.tsx', () => ({ ShapeMark: () => null }));
vi.mock('./SummaryLoading.tsx', () => ({}));
vi.mock('./SummaryOpen.tsx', () => ({}));
vi.mock('./SummaryOverlays.tsx', () => ({ TitleFocus: {} }));
vi.mock('./SummaryRows.tsx', () => ({
  TextAction: (props: Props) => {
    native.actions.push(props);
    return null;
  },
}));
vi.mock('./Toast.tsx', () => ({ Toast: () => null }));
vi.mock('./settingsShell.ts', () => ({ useShell: () => ({}) }));

const TILES: DayTile[] = [
  { kind: 'day', key: '30', weekday: 'Wed', day: '30', today: true },
  { kind: 'gap', key: 'gap', hidden: 3, more: '+3' },
  { kind: 'day', key: '3', weekday: 'Sun', day: '3', today: false },
];
const NEXT: CardStep = {
  kind: 'next',
  title: 'Next up: Owambe ends',
  when: 'in 1 day',
  you: false,
  overdue: false,
};
const DUPLICATE = {
  kind: 'button',
  line: 'Over',
  label: 'Duplicate',
  action: 'duplicate',
} as const satisfies CardStep;
const STATIC = [
  'todayScreen.today, 30',
  'eventsScreen.moreDays',
  'Sun 3',
  'Next up: Owambe ends. in 1 day',
];

beforeEach(() => {
  native.os = 'android';
  native.views = [];
  native.pressables = [];
  native.actions = [];
  card.step = null;
  card.tiles = null;
});

function drawCard(step: CardStep, tiles: DayTile[] | null = null, onOpen?: () => void) {
  card.step = step;
  card.tiles = tiles;
  const event = { id: 'e', name: 'Owambe', photo: null } as unknown as Parameters<
    typeof EventCard
  >[0]['event'];
  renderToStaticMarkup(
    <EventCard
      event={event}
      now={new Date(0)}
      locale="en"
      wide={false}
      takes={() => true}
      onStep={() => undefined}
      {...(onOpen == null ? {} : { onOpen })}
      testID="card"
    />,
  );
}

function drawNeeds(
  rows: readonly EventNeed[] = [],
  dates: DatesLoad = 'loaded',
  messages: ConversationCountsRead | null = null,
) {
  const nothing = () => undefined;
  return renderToStaticMarkup(
    <EventNeedsCard
      dates={dates}
      rows={rows}
      messages={messages}
      onRetryDates={nothing}
      onRetryMessages={nothing}
      onOpenMessages={nothing}
      onOpenSeating={nothing}
      t={translate as unknown as Parameters<typeof EventNeedsCard>[0]['t']}
    />,
  );
}

const translate = (key: string, values?: { title?: string; due?: string; count?: number }) =>
  values?.count != null
    ? `${key} ${values.count}`
    : values?.title == null
      ? key
      : `${values.title}, ${values.due ?? ''}`;

const labelled = (label: string) =>
  native.views.find((props) => props['accessibilityLabel'] === label);
const heading = () => native.views.find((props) => props['testID'] === 'event.needsYou.heading');

describe("Overview's static words are TalkBack's alone on Android (sc-222021)", () => {
  it.each(STATIC)('leaves "%s" out of Tab', (label) => {
    drawCard(NEXT, TILES);

    expect(labelled(label)).toMatchObject({ screenReaderFocusable: true });
    expect(labelled(label)).not.toHaveProperty('accessible');
  });

  it('leaves the Needs you heading out of Tab, still a heading', () => {
    drawNeeds();

    expect(heading()).toMatchObject({ screenReaderFocusable: true, accessibilityRole: 'header' });
    expect(heading()).not.toHaveProperty('accessible');
  });

  it('keeps them all for VoiceOver', () => {
    native.os = 'ios';
    drawCard(NEXT, TILES);
    drawNeeds();

    for (const view of [...STATIC.map(labelled), heading()])
      expect(view).toMatchObject({ accessible: true });
  });
});

describe('the Needs you heading is one TalkBack stop (sc-223540)', () => {
  const rows = ['Menu', 'Flowers'].map(
    (title) => ({ key: title, title, due: 'Overdue', late: true }) as EventNeed,
  );

  it.each([
    ['two rows', rows, 'loaded', 'todayScreen.needsHead 2', '2'],
    ['one row', rows.slice(1), 'loaded', 'todayScreen.needsHead 1', '1'],
    ['no rows', [], 'loaded', 'todayScreen.needsYou', ''],
    ['the dates loading', [], 'loading', 'todayScreen.needsYou', ''],
    ['the dates failed', [], 'failed', 'todayScreen.needsYou', ''],
  ] as const)('says it whole and hides the drawn words: %s', (_, needs, dates, said, count) => {
    const drawn = drawNeeds(needs, dates);

    expect(heading()).toMatchObject({ accessibilityRole: 'header', accessibilityLabel: said });
    expect(drawn).toContain(`<div data-hidden="true">todayScreen.needsYou|${count}</div>`);
  });
});

describe('the Needs you status is a TalkBack stop after the heading (sc-223540)', () => {
  const unread = (failed: boolean): ConversationCountsRead => ({ counts: null, failed });

  it.each([
    ['nothing needs you', 'loaded', null, 'todayScreen.nothingNeedsYou'],
    ['the dates loading', 'loading', null, 'timeline.loading'],
    ['the dates failed', 'failed', null, 'timeline.failed'],
    ['the messages loading', 'loaded', unread(false), 'eventMessages.overviewLoading'],
    ['the messages failed', 'loaded', unread(true), 'eventMessages.overviewFailed'],
  ] as const)('leaves no words for the card to say first: %s', (_, dates, messages, status) => {
    const drawn = drawNeeds([], dates, messages);
    const stops = native.views.filter((props) => props['screenReaderFocusable'] === true);

    expect(stops.map((props) => props['accessibilityLabel'])).toEqual([
      'todayScreen.needsYou',
      status,
    ]);
    expect(drawn.replaceAll(/<div data-hidden="true">.*?<\/div>/gu, '')).toBe('');
  });
});

describe("the card's step button (sc-222021)", () => {
  it('is no stop where it only keeps its room', () => {
    drawCard({ kind: 'none', keeps: DUPLICATE });

    expect(native.pressables).toEqual([
      expect.objectContaining({ testID: 'card.unseen.step', accessible: false, focusable: false }),
    ]);
  });

  it('stays a stop where it is shown', () => {
    drawCard(DUPLICATE);

    expect(native.pressables).toEqual([
      expect.objectContaining({ testID: 'card.step', accessible: true, focusable: true }),
    ]);
  });
});

describe("the card's way into its event on Events (sc-223541)", () => {
  const open = () => undefined;
  const stops = () => native.pressables.filter((props) => props['focusable'] !== false);

  it('is one stop, the link the event is named by', () => {
    drawCard(NEXT, TILES, open);

    expect(stops()).toEqual([
      expect.objectContaining({
        testID: 'card.open',
        accessibilityRole: 'link',
        accessibilityLabel: 'Owambe',
        onPress: open,
      }),
    ]);
  });

  it('still opens from a touch anywhere on the card', () => {
    drawCard(NEXT, TILES, open);

    expect(native.pressables.filter((props) => props['onPress'] === open)).toHaveLength(2);
  });

  it('leaves the step its own stop, after the link', () => {
    drawCard(DUPLICATE, null, open);

    expect(stops().map((props) => props['testID'])).toEqual(['card.open', 'card.step']);
  });

  it("keeps the step's foot a view of its own, as wide as the name, so Android's Tab meets the name first", () => {
    drawCard(DUPLICATE, null, open);

    expect(native.views).toContainEqual(
      expect.objectContaining({ pointerEvents: 'box-none', collapsable: false }),
    );
  });
});

describe('the Needs you rows (sc-222123)', () => {
  const need = (key: string, opens?: EventNeed['opens']) =>
    ({ key, title: key, due: 'Overdue', late: true, opens }) as EventNeed;
  const mixed = [need('Menu'), need('Share tables', 'seating'), need('Flowers')];
  const row = (title: string) => labelled(`${title}, Overdue`);

  it('leaves a row that opens nothing out of Tab, heard whole and with no action', () => {
    drawNeeds(mixed);

    for (const title of ['Menu', 'Flowers']) {
      expect(row(title)).toMatchObject({ screenReaderFocusable: true });
      expect(row(title)).not.toHaveProperty('accessible');
      expect(row(title)).not.toHaveProperty('accessibilityRole');
    }
  });

  it('hides the drawn words of a row that opens nothing (sc-223540)', () => {
    const drawn = drawNeeds(mixed);

    for (const title of ['Menu', 'Flowers'])
      expect(drawn).toContain(`<div data-hidden="true">${title}Overdue</div>`);
  });

  it('keeps the row that opens Seating as the one stop, a button', () => {
    drawNeeds(mixed);

    expect(native.pressables).toEqual([
      expect.objectContaining({
        testID: 'event.needsYou.shareTables',
        accessibilityRole: 'button',
        accessibilityLabel: 'Share tables, Overdue',
      }),
    ]);
    expect(native.pressables[0]).not.toHaveProperty('focusable');
  });

  it('keeps the rows for VoiceOver', () => {
    native.os = 'ios';
    drawNeeds(mixed);

    expect(row('Menu')).toMatchObject({ accessible: true });
  });

  it('names what a retry hands the keys to (sc-223664)', () => {
    drawNeeds([], 'loading');
    expect(native.retryFocus).toMatchObject({ pending: true });

    drawNeeds([], 'failed');
    expect(native.actions.at(-1)).toMatchObject({ nativeID: native.retryFocus['retryId'] });

    drawNeeds(mixed);
    const { cardId, rowPrefix, pending } = native.retryFocus;
    expect(pending).toBe(false);
    expect(native.views).toContainEqual(expect.objectContaining({ nativeID: cardId }));
    expect(native.pressables.map((props) => props['nativeID'])).toEqual([
      expect.stringMatching(new RegExp(`^${String(rowPrefix)}`, 'u')),
    ]);
  });
});
