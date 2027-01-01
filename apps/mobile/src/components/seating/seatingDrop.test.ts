// @vitest-environment jsdom
import {
  ApiError,
  type OrganisationEvent,
  SECTION_COLOURS,
  type Seating,
  type SeatingPlan,
} from '@soirely/api-client';
import {
  type ReactNode,
  type Ref,
  act,
  createContext,
  createElement,
  useEffect,
  useImperativeHandle,
} from 'react';
import { createRoot } from 'react-dom/client';
import type { ViewInstance } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { padFor } from '../../kit/seatingCaption.ts';
import { PAD_FRAME, type RoomView, fitRoom } from '../../kit/seatingRoom.ts';
import { tokens } from '../../theme/tokens.ts';
import { fieldFocused, fieldReshaped } from '../focusedField.ts';

type Props = Record<string, unknown> & { children?: ReactNode };

const drawn = new Map<string, Props>();
const seen = vi.hoisted(() => ({
  keysAway: vi.fn(),
  scrollTo: vi.fn(),
  scrollLaidOut: vi.fn(),
  moveKeys: vi.fn(),
  focusScreenReader: vi.fn(),
  addTable: vi.fn(() => new Promise(() => undefined)),
  addRow: vi.fn(),
  addSection: vi.fn(() => new Promise(() => undefined)),
  changeRoom: vi.fn(() => new Promise(() => undefined)),
  changeSection: vi.fn(() => new Promise(() => undefined)),
  arrange: vi.fn(() => new Promise(() => undefined)),
  seatGuest: vi.fn(),
  swapGuests: vi.fn(),
  layouts: vi.fn(),
  fromLayout: vi.fn(),
  read: vi.fn(),
  shareTables: vi.fn(),
  view: 'plan',
  stale: null as { at: Date } | null,
  refreshing: false,
  justBack: false,
  kind: 'phone',
  platform: 'ios',
  reader: false,
  largeText: false,
  fontScale: 1,
  widths: {} as Record<string, number>,
  wordWidth: 0,
  captionMeasured: true,
  boxes: null as Record<string, { y: number; height: number }> | null,
  scrolled: vi.fn(),
  keyboardCover: 0,
  keyboardRoom: null as number | null,
  seating: null as unknown,
  live: null as {
    heard: (heard: { kind: 'reread' } | { kind: 'seating'; seating: unknown }) => void;
  } | null,
}));

/** A host that keeps the props it was last drawn with under its testID, and shows its words. */
function host(words: (props: Props) => unknown = () => null) {
  return function Host(props: Props) {
    const id = props.testID as string | undefined;
    if (id != null) drawn.set(id, props);

    return createElement(
      'div',
      { 'data-testid': id, style: Object.assign({}, ...[props.style].flat(3).filter(Boolean)) },
      words(props) as ReactNode,
      typeof props.children === 'function' ? null : props.children,
    );
  };
}
/** Where a view stands in the window, for a test that sets `seen.boxes`; one with no testID is the line tapped. */
const measured = (id: unknown) => ({
  measureInWindow: (tell: (x: number, y: number, w: number, h: number) => void) => {
    const at = seen.boxes?.[typeof id === 'string' ? id : 'line'];
    if (at != null) tell(0, at.y, 800, at.height);
  },
});
const STRIP = 140;
const FITS = { 'seating.viewsBox': 300, 'seating.printBox': 90 };
const TOO_WIDE = { 'seating.viewsBox': 680, 'seating.printBox': 90 };
const PRINT_TOO_WIDE = { 'seating.viewsBox': 300, 'seating.printBox': 480 };
/** Reports a size once, as a real view does, so the floor plan has a room to draw. */
const LaidOut = ({ ref, ...props }: Props) => {
  useImperativeHandle(ref as Ref<unknown>, () => measured(props.testID));
  const onLayout = props.onLayout as ((event: unknown) => void) | undefined;
  useEffect(() => {
    const style = Object.assign({}, ...[props.style].flat(3).filter(Boolean));
    const height =
      seen.platform === 'android' ? (style.minHeight ?? (props.style == null ? 0 : 600)) : 600;
    const width = seen.widths[String(props.testID)] ?? 800;
    onLayout?.({
      nativeEvent: {
        layout: { x: 0, y: 0, width, height: props.testID === 'seating.strip' ? STRIP : height },
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as the view is laid out
  }, []);

  return host()(props);
};
const nothing = () => null;
const labelled = host((props) => props.label);

vi.mock('react-native', () => ({
  Platform: {
    get OS() {
      return seen.platform;
    },
  },
  Keyboard: {
    addListener: () => ({ remove: () => undefined }),
    isVisible: () => false,
  },
  Pressable: host(),
  ScrollView: (props: Props) => {
    useImperativeHandle(props.ref as Ref<unknown>, () => ({
      ...measured(props.testID),
      scrollTo: (to: { y: number }) => {
        seen.scrollTo(to);
        seen.scrolled(props.testID, to.y);
      },
    }));
    return host()(props);
  },
  View: LaidOut,
  RefreshControl: () => null,
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} },
  useWindowDimensions: () => ({ fontScale: seen.fontScale, width: 1180, height: 820 }),
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaFrame: () => ({ height: 800 }),
  useSafeAreaInsets: () => ({ bottom: 0 }),
}));
vi.mock('react-i18next', () => {
  const t = (key: string, values?: Record<string, unknown>) =>
    values?.name == null ? key : `${key} ${String(values.name)}`;
  return { useTranslation: () => ({ t }) };
});
vi.mock('../../i18n/index.ts', () => ({ dateLocale: () => 'en' }));
vi.mock('../../api.ts', () => ({
  api: {
    seating: seen.read,
    changeTableSharing: seen.shareTables,
    seatingNumbers: () => Promise.resolve(null),
    addSeatingTable: seen.addTable,
    addSeatingRow: seen.addRow,
    addSeatingSection: seen.addSection,
    changeSeatingRoom: seen.changeRoom,
    changeSeatingSection: seen.changeSection,
    arrangeSeating: seen.arrange,
    seatGuest: seen.seatGuest,
    swapGuests: seen.swapGuests,
    seatingLayouts: seen.layouts,
    startSeatingPlanFromLayout: seen.fromLayout,
  },
}));
vi.mock('../../offline.ts', () => {
  const still = {
    watch: (read: unknown) => read,
    freshen: () => undefined,
    keep: () => undefined,
    refreshing: false,
  };

  return {
    useOffline: () => ({ ...still, stale: seen.stale, refreshing: seen.refreshing }),
    useHandOffline: () => undefined,
    usePullToRefresh: () => ({}),
  };
});
vi.mock('expo-network', () => ({
  getNetworkStateAsync: () => Promise.resolve({ isConnected: true }),
}));
vi.mock('../../kit/serverNow.ts', () => ({
  useServerNow: () => new Date('2026-12-12T12:00:00Z'),
}));
vi.mock('./ShareTables.tsx', () => ({
  ShareTablesCard: (props: Props) => host()({ ...props, testID: 'share' }),
  ShareTablesAsk: (props: Props) => host()({ ...props, testID: 'share.ask' }),
}));
vi.mock('../useOfflineAsOf.ts', () => ({
  useOfflineAsOf: (at: Date | null) => (at == null ? null : 'Offline · as of 18:42'),
}));
vi.mock('../../kit/seatingKept.ts', () => ({
  afterFailedRead: () => null,
  keepPlan: () => undefined,
  rekeepPlan: () => undefined,
}));
vi.mock('../../kit/seatingViewKept.ts', () => ({
  keepView: () => undefined,
  keptView: () => Promise.resolve(seen.view),
}));
vi.mock('../../signedIn.ts', () => ({ useSignedIn: () => ({ organisation: null }) }));
vi.mock('../../layout/useLayout.ts', () => ({
  useLayout: () => ({ kind: seen.kind }),
  useAccessibilitySizes: () => false,
}));
vi.mock('../../layout/textSize.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../layout/textSize.ts')>()),
  atAccessibilitySizes: () => seen.largeText,
}));
vi.mock('../../reducedMotion.ts', () => ({ useReducedMotion: () => true }));
vi.mock('../keyboardWatch.ts', () => ({
  putKeysAway: seen.keysAway,
  onceKeysDownThen: (then: () => void) => {
    then();
    return () => undefined;
  },
  scrollLaidOut: seen.scrollLaidOut,
  keyboardTopNow: () => null,
  settledLift: () => ({ lift: () => undefined, cancel: () => undefined }),
  useKeyboardTop: () => null,
  useKeysCover: (_ref: unknown, _origin: unknown, { on }: { on: boolean }) => ({
    cover: on ? seen.keyboardCover : 0,
    room: on ? seen.keyboardRoom : null,
    measure: () => undefined,
  }),
}));
vi.mock('../Text.tsx', () => ({
  Text: (props: Props) => {
    const onLayout = props.onLayout as ((event: unknown) => void) | undefined;
    useEffect(() => {
      if (props.testID === 'seating.captionSizer' && seen.captionMeasured)
        onLayout?.({ nativeEvent: { layout: { x: 0, y: 0, width: 141.4, height: 17.6 } } });
      // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as the view is laid out
    }, []);

    return host()(props);
  },
  TitleCap: createContext(null),
}));
vi.mock('../Title.tsx', () => ({
  BodyTitle: host(),
  MeasuredWords: ({ onWidth }: { onWidth: (word: string, width: number) => void }) => {
    useEffect(() => {
      if (seen.wordWidth > 0) onWidth('', seen.wordWidth);
      // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as the words are laid out
    }, []);
    return null;
  },
}));
vi.mock('../topTitle.ts', () => ({ PAGE_TITLE: 30, pageTitle: {} }));
vi.mock('../bodyEdges.ts', () => ({ bodyEdges: () => [] }));
vi.mock('../Events.tsx', () => ({ EventsFailed: nothing }));
vi.mock('../FrameOverlay.tsx', () => ({ OverTabs: host() }));
vi.mock('../Screen.tsx', () => ({ Screen: host(), SETTLED_MS: 0, useWindowOrigin: () => 0 }));
vi.mock('../screenReaderFocus.ts', () => ({
  moveScreenReaderFocus: () => undefined,
  moveKeys: seen.moveKeys,
  focusScreenReaderWithFallback: seen.focusScreenReader,
  useScreenReaderOn: () => seen.reader,
}));
vi.mock('../Skeleton.tsx', () => ({ Skeleton: nothing }));
vi.mock('../TodayCover.tsx', () => ({ phoneTabBarClearance: () => 0 }));
vi.mock('../BellButton.tsx', () => ({ PaneBell: nothing, usePaneAssistant: () => null }));
vi.mock('../assistant/EventAssistant.tsx', () => ({ useEventAssistant: () => null }));
vi.mock('../assistant/SeatCard.tsx', () => ({
  SeatBar: nothing,
  SeatBanner: nothing,
  useSeatBarRoom: () => ({ room: 0, measured: () => undefined }),
}));
vi.mock('../Glyph.tsx', () => ({ Glyph: nothing }));
vi.mock('../Summary.tsx', () => ({
  SummaryCard: host(),
  CardSays: host((props) => props.text),
  OnCard: host((props) => props.text),
  StepButton: labelled,
  GlassStep: labelled,
}));
vi.mock('../EventCard.tsx', () => ({ CardBackdrop: nothing }));
vi.mock('../RadioMark.tsx', () => ({ RadioMark: nothing }));
vi.mock('react-native-svg', () => ({
  default: nothing,
  Circle: nothing,
  Ellipse: nothing,
  G: nothing,
  Path: nothing,
  Rect: nothing,
}));
vi.mock('../StatusMark.tsx', () => ({ ShapeMark: nothing }));
vi.mock('../AlertLine.tsx', () => ({ AlertLine: nothing }));
vi.mock('../OnOffSwitch.tsx', () => ({ OnOffSwitch: host() }));
vi.mock('../ReadOut.tsx', () => ({ ReadOut: host() }));
vi.mock('../Field.tsx', () => ({
  Field: host((props) => props.label),
  TextField: host((props) => props.value),
  UnitField: host((props) => props.value),
}));
vi.mock('../Sheet.tsx', () => ({
  Sheet: (props: Props) => (props.open === true ? host()(props) : null),
  SheetScrollView: host(),
}));
vi.mock('../SettingsParts.tsx', () => ({ Pill: labelled, Avatar: nothing }));
vi.mock('../SummaryRows.tsx', () => ({
  Row: host((props) => [props.title, props.line, props.below, props.trail] as unknown),
  RowList: (props: { items: { key: string; row: ReactNode }[] }) =>
    createElement(
      'div',
      null,
      ...props.items.map((item) => createElement('div', { key: item.key }, item.row)),
    ),
  TextAction: (props: Props) => {
    useImperativeHandle(props.ref as Ref<unknown>, () => ({ opener: props.testID }));
    return labelled(props);
  },
  TurningMark: nothing,
}));
vi.mock('./SeatingMarks.tsx', () => ({
  CHAIR_SIDE: 24,
  TILE_SIDE: 40,
  SECTION_INK: {},
  BareShapeTile: (props: Props) => {
    drawn.set(`tile.${String(props.shape)}`, props);
    return null;
  },
  ChairMark: nothing,
  CountBadge: nothing,
  GlyphTile: nothing,
  ProposedLine: nothing,
  SeatIcon: nothing,
  presenceInk: () => undefined,
  ShapeTile: nothing,
}));
vi.mock('./SeatingMiniMap.tsx', () => ({ SeatingMiniMap: nothing }));
vi.mock('./SeatingPresence.tsx', () => ({
  ColleagueNote: nothing,
  SeatingPeopleList: nothing,
  SeatingPresence: nothing,
}));
vi.mock('./SeatingPrintSheet.tsx', () => ({
  PrintButton: (props: Props) => host()({ ...props, testID: 'seating.print.open' }),
  SeatingPrintSheet: (props: Props) => host()({ testID: 'seating.print', open: props.open }),
}));
vi.mock('./SeatingRoomCard.tsx', () => ({ SeatingRoomCard: nothing }));
vi.mock('./SeatingRoomSurface.tsx', () => ({
  SeatingRoomSurface: (props: Props) => {
    drawn.set('room', props);
    return null;
  },
}));
vi.mock('./SeatingSegments.tsx', () => ({
  SeatingSegments: host(),
  SEATING_SEGMENTS_MIN_HEIGHT: 56,
}));
vi.mock('./SeatingTables.tsx', async (actual) => ({
  ...(await actual<typeof import('./SeatingTables.tsx')>()),
  WhoPill: nothing,
}));
vi.mock('./useJustBack.ts', () => ({ useJustBack: () => seen.justBack }));
vi.mock('./usePlanPresence.ts', () => ({
  usePlanLive: (_id: string, following: boolean, live: typeof seen.live) => {
    if (following) seen.live = live;
  },
  usePlanPresence: (_id: string, _manages: boolean, live: typeof seen.live) => {
    seen.live = live;
    return { people: [], lost: false, rings: {}, tell: () => undefined };
  },
}));

const { EventSeating } = await import('./EventSeating.tsx');
const { useTableSharing } = await import('./useTableSharing.ts');

const NEEDS = 'seating.changesNeedConnection';
const event = {
  id: 'e1',
  name: 'Wedding',
  timeZone: 'Europe/London',
  permissions: ['seating.manage'],
} as unknown as OrganisationEvent;

function table(id: string, x: number) {
  return {
    id,
    name: id,
    sectionId: null,
    shape: 'round' as const,
    seats: 4,
    widthCm: 180,
    lengthCm: 180,
    endSeats: 0,
    rotation: 0,
    xCm: x,
    yCm: 200,
    unusableSeats: [],
    wheelchairSpaces: [],
    version: 1,
    changedBy: null,
    seated: [],
  };
}

const plan: SeatingPlan = {
  id: 'p',
  roomName: 'Hall',
  widthCm: 2400,
  lengthCm: 1800,
  version: 1,
  changedBy: null,
  sharing: { sharedAt: null, shareBy: null },
  sections: [
    {
      id: 's1',
      name: 'Stage side',
      colour: SECTION_COLOURS[0],
      tables: 0,
      seats: 0,
      version: 1,
    } as unknown as SeatingPlan['sections'][number],
  ],
  tables: [table('t1', 300), table('t2', 900)],
  rows: [],
  singleSeats: [],
  features: [],
  withoutSection: { tables: 2, rows: 0, singleSeats: 0, seats: 8 },
  guests: [],
  proposal: null,
  counts: { sections: 1, tables: 2, rows: 0, singleSeats: 0, seatedGuests: 0 },
};
const seatingOf = (one: SeatingPlan | null) =>
  ({ plan: one, measurementSystem: 'metric' }) as unknown as Seating;

let box: HTMLElement;
let root: ReturnType<typeof createRoot>;

let opens: { guestId: string; seated: boolean } | null = null;
const told = { reload: vi.fn(() => Promise.resolve()), offerTables: vi.fn() };

function Seated() {
  const sharing = useTableSharing({ eventId: event.id, event, change: () => undefined, told });

  return createElement(EventSeating, {
    event,
    titleRef: { current: null },
    opens,
    onOpened: () => undefined,
    sharing,
    onOffline: () => undefined,
  });
}

const render = async () => {
  drawn.clear();
  await act(async () => {
    root.render(createElement(Seated));
  });
};
const open = async (
  kind: 'phone' | 'tabletLandscape' | 'tabletPortrait',
  one: typeof plan | null,
) => {
  seen.kind = kind;
  seen.seating = seatingOf(one);
  await render();
};
const drop = async () => {
  seen.stale = { at: new Date('2026-12-12T18:42:00Z') };
  await render();
};
const back = async () => {
  seen.stale = null;
  await render();
};
const call = async (id: string, name: string, ...given: unknown[]) => {
  await act(async () => {
    (drawn.get(id)?.[name] as (...args: unknown[]) => void)(...given);
  });
};
const shown = <Shown extends Element = Element>(id: string) =>
  box.querySelector<Shown>(`[data-testid="${id}"]`);
const inkOf = (id: string) =>
  Object.assign({}, ...[drawn.get(id)?.style].flat(3).filter(Boolean)).color as string | undefined;
const fillOf = (id: string) =>
  Object.assign({}, ...[drawn.get(id)?.style].flat(3).filter(Boolean)).backgroundColor as
    string | undefined;
const expectFieldOff = (id: string) => {
  expect(drawn.get(id)?.editable).toBe(false);
  expect(inkOf(id)).toBe(tokens.colorInkTertiary);
};

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.clearAllMocks();
  seen.read.mockImplementation(() => Promise.resolve(seen.seating));
  seen.stale = null;
  seen.refreshing = false;
  seen.justBack = false;
  seen.view = 'plan';
  seen.platform = 'ios';
  seen.reader = false;
  seen.largeText = false;
  seen.fontScale = 1;
  seen.widths = FITS;
  seen.wordWidth = 0;
  seen.captionMeasured = true;
  seen.boxes = null;
  seen.keyboardCover = 0;
  seen.keyboardRoom = null;
  opens = null;
  box = document.createElement('div');
  root = createRoot(box);
});

afterEach(() => {
  vi.useRealTimers();
  seen.arrange.mockReset().mockImplementation(() => new Promise(() => undefined));
  act(() => root.unmount());
  fieldFocused(null);
  vi.unstubAllGlobals();
});

describe('no plan yet on a tablet, as the demo draws it (qa3’s #163345)', () => {
  it('on its side the card sits in the room with no panel beside it, until a start opens one', async () => {
    await open('tabletLandscape', null);
    expect(shown('seating.roomArea')?.contains(shown('seating.noPlan'))).toBe(true);
    expect(shown('seating.sidePanel')).toBeNull();

    await call('seating.startPlan', 'onPress');
    expect(shown('seating.sidePanel')).not.toBeNull();
  });

  it('upright the card spans the page under the title, with no room around it', async () => {
    await open('tabletPortrait', null);
    expect(shown('seating.noPlan')).not.toBeNull();
    expect(shown('seating.roomArea')).toBeNull();
    expect(drawn.get('seating.noPlan')?.style).toBeUndefined();

    await call('seating.startPlan', 'onPress');
    expect(shown('seating.roomArea')).not.toBeNull();
  });
});

describe('sharing the tables when the answer is lost (sc-209020)', () => {
  const sharedPlan = {
    ...plan,
    sharing: { sharedAt: '2026-12-12T09:00:00+01:00', shareBy: null },
  };
  const standing = () => drawn.get('share')?.standing;
  const lose = async () => {
    seen.shareTables.mockRejectedValue(new TypeError('Network request failed'));
    await call('share', 'onAsk', 'share');
    await call('share.ask', 'onConfirm', () => Promise.resolve());
  };

  it.each(['phone', 'tabletLandscape', 'tabletPortrait'] as const)(
    'on %s claims nothing until Check status reads what Soirely has',
    async (kind) => {
      await open(kind, plan);
      await lose();
      expect(standing()).toMatchObject({ stage: 'unsure', asking: null });

      seen.read.mockRejectedValueOnce(new TypeError('Network request failed'));
      await call('share', 'onCheck');
      expect(standing()).toMatchObject({ stage: 'unsure', missed: 1 });

      seen.seating = seatingOf(sharedPlan);
      await call('share', 'onCheck');
      expect(standing()).toMatchObject({ stage: 'known', said: 'shared' });
      expect(drawn.get('share')?.sharedOn).toBe('2026-12-12');
      expect(seen.shareTables).toHaveBeenCalledOnce();
      expect(told.offerTables).not.toHaveBeenCalled();
    },
  );

  it('does not take a read that was out before the answer was lost for the check', async () => {
    await open('phone', plan);
    let answer = (_: Seating) => undefined as void;
    seen.read.mockReturnValueOnce(
      new Promise<Seating>((resolve) => {
        answer = resolve;
      }),
    );
    await act(async () => seen.live?.heard({ kind: 'reread' }));
    await lose();
    await act(async () => answer(seatingOf(plan)));

    expect(standing()).toMatchObject({ stage: 'unsure' });
  });

  it('shows a change made on the web when the plan is read again', async () => {
    await open('phone', plan);
    expect(drawn.get('share')?.sharedOn).toBeNull();
    seen.seating = seatingOf(sharedPlan);
    await act(async () => seen.live?.heard({ kind: 'reread' }));

    expect(drawn.get('share')?.sharedOn).toBe('2026-12-12');
  });

  it('has no sharing controls without a plan', async () => {
    await open('phone', null);

    expect(shown('share')).toBeNull();
  });

  const hear = (one: typeof plan | null) =>
    act(async () => seen.live?.heard({ kind: 'seating', seating: seatingOf(one) }));

  it('closes the question when the plan goes, and a new plan does not ask it again', async () => {
    await open('phone', plan);
    await call('share', 'onAsk', 'share');
    expect(standing()).toMatchObject({ asking: 'share' });

    await hear(null);
    expect(shown('share')).toBeNull();
    await hear({ ...plan, id: 'p2' });

    expect(standing()).toMatchObject({ stage: 'known', asking: null });
  });

  it.each(['before', 'after'] as const)(
    'closes the question when the plan is found gone %s its send is answered 404',
    async (when) => {
      await open('phone', plan);
      let refuse = (_: Error) => undefined as void;
      seen.shareTables.mockReturnValue(
        new Promise((_, reject) => {
          refuse = reject;
        }),
      );
      await call('share', 'onAsk', 'share');
      await call('share.ask', 'onConfirm', () => Promise.resolve());
      expect(standing()).toMatchObject({ stage: 'sending' });
      seen.seating = seatingOf(null);
      if (when === 'before') await hear(null);
      await act(async () => refuse(new ApiError({ type: 'about:blank', title: '', status: 404 })));
      expect(shown('share')).toBeNull();
      await hear({ ...plan, id: 'p2' });

      expect(standing()).toMatchObject({ stage: 'known', asking: null });
    },
  );
});

describe('a member who cannot manage seating, on a tablet (#168042)', () => {
  afterEach(() => {
    event.permissions = ['seating.manage'];
  });

  const lines = () => (box.textContent ?? '').split('seating.readOnly').length - 1;

  it.each([
    ['tabletLandscape', 'no plan', 0, null],
    ['tabletPortrait', 'no plan', 0, null],
    ['tabletLandscape', 'a plan', 1, plan],
    ['tabletPortrait', 'a plan', 1, plan],
  ] as const)('%s with %s says the read-only line %i times', async (kind, _, count, one) => {
    event.permissions = [];
    await open(kind, one);
    expect(lines()).toBe(count);
  });
});

describe('Sections in Arrange on a tablet (sc-206763)', () => {
  const kinds = ['tabletLandscape', 'tabletPortrait'] as const;
  const none = { tables: 0, rows: 0, singleSeats: 0, seats: 0 };
  const manageAgain = () => {
    event.permissions = ['seating.manage'];
  };

  afterEach(manageAgain);

  it.each(kinds)('%s: only Edit opens a section, and No section has none', async (kind) => {
    await open(kind, plan);
    expect(drawn.get('seating.section.s1')?.onPress).toBeUndefined();
    expect(shown('seating.section.none')).not.toBeNull();
    expect(shown('seating.section.none.edit')).toBeNull();

    const edit = drawn.get('seating.section.s1.edit');
    expect(edit).toMatchObject({
      label: 'seating.edit',
      accessibilityLabel: 'seating.editNamed Stage side',
      hit: 48,
    });
    await call('seating.section.s1.edit', 'onPress');
    expect(drawn.get('seating.field.section')?.value).toBe('Stage side');
  });

  it('leaves No section out once everything has one', async () => {
    await open('tabletLandscape', { ...plan, withoutSection: none });
    expect(shown('seating.section.s1')).not.toBeNull();
    expect(shown('seating.section.none')).toBeNull();
    expect(box.textContent).not.toContain('seating.noSectionsseating');
  });

  it.each(['tables', 'rows', 'singleSeats'] as const)(
    'shows No section for %s alone, with no named section',
    async (alone) => {
      await open('tabletLandscape', {
        ...plan,
        sections: [],
        withoutSection: { ...none, [alone]: 1, seats: 1 },
      });
      expect(shown('seating.section.none')).not.toBeNull();
      expect(box.textContent).not.toContain('seating.noSectionsseating');
    },
  );

  it('says there are none only with no named section and nothing unassigned', async () => {
    await open('tabletLandscape', { ...plan, sections: [], withoutSection: none });
    expect(shown('seating.section.none')).toBeNull();
    expect(box.textContent).toContain('seating.noSectionsseating');
  });

  it.each(kinds)(
    '%s: someone who cannot manage seating reads them, with no way in',
    async (kind) => {
      event.permissions = [];
      await open(kind, plan);
      await call('seating.tab', 'onPick', 'arrange');

      expect(shown('seating.section.s1')).not.toBeNull();
      expect(shown('seating.section.none')).not.toBeNull();
      for (const id of ['section.s1.edit', 'addSection', 'roomSettings'])
        expect(shown(`seating.${id}`)).toBeNull();
      expect(box.textContent).not.toContain('seating.snap');
    },
  );
});

describe('the views and Print at the accessibility text sizes on a tablet (sc-203931)', () => {
  const styleOf = (id: string) =>
    Object.assign({}, ...[drawn.get(id)?.style].flat(3).filter(Boolean)) as Record<string, unknown>;
  const controls = ['seating.view', 'seating.print.open'];

  it.each(['tabletLandscape', 'tabletPortrait'] as const)(
    'a %s holds both in a wrapping strip above a 560 drawing, in every view',
    async (kind) => {
      seen.largeText = true;
      await open(kind, plan);
      for (const view of ['plan', 'tables', 'list']) {
        await call('seating.view', 'onPick', view);
        for (const id of controls) {
          expect(shown('seating.strip')?.contains(shown(id))).toBe(true);
          expect(shown('seating.drawing')?.contains(shown(id))).toBe(false);
        }
      }
      expect(styleOf('seating.strip')).toMatchObject({ flexWrap: 'wrap', gap: tokens.spaceSm });
      expect(styleOf('seating.drawing').height).toBe(560);
      expect(drawn.get('seating.tables')?.contentContainerStyle).toContainEqual({
        paddingTop: tokens.spaceXl,
      });
    },
  );

  it.each([
    ['tabletLandscape', 'seating.roomScroll'],
    ['tabletPortrait', 'seating.pageScroll'],
  ] as const)(
    'a %s keeps its page still only while a finger is on the plan',
    async (kind, page) => {
      seen.largeText = true;
      await open(kind, plan);
      const hold = async (held: boolean) =>
        act(async () => (drawn.get('room')?.onHold as (held: boolean) => void)(held));
      expect(drawn.get(page)?.scrollEnabled).toBe(true);
      await hold(true);
      expect(drawn.get(page)?.scrollEnabled).toBe(false);
      await hold(false);
      expect(drawn.get(page)?.scrollEnabled).toBe(true);
    },
  );

  it('Print in the strip opens the print sheet', async () => {
    seen.largeText = true;
    await open('tabletLandscape', plan);
    expect(drawn.get('seating.print')?.open).toBe(false);
    await call('seating.print.open', 'onPress');
    expect(drawn.get('seating.print')?.open).toBe(true);
  });

  it('nothing at the drawing’s top is left for the room’s name to clear', async () => {
    seen.largeText = true;
    await open('tabletLandscape', plan);
    expect(drawn.get('room')?.caption).toBeNull();
    expect(drawn.get('room')?.view).toEqual(fitRoom({ w: 800, h: 600 }, plan, PAD_FRAME));
  });

  it('below those sizes both float over the room, which does not scroll', async () => {
    await open('tabletLandscape', plan);
    expect(shown('seating.strip')).toBeNull();
    expect(shown('seating.roomScroll')).toBeNull();
    for (const id of controls) {
      expect(shown('seating.roomArea')?.contains(shown(id))).toBe(true);
      expect(shown(id)?.parentElement?.style.position).toBe('absolute');
    }
  });
});

describe('the room’s name and dimensions beside Print (sc-208108)', () => {
  const laid = (id: string, x: number, width: number, height: number) =>
    call(id, 'onLayout', { nativeEvent: { layout: { x, y: 0, width, height } } });
  const viewDrawn = () => drawn.get('room')?.view as RoomView;
  const captionDrawn = () => drawn.get('room')?.caption as { row: unknown };
  const measured = async (print: number) => {
    await open('tabletLandscape', plan);
    await laid('seating.viewsBox', 16, 270, 56);
    await laid('seating.printBox', print, 90, 48);
    await laid('seating.captionSizer', 0, 141.4, 17.6);
  };

  it('takes a row of its own, and the opening view makes room for it', async () => {
    await open('tabletLandscape', plan);
    const before = viewDrawn();
    await laid('seating.viewsBox', 16, 270, 56);
    await laid('seating.printBox', 313, 90, 48);
    await laid('seating.captionSizer', 0, 141.4, 17.6);
    expect(captionDrawn().row).toEqual({ w: 142, h: 18 });
    expect(viewDrawn()).toEqual(fitRoom({ w: 800, h: 600 }, plan, padFor(18)));
    expect(viewDrawn()).not.toEqual(before);
  });

  it('is measured before the room is first drawn, so the room opens at one size', async () => {
    seen.captionMeasured = false;
    drawn.delete('room');
    await open('tabletLandscape', plan);
    await laid('seating.viewsBox', 16, 270, 56);
    await laid('seating.printBox', 313, 90, 48);
    expect(drawn.has('room')).toBe(false);
    await laid('seating.captionSizer', 0, 141.4, 17.6);
    expect(viewDrawn()).toEqual(fitRoom({ w: 800, h: 600 }, plan, padFor(18)));
  });

  it('stays between the tools where it fits there whole', async () => {
    await measured(617);
    expect(captionDrawn().row).toBeNull();
    expect(viewDrawn()).toEqual(fitRoom({ w: 800, h: 600 }, plan));
  });

  it('leaves a plan the planner has moved where it is', async () => {
    await measured(617);
    const moved = { s: 0.3, ox: -40, oy: 12 };
    const { onView } = drawn.get('room')?.touch as { onView: (view: RoomView) => void };
    await act(async () => onView(moved));
    await laid('seating.printBox', 313, 90, 48);
    expect(captionDrawn().row).not.toBeNull();
    expect(viewDrawn()).toEqual(moved);
    await call('seating.fit', 'onPress');
    expect(viewDrawn()).toEqual(fitRoom({ w: 800, h: 600 }, plan, padFor(18)));
  });

  it('is not measured where the strip leaves nothing over the drawing', async () => {
    seen.largeText = true;
    await open('tabletLandscape', plan);
    expect(shown('seating.captionSizer')).toBeNull();
    expect(captionDrawn()).toBeNull();
  });
});

describe('the strip where the views and Print do not fit side by side (sc-204115)', () => {
  const controls = ['seating.view', 'seating.print.open'];

  it.each(['tabletLandscape', 'tabletPortrait'] as const)(
    'a %s below the accessibility sizes moves both into it, in every view',
    async (kind) => {
      seen.widths = TOO_WIDE;
      await open(kind, plan);
      for (const view of ['plan', 'tables', 'list']) {
        await call('seating.view', 'onPick', view);
        for (const id of controls) expect(shown('seating.strip')?.contains(shown(id))).toBe(true);
      }
      expect(drawn.get('room')?.caption).toBeNull();
    },
  );

  it.each([
    ['the views', 'seating.viewsBox', TOO_WIDE],
    ['Print', 'seating.printBox', PRINT_TOO_WIDE],
  ] as const)(
    'brings both back over the room once a new language or size makes %s fit',
    async (_, box, widths) => {
      seen.widths = widths;
      await open('tabletLandscape', plan);
      expect(shown('seating.strip')).not.toBeNull();
      seen.widths = FITS;
      await call(box, 'onLayout', {
        nativeEvent: { layout: { x: 0, y: 0, width: FITS[box], height: 56 } },
      });
      expect(shown('seating.strip')).toBeNull();
      for (const id of controls) expect(shown('seating.roomArea')?.contains(shown(id))).toBe(true);
    },
  );

  it('comes in when the room itself narrows', async () => {
    await open('tabletLandscape', plan);
    expect(shown('seating.strip')).toBeNull();
    await call('seating.roomArea', 'onLayout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 429, height: 600 } },
    });
    expect(shown('seating.strip')).not.toBeNull();
  });

  it.each([
    ['large text', true, FITS],
    ['controls too wide', false, TOO_WIDE],
  ] as const)(
    'on its side stays pinned over the scrolling room with %s',
    async (_, large, widths) => {
      seen.largeText = large;
      seen.widths = widths;
      await open('tabletLandscape', plan);
      for (const view of ['plan', 'tables', 'list']) {
        await call('seating.view', 'onPick', view);
        expect(drawn.get('seating.roomScroll')?.stickyHeaderIndices).toEqual([0]);
        const [first, ...rest] = shown('seating.roomScroll')?.children ?? [];
        expect(first?.contains(shown('seating.strip'))).toBe(true);
        expect(rest).toEqual([
          shown('seating.shareBox'),
          ...(view === 'plan' ? [shown('seating.roomCaption')] : []),
          shown('seating.drawing'),
        ]);
      }
    },
  );

  it('upright scrolls away with the page', async () => {
    seen.widths = TOO_WIDE;
    await open('tabletPortrait', plan);
    expect(shown('seating.pageScroll')?.contains(shown('seating.strip'))).toBe(true);
    expect(drawn.get('seating.pageScroll')?.stickyHeaderIndices).toBeUndefined();
  });
});

describe('the caption and the message bar in the room’s column under the strip (sc-212719)', () => {
  const waitingGuest = {
    id: 'g1',
    fullName: 'g1',
    leadId: null,
    position: 0,
    reply: 'coming' as const,
    groupId: null,
    groupName: null,
    seat: null,
  };
  const place = async () => {
    await call('seating.addTable', 'onPress');
    await call('seating.add.cocktail', 'onPress');
  };
  const drawingOnwards = () => {
    const parts = [...(shown('seating.drawing')?.parentElement?.children ?? [])];

    return parts.slice(parts.findIndex((one) => one.contains(shown('seating.strip'))) + 1);
  };

  it.each([
    ['tabletLandscape', 'large text', true, FITS],
    ['tabletPortrait', 'large text', true, FITS],
    ['tabletLandscape', 'controls too wide', false, TOO_WIDE],
    ['tabletPortrait', 'controls too wide', false, TOO_WIDE],
  ] as const)(
    'a %s with %s goes caption, bar, drawing, before, during and after placing',
    async (kind, _, large, widths) => {
      seen.largeText = large;
      seen.widths = widths;
      await open(kind, plan);
      const share = kind === 'tabletLandscape' ? [shown('seating.shareBox')] : [];
      const still = [...share, shown('seating.roomCaption'), shown('seating.drawing')];
      expect(shown('seating.roomCaption')).not.toBeNull();
      expect(drawingOnwards()).toEqual(still);
      await place();
      expect(shown('seating.stripBar')?.contains(shown('seating.placing'))).toBe(true);
      expect(drawingOnwards()).toEqual([
        ...share,
        shown('seating.roomCaption'),
        shown('seating.stripBar'),
        shown('seating.drawing'),
      ]);
      await call('seating.stopPlacing', 'onPress');
      expect(shown('seating.placing')).toBeNull();
      expect(drawingOnwards()).toEqual(still);
    },
  );

  it('keeps the bar over the room, and the caption in the drawing, while the controls float', async () => {
    await open('tabletLandscape', plan);
    await place();
    expect(shown('seating.stripBar')).toBeNull();
    expect(shown('seating.placing.group')?.parentElement?.style).toMatchObject({
      position: 'absolute',
      top: '76px',
    });
    expect(shown('seating.roomCaption')).toBeNull();
    expect(drawn.get('room')?.caption).not.toBeNull();
  });

  it.each([
    ['the strip', true],
    ['floating controls', false],
  ])('starts the placing bar with an icon screen readers skip, with %s', async (_, large) => {
    seen.largeText = large;
    await open('tabletLandscape', plan);
    await place();
    expect(shown('seating.placing')?.firstElementChild).toBe(shown('seating.placing.mark'));
    expect(drawn.get('seating.placing.mark')).toMatchObject({
      accessibilityElementsHidden: true,
      importantForAccessibility: 'no-hide-descendants',
    });
  });

  it.each([
    ['the strip', true],
    ['floating controls', false],
  ])('gives the instruction its own stop, before the actions, with %s', async (_, large) => {
    seen.largeText = large;
    await open('tabletLandscape', plan);
    await place();
    const words = shown('seating.placing.words');
    expect(drawn.get('seating.placing.words')).toMatchObject({
      accessible: true,
      accessibilityLabel: words?.textContent,
    });
    expect(words?.textContent).not.toBe('');
    expect(words?.nextElementSibling).toBe(shown('seating.placing.actions'));
  });

  it.each([
    ['the strip', true],
    ['floating controls', false],
  ])('gives a message its own stop, before its action, with %s', async (_, large) => {
    seen.largeText = large;
    await open('tabletLandscape', { ...plan, guests: [waitingGuest] });
    await call('seating.tab', 'onPick', 'seat');
    await call('seating.party.g1', 'onPress');
    const words = shown('seating.bar.words');
    expect(drawn.get('seating.bar.words')).toMatchObject({
      accessible: true,
      accessibilityLabel: words?.textContent,
    });
    expect(words?.textContent).not.toBe('');
    expect(words?.nextElementSibling).toBe(shown('seating.bar.cancel'));
  });

  const pickGuest = async () => {
    await call('seating.tab', 'onPick', 'seat');
    await call('seating.party.g1', 'onPress');
  };

  it.each([
    ['the placing bar', place, 'seating.placing', 'seating.stopPlacing'],
    ['a message', pickGuest, 'seating.bar', 'seating.bar.cancel'],
  ])('keeps the words and actions of %s in one group (sc-216975)', async (_, ask, bar, action) => {
    await open('tabletLandscape', { ...plan, guests: [waitingGuest] });
    await ask();
    const group = shown(`${bar}.group`);

    expect(drawn.get(`${bar}.group`)?.importantForAccessibility).toBe('yes');
    expect(drawn.get(bar)?.importantForAccessibility).toBe('no');
    expect(group?.contains(shown(`${bar}.words`))).toBe(true);
    expect(group?.contains(shown(action))).toBe(true);
    expect(group?.contains(shown('room'))).toBe(false);
  });

  it.each([
    ['android', true, true],
    ['android', false, false],
    ['ios', true, false],
  ])(
    'on %s with a screen reader %s, stops touch at the message: %s (sc-216975)',
    async (platform, reader, stops) => {
      seen.platform = platform;
      seen.reader = reader;
      await open('tabletLandscape', plan);
      await place();

      expect(drawn.get('seating.placing')?.focusable).toBe(stops);
    },
  );

  it.each([
    ['the strip', true],
    ['floating controls', false],
  ])('gives the zoom share its own stop, not the room, with %s (sc-219185)', async (_, large) => {
    seen.largeText = large;
    await open('tabletLandscape', plan);

    expect(shown('seating.zoom')?.contains(shown('seating.zoomShare'))).toBe(true);
    expect(drawn.get('seating.zoomShare')).toMatchObject({
      accessible: true,
      accessibilityLabel: 'seating.zoomIs',
    });
  });

  it('gives the caption over the strip its own stop, not the room (sc-219185)', async () => {
    seen.largeText = true;
    await open('tabletPortrait', plan);

    expect(drawn.get('seating.roomCaption')).toMatchObject({
      accessible: true,
      accessibilityRole: 'header',
    });
  });

  it.each([
    ['android', true, true],
    ['android', false, false],
    ['ios', true, false],
  ])(
    'on %s with a screen reader %s, stops touch at the zoom: %s (sc-219185)',
    async (platform, reader, stops) => {
      seen.platform = platform;
      seen.reader = reader;
      await open('tabletLandscape', plan);

      expect(drawn.get('seating.zoom')).toMatchObject({
        focusable: stops,
        importantForAccessibility: 'no',
      });
    },
  );
});

describe('the sharing card under the pinned strip on a tablet on its side (sc-209795)', () => {
  const CARD = 600;
  const waiting = ['g1', 'g2'].map((id) => ({
    id,
    fullName: id,
    leadId: null,
    position: 0,
    reply: 'coming' as const,
    groupId: null,
    groupName: null,
    seat: null,
  }));
  const seats: SeatingPlan = { ...plan, guests: waiting };
  const passed = ['seating.roomScroll', CARD];
  const pick = (id: string) => call(`seating.party.${id}`, 'onPress');

  beforeEach(() => {
    seen.widths = TOO_WIDE;
  });

  it.each(['plan', 'tables', 'list'])(
    'scrolls as the phone’s card with the room on %s',
    async (view) => {
      seen.view = view;
      await open('tabletLandscape', seats);
      expect(drawn.get('share')?.place).toBe('phone');
      expect(box.querySelectorAll('[data-testid="share"]')).toHaveLength(1);
      expect(shown('seating.shareBox')?.contains(shown('share'))).toBe(true);
      expect(shown('seating.strip')?.contains(shown('share'))).toBe(false);
      expect(seen.scrolled).not.toHaveBeenCalled();
    },
  );

  it('stays the band above the room while the views and Print float over it', async () => {
    seen.widths = FITS;
    await open('tabletLandscape', seats);
    expect(drawn.get('share')?.place).toBe('side');
    expect(shown('seating.roomArea')?.contains(shown('share'))).toBe(false);
    await call('seating.tab', 'onPick', 'seat');
    await pick('g1');
    expect(seen.scrolled).not.toHaveBeenCalled();
  });

  it('is passed at each guest picked, and not when the pick is cancelled', async () => {
    await open('tabletLandscape', seats);
    await call('seating.tab', 'onPick', 'seat');
    await call('seating.view', 'onPick', 'list');
    await pick('g1');
    expect(seen.scrolled.mock.calls).toEqual([passed]);
    expect(seen.scrollTo).toHaveBeenLastCalledWith({ y: CARD, animated: false });
    await pick('g2');
    expect(seen.scrolled.mock.calls).toEqual([passed, passed]);
    await call('seating.bar.cancel', 'onPress');
    expect(seen.scrolled).toHaveBeenCalledTimes(2);
  });

  it('is passed when a table starts to be placed', async () => {
    await open('tabletLandscape', seats);
    await call('seating.addTable', 'onPress');
    expect(seen.scrolled).not.toHaveBeenCalled();
    await call('seating.add.round', 'onPress');
    expect(seen.scrolled.mock.calls).toEqual([passed]);
  });

  it('is passed on opening with a guest already picked from their Seat card', async () => {
    opens = { guestId: 'g1', seated: false };
    seen.view = 'list';
    await open('tabletLandscape', seats);
    expect(seen.scrolled.mock.calls).toEqual([passed]);
  });

  it('leaves no space without a plan', async () => {
    await open('tabletLandscape', null);
    expect(shown('seating.shareBox')).toBeNull();
  });
});

describe('Arrange, Snap to grid and Add table at large text on a tablet (sc-205642)', () => {
  const kinds = ['tabletLandscape', 'tabletPortrait'] as const;
  const foot = ['seating.addTable', 'seating.addRow', 'seating.addSeat', 'seating.zoomIn'];
  const styled = (id: string) =>
    Object.assign({}, ...[drawn.get(id)?.style].flat(3).filter(Boolean)) as Record<string, unknown>;

  it.each(kinds)(
    'a %s puts Add and the zoom under the 560 drawing, in a wrapping row',
    async (kind) => {
      seen.largeText = true;
      await open(kind, plan);
      await call('seating.tab', 'onPick', 'arrange');
      for (const id of foot) {
        expect(shown('seating.foot')?.contains(shown(id))).toBe(true);
        expect(shown('seating.plan')?.contains(shown(id))).toBe(false);
      }
      expect(styled('seating.foot').flexWrap).toBe('wrap');
      expect(styled('seating.plan').height).toBe(560);
      expect(shown('seating.plan')?.nextElementSibling).toBe(shown('seating.foot'));
      expect(styled('seating.drawing').height).toBeUndefined();
    },
  );

  it.each(kinds)(
    'a %s opens Add table’s menu over the drawing, and a shape closes it',
    async (kind) => {
      seen.largeText = true;
      await open(kind, plan);
      await call('seating.addTable', 'onPress');
      for (const shape of ['round', 'rectangular', 'head', 'cocktail'])
        expect(shown('seating.plan')?.contains(shown(`seating.add.${shape}`))).toBe(true);
      await call('seating.add.round', 'onPress');
      expect(shown('seating.add.round')).toBeNull();
      expect(shown('seating.placing')).not.toBeNull();
      expect(shown('seating.foot')?.contains(shown('seating.another'))).toBe(true);
    },
  );

  it('upright keeps 14 between the drawing card and Arrange and Seat', async () => {
    seen.largeText = true;
    await open('tabletPortrait', plan);
    const content = Object.assign(
      {},
      ...[drawn.get('seating.pageScroll')?.contentContainerStyle].flat(3),
    ) as Record<string, unknown>;

    expect(content.gap).toBe(14);
    expect(shown('seating.roomArea')?.nextElementSibling?.contains(shown('seating.tab'))).toBe(
      true,
    );
  });

  it('keeps the placing words 160 wide, with both actions together after them', async () => {
    seen.largeText = true;
    await open('tabletLandscape', plan);
    await call('seating.addTable', 'onPress');
    await call('seating.add.cocktail', 'onPress');
    const actions = shown('seating.placing.actions');

    expect(styled('seating.placing').flexWrap).toBe('wrap');
    expect(styled('seating.placing.actions')).toMatchObject({
      flexDirection: 'row',
      flexWrap: 'wrap',
    });
    expect((actions?.previousElementSibling as HTMLElement).style.minWidth).toBe('160px');
    expect([...(actions?.children ?? [])]).toEqual([
      shown('seating.placeCentre'),
      shown('seating.stopPlacing'),
    ]);
  });

  it('keeps both inside the drawing below those sizes', async () => {
    await open('tabletLandscape', plan);
    expect(shown('seating.foot')).toBeNull();
    for (const id of foot) expect(shown('seating.plan')?.contains(shown(id))).toBe(true);
    await call('seating.addTable', 'onPress');
    expect(shown('seating.plan')?.contains(shown('seating.add.round'))).toBe(true);
  });

  it.each([
    [false, undefined],
    [true, '100%'],
  ])('at large text %s, caps the menu’s 380 at %s', async (largeText, cap) => {
    seen.largeText = largeText;
    await open('tabletLandscape', plan);
    await call('seating.addTable', 'onPress');
    expect(styled('seating.addMenu').width).toBe(380);
    expect(styled('seating.addMenu').maxWidth).toBe(cap);
  });

  it('leads each line of the menu with its shape on a 36 tile, as the demo does', async () => {
    await open('tabletLandscape', plan);
    await call('seating.addTable', 'onPress');
    for (const shape of ['round', 'rectangular', 'head', 'cocktail'])
      expect(drawn.get(`tile.${shape}`)?.side).toBe(36);
  });

  it('closes the menu when the connection drops, and leaves it closed once back', async () => {
    seen.largeText = true;
    await open('tabletLandscape', plan);
    await call('seating.addTable', 'onPress');
    await drop();
    expect(shown('seating.add.round')).toBeNull();
    seen.stale = null;
    await render();
    expect(shown('seating.add.round')).toBeNull();
  });

  it.each([
    [60, false],
    [500, true],
  ])('with words %i wide, stacks Arrange over Seat: %s', async (wordWidth, stacked) => {
    seen.wordWidth = wordWidth;
    await open('tabletLandscape', plan);
    expect(drawn.get('seating.tab')?.stacked).toBe(stacked);
  });

  it.each(['round', 'rectangular', 'head', 'cocktail'])(
    'the placing line for a %s table follows Snap to grid, and placing carries on (sc-215443)',
    async (shape) => {
      await open('tabletLandscape', plan);
      await call('seating.tab', 'onPick', 'arrange');
      await call('seating.addTable', 'onPress');
      await call(`seating.add.${shape}`, 'onPress');
      const saysLine = (key: string) => {
        expect(shown('seating.placing.words')?.textContent).toBe(key);
        expect(drawn.get('seating.placing.words')).toMatchObject({
          words: key,
          accessibilityLabel: key,
        });
      };

      saysLine(`seating.placingTap.${shape}`);
      await call('seating.snap', 'onChange', false);
      saysLine(`seating.placingTapFree.${shape}`);
      await call('seating.snap', 'onChange', true);
      saysLine(`seating.placingTap.${shape}`);
    },
  );

  it('Snap to grid still turns off and on', async () => {
    await open('tabletLandscape', plan);
    await call('seating.tab', 'onPick', 'arrange');
    const was = drawn.get('seating.snap')?.on;
    await call('seating.snap', 'onChange', was !== true);
    expect(drawn.get('seating.snap')?.on).toBe(was !== true);
  });
});

describe('no plan yet, offline (#154700)', () => {
  it.each(['tabletLandscape', 'tabletPortrait'] as const)(
    'a %s shows the pill, and the reason in Start the plan’s place',
    async (kind) => {
      await open(kind, null);
      expect(shown('seating.startPlan')).not.toBeNull();
      expect(shown('seating.offline')).toBeNull();

      await drop();
      expect(shown('seating.offline')?.textContent).toBe('Offline · as of 18:42');
      expect(shown('seating.noPlan')?.textContent).toContain(NEEDS);
      expect(shown('seating.startPlan')).toBeNull();

      await back();
      expect(shown('seating.startPlan')).not.toBeNull();
      expect(shown('seating.offline')).toBeNull();
      expect(box.textContent).not.toContain(NEEDS);
    },
  );

  it('a phone shows the band with only the time, as there is nothing to start there', async () => {
    await open('phone', null);
    expect(shown('seating.offline')).toBeNull();

    await drop();
    expect(shown('seating.offline')?.textContent).toBe('Offline · as of 18:42');
    expect(box.textContent).not.toContain(NEEDS);
  });

  it('a phone with a plan keeps both lines in its band', async () => {
    await open('phone', plan);
    await drop();
    expect(shown('seating.offline')?.textContent).toBe(`Offline · as of 18:42${NEEDS}`);
  });
});

describe('Add a section on a tablet (sc-184323)', () => {
  const checked = (colour: string) =>
    (drawn.get(`seating.colour.${colour}`)?.accessibilityState as { checked: boolean }).checked;

  it('makes room for Name on Android without remounting the draft or docking its actions', async () => {
    seen.platform = 'android';
    await open('tabletLandscape', plan);
    await call('seating.addSection', 'onPress');
    const name = shown('seating.field.section');
    expect(name).not.toBeNull();
    const panel = shown('seating.sidePanel');
    const header = Array.from(box.querySelectorAll('div')).find(
      (view) => view.textContent === 'eventNav.seating',
    )?.parentElement;
    expect(header).toBeDefined();
    const frame = header?.parentElement;
    const field = {
      measureInWindow: (measure: (x: number, y: number, w: number, h: number) => void) =>
        measure(0, 0, 300, fieldHeight),
    } as ViewInstance;
    let fieldHeight = 105;
    fieldFocused(field);
    await call('seating.field.section', 'onChangeText', 'Window side');
    await call('seating.colour.teal', 'onPress');

    seen.keyboardRoom = 190;
    seen.keyboardCover = 210;
    await render();
    expect(frame?.style.paddingBottom).toBe('210px');
    expect(header?.style.display).toBe('');

    seen.keyboardRoom = 155;
    await render();
    expect(header?.style.display).toBe('none');
    expect(shown('seating.field.section')).toBe(name);

    seen.keyboardRoom = 190;
    await render();
    fieldHeight = 130;
    await act(() => fieldReshaped(field));
    expect(header?.style.display).toBe('none');
    expect(shown('seating.field.section')).toBe(name);
    expect(panel?.contains(shown('seating.section.add'))).toBe(true);
    expect(shown('seating.section.dock')).toBeNull();

    fieldHeight = 105;
    await act(() => fieldReshaped(field));
    expect(header?.style.display).toBe('');

    seen.keyboardRoom = null;
    seen.keyboardCover = 0;
    await render();
    expect(frame?.style.paddingBottom).toBe('');
    expect(header?.style.display).toBe('');
    expect(shown('seating.field.section')).toBe(name);
    expect(drawn.get('seating.field.section')?.value).toBe('Window side');
    expect(checked('teal')).toBe(true);
  });

  it('returns focus to Add a section on Android once the form closes, in the same panel', async () => {
    seen.platform = 'android';
    await open('tabletLandscape', plan);
    const panel = shown('seating.sidePanel');
    await call('seating.addSection', 'onPress');
    expect(shown('seating.sidePanel')).toBe(panel);
    seen.moveKeys.mockClear();
    seen.focusScreenReader.mockClear();

    await call('seating.section.close', 'onPress');

    expect(shown('seating.sidePanel')).toBe(panel);
    const opener = { opener: 'seating.addSection' };
    expect(seen.moveKeys).toHaveBeenCalledExactlyOnceWith(opener);
    expect(seen.focusScreenReader).toHaveBeenCalledExactlyOnceWith(opener, expect.any(Function));
  });

  it('reports the Android panel’s height to what waits for the keys to go', async () => {
    seen.platform = 'android';
    await open('tabletLandscape', plan);
    await call('seating.sidePanel', 'onLayout', { nativeEvent: { layout: { height: 430 } } });
    expect(seen.scrollLaidOut).toHaveBeenLastCalledWith(expect.anything(), 430);
  });

  it('keeps Name mounted while Colour scrolls and the actions dock above the keys', async () => {
    await open('tabletLandscape', plan);
    await call('seating.addSection', 'onPress');
    const name = shown('seating.field.section');
    const sidePanel = 'seating.sidePanel';
    expect(drawn.get(sidePanel)?.automaticallyAdjustKeyboardInsets).toBe(false);
    await call(sidePanel, 'onLayout', { nativeEvent: { layout: { height: 430 } } });
    await call(sidePanel, 'onContentSizeChange', 300, 620);
    const actions = ['seating.section.cancel', 'seating.section.add'];
    expect(name).not.toBeNull();
    expect(shown('seating.section.dock')).toBeNull();
    for (const action of actions) {
      expect(shown('seating.sidePanel')?.contains(shown(action))).toBe(true);
    }
    await call('seating.field.section', 'onChangeText', 'Bar');

    seen.keyboardCover = 240;
    await render();

    expect(shown('seating.field.section')).toBe(name);
    expect(shown(sidePanel)?.contains(name)).toBe(true);
    await call(sidePanel, 'onLayout', { nativeEvent: { layout: { height: 220 } } });
    await call(sidePanel, 'onContentSizeChange', 300, 190);
    expect(seen.scrollTo).toHaveBeenLastCalledWith({ y: 0, animated: false });
    expect(drawn.get(sidePanel)?.scrollEnabled).toBe(false);
    await call(sidePanel, 'onContentSizeChange', 300, 250);
    expect(seen.scrollTo).toHaveBeenLastCalledWith({ y: 30, animated: false });
    expect(drawn.get(sidePanel)?.scrollEnabled).toBe(true);
    const colourScroll = shown('seating.section.colourScroll');
    for (const colour of SECTION_COLOURS) {
      expect(colourScroll?.contains(shown(`seating.colour.${colour}`))).toBe(true);
    }
    const dock = shown('seating.section.dock');
    for (const action of actions) {
      expect(dock?.contains(shown(action))).toBe(true);
    }
    await call('seating.colour.teal', 'onPress');

    seen.keyboardCover = 0;
    await render();

    expect(shown('seating.field.section')).toBe(name);
    expect(drawn.get('seating.field.section')?.value).toBe('Bar');
    expect(checked('teal')).toBe(true);
    expect(shown('seating.section.colourScroll')).toBeNull();
    expect(shown('seating.section.dock')).toBeNull();
    for (const action of actions) {
      expect(shown('seating.sidePanel')?.contains(shown(action))).toBe(true);
    }
  });

  const nameProps = (colour: string) => {
    const children = drawn.get(`seating.colour.${colour}`)?.children as unknown as {
      props: Props;
    }[];
    return children[2]?.props;
  };

  it('gives each colour a full-width row with no line limit or fit above the default text size (sc-203932)', async () => {
    seen.fontScale = 2;
    await open('tabletLandscape', plan);
    await call('seating.addSection', 'onPress');

    for (const colour of SECTION_COLOURS) {
      expect(shown<HTMLElement>(`seating.colour.${colour}`)?.style.width).toBe('100%');
      expect(nameProps(colour)?.children).toBe(`seating.colours.${colour}`);
      expect(nameProps(colour)).not.toHaveProperty('numberOfLines');
      expect(nameProps(colour)).not.toHaveProperty('adjustsFontSizeToFit');
      expect(nameProps(colour)).not.toHaveProperty('minimumFontScale');
    }
  });

  it('keeps two fitted columns at the default text size (sc-203932)', async () => {
    await open('tabletLandscape', plan);
    await call('seating.addSection', 'onPress');

    for (const colour of SECTION_COLOURS) {
      expect(shown<HTMLElement>(`seating.colour.${colour}`)?.style.width).toBe('46%');
      expect(nameProps(colour)).toMatchObject({
        numberOfLines: 1,
        adjustsFontSizeToFit: true,
        minimumFontScale: 0.75,
      });
    }
  });

  it('starts on the least-used colour and sends it', async () => {
    await open('tabletLandscape', plan);
    await call('seating.addSection', 'onPress');
    expect(checked(SECTION_COLOURS[1])).toBe(true);
    expect(checked(SECTION_COLOURS[0])).toBe(false);

    await call('seating.field.section', 'onChangeText', 'Bar');
    await call('seating.section.add', 'onPress');
    expect(seen.addSection).toHaveBeenCalledWith('e1', { name: 'Bar', colour: SECTION_COLOURS[1] });
  });

  it('sends a colour picked instead, the pick clearing the default', async () => {
    await open('tabletLandscape', plan);
    await call('seating.addSection', 'onPress');
    await call('seating.colour.teal', 'onPress');
    expect(checked('teal')).toBe(true);
    expect(checked(SECTION_COLOURS[1])).toBe(false);

    await call('seating.field.section', 'onChangeText', 'Bar');
    await call('seating.field.section', 'onSubmitEditing');
    expect(seen.addSection).toHaveBeenCalledWith('e1', { name: 'Bar', colour: 'teal' });
  });

  it('Cancel and Close leave without adding, and the form reopens empty on the default', async () => {
    await open('tabletLandscape', plan);
    for (const leave of ['seating.section.cancel', 'seating.section.close']) {
      await call('seating.addSection', 'onPress');
      await call('seating.field.section', 'onChangeText', 'Bar');
      await call('seating.colour.teal', 'onPress');
      await call('seating.field.section', 'onBlur');
      await call(leave, 'onPress');
      expect(shown('seating.field.section')).toBeNull();

      await call('seating.addSection', 'onPress');
      expect(drawn.get('seating.field.section')?.value).toBe('');
      expect(checked(SECTION_COLOURS[1])).toBe(true);
      await call('seating.section.cancel', 'onPress');
    }
    expect(seen.addSection).not.toHaveBeenCalled();
  });

  it('refuses a blank name under Name, keeping the colour picked', async () => {
    await open('tabletLandscape', plan);
    await call('seating.addSection', 'onPress');
    await call('seating.colour.teal', 'onPress');
    await call('seating.section.add', 'onPress');
    expect(shown('seating.field.section')).not.toBeNull();
    expect(checked('teal')).toBe(true);
    expect(seen.addSection).not.toHaveBeenCalled();
  });
});

describe('Edit section on a tablet (sc-209767)', () => {
  const edit = async () => {
    await open('tabletLandscape', plan);
    await call('seating.section.s1.edit', 'onPress');
  };

  it('opens under the section’s name, and Close saves what Name still holds', async () => {
    await edit();
    expect(shown('seating.back')).toBeNull();
    expect(drawn.get('seating.field.section')?.value).toBe('Stage side');
    await call('seating.field.section', 'onChangeText', 'Terrasse');
    await call('seating.section.close', 'onPress');

    expect(seen.changeSection).toHaveBeenCalledExactlyOnceWith('e1', 's1', { name: 'Terrasse' }, 1);
    expect(shown('seating.field.section')).toBeNull();
    expect(shown('seating.section.s1')).not.toBeNull();
  });

  it('stays once on a blank name, refused in sight, then keeps the saved one', async () => {
    await edit();
    await call('seating.field.section', 'onChangeText', '');
    await call('seating.section.close', 'onPress');
    expect(drawn.get('seating.field.section')).toMatchObject({ value: '', wrong: true });

    await call('seating.section.close', 'onPress');
    expect(shown('seating.field.section')).toBeNull();
    expect(seen.changeSection).not.toHaveBeenCalled();
  });

  it('stays on Arrange once for a refused name on a tap on Seat', async () => {
    await edit();
    await call('seating.field.section', 'onChangeText', ' ');
    await call('seating.tab', 'onPick', 'seat');
    expect(shown('seating.field.section')).not.toBeNull();

    await call('seating.tab', 'onPick', 'seat');
    expect(shown('seating.field.section')).toBeNull();
    expect(drawn.get('seating.tab')?.on).toBe('seat');
  });

  it('scrolls back up to a refused name when a table is tapped from the colours (sc-214522)', async () => {
    seen.platform = 'android';
    await edit();
    await call('seating.field.section', 'onChangeText', '');
    await call('seating.sidePanel', 'onScroll', { nativeEvent: { contentOffset: { y: 500 } } });
    seen.boxes = {
      'seating.sidePanel': { y: 100, height: 600 },
      line: { y: -300, height: 105 },
    };
    seen.scrolled.mockClear();
    await act(async () => {
      (drawn.get('room')?.touch as { onTapItem: (row: unknown) => void }).onTapItem({ id: 't1' });
    });
    expect(drawn.get('seating.field.section')).toMatchObject({ value: '', wrong: true });
    await act(async () => new Promise((done) => requestAnimationFrame(() => done(undefined))));
    expect(seen.scrolled.mock.calls).toEqual([
      ['seating.sidePanel', 500 - 300 - 100 - tokens.spaceLg],
    ]);
  });

  it.each(['tabletLandscape', 'tabletPortrait'] as const)(
    'opens at the form’s top on %s',
    async (kind) => {
      seen.platform = 'android';
      await open(kind, plan);
      const before = shown('seating.addSection')?.closest('[data-testid="seating.sidePanel"]');
      seen.scrollTo.mockClear();
      await call('seating.section.s1.edit', 'onPress');

      if (kind === 'tabletLandscape') expect(shown('seating.sidePanel')).not.toBe(before);
      else expect(seen.scrollTo).toHaveBeenCalledWith({ y: 0, animated: false });
    },
  );
});

describe('a section’s row on a tablet (sc-209767)', () => {
  it.each([
    [100, true],
    [900, false],
  ])('puts a word %i wide with Edit in its row: %s', async (width, beside) => {
    seen.wordWidth = width;
    await open('tabletLandscape', plan);
    const row = shown('seating.section.s1');

    expect(shown('seating.section.s1.edit')).not.toBeNull();
    expect(row?.contains(shown('seating.section.s1.edit'))).toBe(beside);
  });
});

describe('a form open on a tablet as the connection drops (#154690)', () => {
  it('Add a section keeps what was typed, goes off, and is live again back online', async () => {
    await open('tabletLandscape', plan);
    await call('seating.addSection', 'onPress');
    await call('seating.field.section', 'onChangeText', 'Window si');

    await drop();
    expect(seen.keysAway).toHaveBeenCalledOnce();
    expect(drawn.get('seating.field.section')?.value).toBe('Window si');
    expectFieldOff('seating.field.section');
    expect(drawn.get(`seating.colour.${SECTION_COLOURS[0]}`)?.disabled).toBe(true);
    expect(drawn.get('seating.section.add')?.kind).toBe('off');
    expect(drawn.get('seating.section.cancel')?.kind).toBe('secondary');
    expect(shown('seating.bar')?.textContent).toBe(NEEDS);
    expect(shown('seating.section.close')).not.toBeNull();

    await back();
    expect(drawn.get('seating.field.section')?.value).toBe('Window si');
    expect(drawn.get('seating.field.section')?.editable).toBe(true);
    expect(seen.addSection).not.toHaveBeenCalled();
    await call('seating.section.add', 'onPress');
    expect(seen.addSection).toHaveBeenCalledOnce();
  });

  it('Room settings holds a typed width through the drop, and applies it on leaving once back', async () => {
    await open('tabletLandscape', plan);
    await call('seating.roomSettings', 'onPress');
    await call('seating.field.roomWidth', 'onChangeText', '26');

    await drop();
    await call('seating.field.roomWidth', 'onBlur');
    expect(seen.changeRoom).not.toHaveBeenCalled();
    expect(drawn.get('seating.field.roomWidth')?.value).toBe('26');
    for (const id of ['roomName', 'roomWidth', 'roomLength']) expectFieldOff(`seating.field.${id}`);
    expect(drawn.get('seating.deletePlan')?.off).toBe(true);

    await back();
    await call('seating.field.roomWidth', 'onBlur');
    expect(seen.changeRoom).toHaveBeenCalledWith('e1', { widthCm: 2600 }, 1);
  });

  it('a section’s edit goes off, its Delete question keeping only Keep', async () => {
    await open('tabletLandscape', plan);
    await call('seating.section.s1.edit', 'onPress');
    await call('seating.section.delete', 'onPress');
    expect(shown('seating.ask.confirm')).not.toBeNull();
    expect(drawn.get(`seating.colour.${SECTION_COLOURS[0]}`)?.accessibilityState).toEqual({
      checked: true,
      disabled: false,
    });

    await drop();
    expectFieldOff('seating.field.section');
    expect(drawn.get('seating.section.delete')?.off).toBe(true);
    expect(drawn.get(`seating.colour.${SECTION_COLOURS[0]}`)?.accessibilityState).toEqual({
      checked: true,
      disabled: true,
    });
    expect(drawn.get(`seating.colour.${SECTION_COLOURS[1]}`)?.accessibilityState).toEqual({
      checked: false,
      disabled: true,
    });
    expect(shown('seating.ask')?.textContent).toContain(NEEDS);
    expect(shown('seating.ask.keep')).not.toBeNull();
    expect(shown('seating.ask.confirm')).toBeNull();
  });

  it('a section’s typed name is not sent on leaving it offline, and is once back', async () => {
    await open('tabletLandscape', plan);
    await call('seating.section.s1.edit', 'onPress');
    await call('seating.field.section', 'onChangeText', 'Window side');

    await drop();
    await call('seating.field.section', 'onBlur');
    expect(seen.changeSection).not.toHaveBeenCalled();

    await back();
    await call('seating.field.section', 'onBlur');
    expect(seen.changeSection).toHaveBeenCalledWith('e1', 's1', { name: 'Window side' }, 1);
  });

  it('Delete the plan’s question keeps only Keep', async () => {
    await open('tabletLandscape', plan);
    await call('seating.roomSettings', 'onPress');
    await call('seating.deletePlan', 'onPress');

    await drop();
    expect(shown('seating.ask')?.textContent).toContain(NEEDS);
    expect(shown('seating.ask.keep')).not.toBeNull();
    expect(shown('seating.ask.confirm')).toBeNull();
  });

  it('the Start form keeps its size, goes off, and the bar says why over the empty room', async () => {
    await open('tabletLandscape', null);
    await call('seating.startPlan', 'onPress');
    await call('seating.start.width', 'onChangeText', '24');

    await drop();
    expect(drawn.get('seating.start.width')?.value).toBe('24');
    for (const id of ['name', 'width', 'length']) expectFieldOff(`seating.start.${id}`);
    expect(drawn.get('seating.start.go')?.kind).toBe('off');
    expect(shown('seating.bar')?.textContent).toBe(NEEDS);
  });
});

describe('a table chosen as the connection drops (qa7’s #156120)', () => {
  const choose = async () => {
    await open('tabletLandscape', plan);
    await act(async () => {
      (drawn.get('room')?.touch as { onTapItem: (row: unknown) => void }).onTapItem({ id: 't1' });
    });
  };

  it('its fields and selects go to Tertiary ink, and an open list and question stay, off', async () => {
    await choose();
    await call('seating.select.shape', 'onPress');
    await call('seating.delete', 'onPress');

    await drop();
    for (const id of ['name', 'seats', 'diameter', 'across', 'down'])
      expectFieldOff(`seating.field.${id}`);
    expect(drawn.get('seating.select.section')?.disabled).toBe(true);
    expect(shown('seating.choices')?.textContent).toContain(NEEDS);
    expect(drawn.get('seating.choice.round')?.disabled).toBe(true);
    expect(shown('seating.duplicate')).toBeNull();
    expect(shown('seating.delete')).toBeNull();
    expect(shown('seating.ask')?.textContent).toContain(NEEDS);
    expect(shown('seating.ask.confirm')).toBeNull();
  });

  it('placing a table stops at the drop, and stays stopped back online', async () => {
    await choose();
    await call('seating.addTable', 'onPress');
    await call('seating.add.round', 'onPress');
    expect(shown('seating.placing')).not.toBeNull();

    await drop();
    expect(shown('seating.placing')).toBeNull();
    expect(shown('seating.bar')?.textContent).toBe(NEEDS);
    await act(async () => {
      (drawn.get('room')?.touch as { onTapFloor: (at: number[]) => void }).onTapFloor([500, 500]);
    });
    expect(seen.addTable).not.toHaveBeenCalled();

    await back();
    expect(shown('seating.placing')).toBeNull();
  });
});

describe('a drag on the floor as the connection drops', () => {
  type Touch = Record<'onMoved' | 'onResized' | 'onTurned', (row: unknown, to: unknown) => void>;
  const finish = async (name: keyof Touch, to: unknown) => {
    const { rows, touch } = drawn.get('room') as unknown as {
      rows: { id: string }[];
      touch: Touch;
    };
    await act(async () => {
      touch[name](
        rows.find((row) => row.id === 't1'),
        to,
      );
    });
  };

  it.each([
    ['onMoved', [600, 600]],
    ['onResized', { widthCm: 200, lengthCm: 200 }],
    ['onTurned', 45],
  ] as const)('%s is sent, and said not to be saved while it cannot be', async (name, to) => {
    vi.useFakeTimers();
    seen.arrange.mockRejectedValue(new TypeError('Network request failed') as never);
    await open('tabletLandscape', plan);
    await drop();
    expect(shown('seating.save')).toBeNull();

    await finish(name, to);
    expect(shown('seating.save')?.textContent).toContain('seating.retrying');
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(shown('seating.save')?.textContent).toContain('seating.notSaved');

    seen.arrange.mockResolvedValue(seatingOf(plan) as never);
    await call('seating.tryAgain', 'onPress');
    expect(seen.arrange).toHaveBeenCalledTimes(4);
    expect(shown('seating.save')).toBeNull();
  });

  it.each([
    ['cannot be dragged offline', false, false, false],
    ['can be dragged while the plan is read again', true, false, true],
    ['can be dragged just back in the app', false, true, true],
  ] as const)('a table %s', async (_, refreshing, justBack, can) => {
    await open('tabletLandscape', plan);
    seen.refreshing = refreshing;
    seen.justBack = justBack;
    await drop();

    expect(drawn.get('room')?.arranging).toBe(can);
    expect(shown('seating.offline')).not.toBeNull();
  });

  const at = (id: string) =>
    (drawn.get('room') as unknown as { rows: { id: string; item: { one: object } }[] }).rows.find(
      (row) => row.id === id,
    )?.item.one;
  const rereading = async () => {
    seen.refreshing = true;
    await drop();
  };
  const answered = async () => {
    seen.refreshing = false;
    await back();
  };
  const lost = async () => {
    vi.useFakeTimers();
    seen.arrange.mockRejectedValue(new TypeError('Network request failed') as never);
    await open('tabletLandscape', plan);
    await act(async () => {
      (drawn.get('room')?.touch as { onTapItem: (row: unknown) => void }).onTapItem({ id: 't1' });
    });
  };

  it('Try again sends only what was not typed since', async () => {
    await lost();
    await finish('onMoved', [600, 700]);
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(shown('seating.save')?.textContent).toContain('seating.notSaved');

    const typed = { ...plan, tables: [{ ...table('t1', 900), version: 2 }, plan.tables[1]!] };
    seen.arrange.mockResolvedValue(seatingOf(typed) as never);
    await call('seating.field.across', 'onChangeText', '9');
    await call('seating.field.across', 'onBlur');
    expect(shown('seating.save')?.textContent).toContain('seating.notSaved');
    await call('seating.tryAgain', 'onPress');
    expect(seen.arrange).toHaveBeenLastCalledWith('e1', [
      expect.objectContaining({ id: 't1', xCm: 900, yCm: 700, version: 2 }),
    ]);
  });

  it.each([
    ['is not sent where it no longer fits', 2255, false],
    ['is sent where it still fits', 1200, true],
  ])('a resize tried again after a saved move %s', async (_, xCm, fits) => {
    await lost();
    await finish('onResized', { widthCm: 280, lengthCm: 280 });
    await act(() => vi.advanceTimersByTimeAsync(5_000));

    const dragged = { ...table('t1', xCm), yCm: 900, version: 2 };
    seen.arrange.mockResolvedValue(
      seatingOf({ ...plan, tables: [dragged, plan.tables[1]!] }) as never,
    );
    await finish('onMoved', [xCm, 900]);
    expect(at('t1')).toMatchObject({ xCm, yCm: 900 });
    expect(shown('seating.save')?.textContent).toContain('seating.notSaved');
    seen.arrange.mockClear();

    await call('seating.tryAgain', 'onPress');
    if (fits)
      expect(seen.arrange).toHaveBeenCalledExactlyOnceWith('e1', [
        expect.objectContaining({ id: 't1', xCm, yCm: 900, widthCm: 280, version: 2 }),
      ]);
    else {
      expect(seen.arrange).not.toHaveBeenCalled();
      expect(shown('seating.bar')?.textContent).toContain('seating.outside');
    }
    expect(at('t1')).toMatchObject({ xCm, yCm: 900 });
    expect(shown('seating.tryAgain')).toBeNull();
  });

  it('a section renamed again after a rename that failed has nothing left to try', async () => {
    vi.useFakeTimers();
    seen.changeSection.mockRejectedValue(new TypeError('Network request failed') as never);
    await open('tabletLandscape', plan);
    await call('seating.section.s1.edit', 'onPress');
    await call('seating.field.section', 'onChangeText', 'Old');
    await call('seating.field.section', 'onBlur');
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(shown('seating.tryAgain')).not.toBeNull();

    seen.changeSection.mockResolvedValue(seatingOf(plan) as never);
    await call('seating.field.section', 'onChangeText', 'New');
    await call('seating.field.section', 'onBlur');
    expect(shown('seating.tryAgain')).toBeNull();
    expect(seen.changeSection).toHaveBeenCalledTimes(4);
    seen.changeSection.mockReset().mockImplementation(() => new Promise(() => undefined));
  });

  it('a move refused while the plan is read again says so over the offline words', async () => {
    await open('tabletLandscape', plan);
    await rereading();
    expect(shown('seating.bar')?.textContent).toBe(NEEDS);
    seen.arrange.mockRejectedValue(
      new ApiError({ type: 'x', title: '', status: 412, changedBy: 'Amaka' } as never) as never,
    );

    await finish('onMoved', [600, 600]);
    expect(shown('seating.bar')?.textContent).toBe('seating.stepRefused Amaka');
    await answered();
    expect(shown('seating.bar')?.textContent).toBe('seating.stepRefused Amaka');
  });

  const tapped = async (name: string, given: unknown) =>
    act(async () => {
      (drawn.get('room')?.touch as Record<string, (to: unknown) => void>)[name]!(given);
    });
  const touches = [
    ['a drag', () => finish('onMoved', [600, 600])],
    ['a tap on a table', () => tapped('onTapItem', { id: 't2' })],
    ['a tap on the floor', () => tapped('onTapFloor', [500, 500])],
  ] as const;

  it.each(touches)(
    'a section’s typed name stays through %s while the plan is read again',
    async (_, touch) => {
      await open('tabletLandscape', plan);
      await call('seating.section.s1.edit', 'onPress');
      seen.arrange.mockResolvedValue(seatingOf(plan) as never);
      await call('seating.field.section', 'onChangeText', 'Window side');
      await rereading();

      await touch();
      expect(drawn.get('seating.field.section')?.value).toBe('Window side');
      await answered();
      expect(shown('seating.field.section')).not.toBeNull();
      await call('seating.field.section', 'onBlur');
      expect(seen.changeSection).toHaveBeenCalledWith('e1', 's1', { name: 'Window side' }, 1);
    },
  );

  it.each([
    ['a new section’s name', 'seating.addSection', 'seating.field.section'],
    ['the room’s width', 'seating.roomSettings', 'seating.field.roomWidth'],
  ])('%s stays through a drag and a tap too', async (_, opener, field) => {
    await open('tabletLandscape', plan);
    await call(opener, 'onPress');
    await call(field, 'onChangeText', '26');
    await rereading();

    for (const [, touch] of touches) await touch();
    expect(shown(field)).not.toBeNull();
    expect(drawn.get(field)?.value).toBe('26');
    expect(seen.arrange).toHaveBeenCalledOnce();
  });

  it('with nothing typed, a drag while the plan is read again closes the section’s form', async () => {
    await open('tabletLandscape', plan);
    await call('seating.section.s1.edit', 'onPress');
    await rereading();
    await finish('onMoved', [600, 600]);
    expect(shown('seating.field.section')).toBeNull();
  });

  it.each(['before', 'after'] as const)(
    'a read answered %s the save leaves the table where it was dropped, and shows what another session moved',
    async (order) => {
      const held = <T>() => {
        let answer: (value: T) => void = () => undefined;
        const promise = new Promise<T>((done) => (answer = done));
        return { promise, answer: (value: T) => act(async () => answer(value)) };
      };
      const read = held<Seating>();
      const save = held<Seating>();
      const elsewhere = { ...table('t2', 1500), version: 2 };
      await open('tabletLandscape', plan);
      seen.read.mockImplementationOnce(() => read.promise);
      seen.arrange.mockImplementationOnce(() => save.promise);
      await act(async () => seen.live?.heard({ kind: 'reread' }));
      await rereading();
      await finish('onMoved', [600, 600]);

      const reads = () =>
        read.answer(seatingOf({ ...plan, tables: [table('t1', 300), elsewhere] }));
      const saves = () =>
        save.answer(
          seatingOf({
            ...plan,
            tables: [{ ...table('t1', 600), yCm: 600, version: 2 }, elsewhere],
          }),
        );
      if (order === 'before') await reads();
      await saves();
      if (order === 'after') await reads();
      await answered();

      expect(seen.arrange).toHaveBeenCalledOnce();
      expect(at('t1')).toMatchObject({ xCm: 600, yCm: 600 });
      expect(at('t2')).toMatchObject({ xCm: 1500 });
      expect(shown('seating.save')?.textContent).toContain('seating.saved');
    },
  );
});

describe('a seating question open as the connection drops', () => {
  const guest = (id: string, fullName: string, seat: SeatingPlan['guests'][number]['seat']) => ({
    id,
    fullName,
    leadId: null,
    position: 0,
    reply: 'coming' as const,
    groupId: null,
    groupName: null,
    seat,
  });
  const peopled: SeatingPlan = {
    ...plan,
    guests: [
      guest('g1', 'Kwame', null),
      guest('g2', 'Amaka', { kind: 'table', id: 't2', seat: 1 }),
    ],
  };
  const openPicking = async (kind: 'phone' | 'tabletLandscape' | 'tabletPortrait') => {
    opens = { guestId: 'g1', seated: false };
    await open(kind, peopled);
  };
  const onFloor = async (name: 'onTapItem' | 'onTapChair', id: string, seat?: number) => {
    const { rows, touch } = drawn.get('room') as unknown as {
      rows: { id: string }[];
      touch: Record<typeof name, (row: unknown, seat?: number) => void>;
    };
    await act(async () =>
      touch[name](
        rows.find((row) => row.id === id),
        seat,
      ),
    );
  };

  beforeEach(() => {
    seen.seatGuest.mockRejectedValue(
      new ApiError({
        type: 'seating_table_short',
        title: '',
        status: 409,
        free: 1,
        party: 2,
      } as never),
    );
  });

  it.each(['phone', 'tabletLandscape'] as const)(
    'Seat just… on a %s stays, off, beside a live Cancel',
    async (kind) => {
      await openPicking(kind);
      if (kind === 'phone') await call('seating.act.t1', 'onPress');
      else await onFloor('onTapItem', 't1');
      expect(drawn.get('seating.choice.go')?.kind).toBe('primary');

      await drop();
      expect(drawn.get('seating.choice.go')?.kind).toBe('off');
      expect(drawn.get('seating.choice.cancel')?.kind).toBe('secondary');
    },
  );

  it('Swap with… on a phone goes, with the reason in its place', async () => {
    await openPicking('phone');
    await call('seating.act.t2.seats', 'onPress');
    await call('seating.sheet.swap.1', 'onPress');
    expect(drawn.get('seating.choice.go')?.kind).toBe('primary');

    await drop();
    expect(shown('seating.choice.go')).toBeNull();
    expect(shown('seating.sheet')?.textContent).toContain(NEEDS);
    expect(shown('seating.choice.cancel')).not.toBeNull();
  });

  it('Swap with… in a tablet’s room stays, off, beside a live Cancel (sc-187723)', async () => {
    await openPicking('tabletLandscape');
    await onFloor('onTapChair', 't2', 1);
    expect(drawn.get('seating.choice.go')?.kind).toBe('primary');

    await drop();
    expect(drawn.get('seating.choice.go')?.kind).toBe('off');
    expect(drawn.get('seating.choice.cancel')?.kind).toBe('secondary');
  });

  it.each([
    ['android', true, true],
    ['android', false, false],
    ['ios', true, false],
  ])(
    'on %s with a screen reader %s, stops touch at the room’s choice: %s (sc-219185)',
    async (platform, reader, stops) => {
      seen.platform = platform;
      seen.reader = reader;
      await openPicking('tabletLandscape');
      await onFloor('onTapItem', 't1');

      expect(drawn.get('seating.choice')).toMatchObject({
        focusable: stops,
        importantForAccessibility: 'no',
      });
    },
  );

  it.each([
    ['short', () => onFloor('onTapItem', 't1'), 'seating.listShortLine'],
    ['swap', () => onFloor('onTapChair', 't2', 1), 'seating.swapLine'],
  ] as const)(
    'a tablet’s %s choice opens in the room, and Cancel keeps the pick (sc-187723)',
    async (_, tap, words) => {
      await openPicking('tabletLandscape');
      await tap();
      expect(shown('seating.sheet')).toBeNull();
      expect(shown('seating.choice')?.textContent).toContain(words);
      expect(drawn.get('seating.choice.words')).toMatchObject({
        accessible: true,
        accessibilityLabel: shown('seating.choice.words')?.textContent,
      });
      expect(shown('seating.bar')).not.toBeNull();

      await call('seating.choice.cancel', 'onPress');
      expect(shown('seating.choice')).toBeNull();
      expect(shown('seating.bar')?.textContent).toContain('seating.pickOne Kwame');
    },
  );

  it.each([
    ['tabletLandscape', 'seating.roomScroll'],
    ['tabletPortrait', 'seating.pageScroll'],
  ] as const)(
    'a %s at large text scrolls its column to what a List row opens below the screen (sc-203931)',
    async (kind, column) => {
      seen.largeText = true;
      await openPicking(kind);
      await call('seating.view', 'onPick', 'list');
      seen.boxes = {
        [column]: { y: 100, height: 449 },
        'seating.shareBox': { y: kind === 'tabletLandscape' ? 90 + STRIP : 90, height: 200 },
        'seating.roomArea': { y: 290, height: 700 },
        'seating.drawing': { y: 290 + STRIP, height: 560 },
        'seating.listPane': { y: 230, height: 560 },
        line: { y: 556, height: 44 },
        'seating.list.short.t1': { y: 600, height: 80 },
      };
      seen.scrolled.mockClear();
      await call('seating.act.t1', 'onPress');
      expect(shown('seating.list.short.t1')).not.toBeNull();
      await act(async () => new Promise((done) => requestAnimationFrame(() => done(undefined))));
      expect(seen.scrolled.mock.calls).toEqual([[column, 10 + 600 + 80 + tokens.spaceMd - 549]]);
    },
  );

  it('never scrolls the List row tapped under the pinned strip (sc-204115)', async () => {
    seen.largeText = true;
    await openPicking('tabletLandscape');
    await call('seating.view', 'onPick', 'list');
    seen.boxes = {
      'seating.roomScroll': { y: 100, height: 449 },
      'seating.shareBox': { y: 100 + STRIP, height: 200 },
      'seating.drawing': { y: 300 + STRIP, height: 900 },
      'seating.listPane': { y: 100 + STRIP, height: 900 },
      line: { y: 400, height: 44 },
      'seating.list.short.t1': { y: 444, height: 500 },
    };
    seen.scrolled.mockClear();
    await call('seating.act.t1', 'onPress');
    await act(async () => new Promise((done) => requestAnimationFrame(() => done(undefined))));
    expect(seen.scrolled.mock.calls).toEqual([['seating.roomScroll', 400 - 100 - STRIP]]);
  });

  it('a tablet’s Seat just… seats only the picked guest at the tapped table, with Undo (sc-187723)', async () => {
    await openPicking('tabletLandscape');
    await onFloor('onTapItem', 't1');
    const moves = [{ guestId: 'g1', from: null, to: { kind: 'table', id: 't1', seat: 1 } }];
    seen.seatGuest.mockResolvedValue({ seating: seatingOf(peopled), moves, apart: false });

    await call('seating.choice.go', 'onPress');
    expect(seen.seatGuest).toHaveBeenLastCalledWith(
      'e1',
      'g1',
      { kind: 'table', id: 't1' },
      { seat: null, justGuest: true },
    );
    expect(shown('seating.choice')).toBeNull();
    expect(shown('seating.bar.undo')).not.toBeNull();
  });

  it('a tablet’s Swap with… swaps the picked guest with the chair’s occupant, with Undo (sc-187723)', async () => {
    await openPicking('tabletLandscape');
    await onFloor('onTapChair', 't2', 1);
    const moves = [
      { guestId: 'g1', from: null, to: { kind: 'table', id: 't2', seat: 1 } },
      { guestId: 'g2', from: { kind: 'table', id: 't2', seat: 1 }, to: null },
    ];
    seen.swapGuests.mockResolvedValue({ seating: seatingOf(peopled), moves, apart: false });

    await call('seating.choice.go', 'onPress');
    expect(seen.swapGuests).toHaveBeenCalledWith('e1', 'g1', 'g2');
    expect(shown('seating.choice')).toBeNull();
    expect(shown('seating.bar.undo')).not.toBeNull();
  });

  it('a taken chair on a Tables card opens the swap under the view switch (sc-187723)', async () => {
    seen.view = 'tables';
    await openPicking('tabletLandscape');
    await call('seating.card.t2.chair.1', 'onPress');
    expect(shown('seating.sheet')).toBeNull();
    expect(shown('seating.choice')?.textContent).toContain('seating.swapLine');
  });

  it('Move’s tables go off under the reason', async () => {
    await open('phone', peopled);
    await call('seating.act.t2', 'onPress');
    await call('seating.chair.1', 'onPress');
    await call('seating.sheet.moveTo', 'onPress');
    expect(drawn.get('seating.move.t1')).toMatchObject({ off: false, opens: true });

    await drop();
    expect(shown('seating.sheet')?.textContent).toContain(NEEDS);
    expect(drawn.get('seating.move.t1')).toMatchObject({ off: true, opens: false });
  });

  it('a table’s Seat here and Swap stay in place, off, while a guest is picked', async () => {
    await openPicking('phone');
    await call('seating.act.t2.seats', 'onPress');
    expect(drawn.get('seating.sheet.seatHere.2')?.kind).toBe('primary');
    expect(drawn.get('seating.sheet.swap.1')?.kind).toBe('secondary');

    await drop();
    expect(drawn.get('seating.sheet.seatHere.2')?.kind).toBe('off');
    expect(drawn.get('seating.sheet.swap.1')?.kind).toBe('off');
  });

  it('the iPad List’s Seat here, Swap and Seat just… stay in place, off', async () => {
    seen.view = 'list';
    await openPicking('tabletLandscape');
    await call('seating.row.t2', 'onPress');
    await call('seating.act.t1', 'onPress');
    const kinds = () =>
      ['act.t1', 'list.seatHere.2', 'list.swap.1', 'list.short.just'].map(
        (id) => drawn.get(`seating.${id}`)?.kind,
      );
    expect(kinds()).toEqual(['primary', 'primary', 'secondary', 'primary']);

    await drop();
    expect(kinds()).toEqual(['off', 'off', 'off', 'off']);
    expect(drawn.get('seating.list.short.cancel')?.kind).toBe('secondary');
  });
});

describe('the tablet List’s columns at large text (sc-204943)', () => {
  const widthOf = (word: string) =>
    [...(shown('seating.listPane')?.querySelectorAll<HTMLElement>('div') ?? [])]
      .filter((node) => node.children.length === 0 && node.textContent === word)
      .map((node) => node.style.width);
  const openList = async (wordWidth: number) => {
    seen.wordWidth = wordWidth;
    seen.view = 'list';
    await open('tabletLandscape', plan);
  };

  it('keeps four columns while each has room for its widest word', async () => {
    await openList(100);
    expect(widthOf('seating.name')[0]).not.toBe('');
    expect(widthOf('seating.section')[0]).not.toBe('');
    expect(new Set(widthOf('seating.noSection'))).toEqual(new Set(widthOf('seating.section')));
  });

  it('puts Name on a line of its own once they do not fit, the values still under their headings', async () => {
    await openList(250);
    expect(widthOf('seating.name')).toEqual(['']);
    expect(widthOf('seating.section')[0]).toBe('251px');
    expect(new Set(widthOf('seating.noSection'))).toEqual(new Set(['251px']));
    expect(new Set(widthOf('seating.listNobodyYet'))).toEqual(
      new Set(widthOf('seating.listSeated')),
    );
  });
});

describe('the Seat tab with nobody picked (qa3’s #160119)', () => {
  const guest = (id: string, reply: string, seat: unknown = null) => ({
    id,
    fullName: `Guest ${id}`,
    leadId: null,
    position: 0,
    reply,
    groupId: null,
    groupName: null,
    seat,
  });
  const withGuests = (...guests: ReturnType<typeof guest>[]) =>
    ({ ...plan, guests }) as unknown as SeatingPlan;
  const onSeat = async (one: SeatingPlan) => {
    await open('tabletLandscape', one);
    await call('seating.tab', 'onPick', 'seat');
  };

  it('keeps the add bar on the Floor plan, and an added row moves the panel to Arrange', async () => {
    seen.addRow.mockResolvedValue({ seating: seatingOf(plan), rowId: 't2' });
    await onSeat(plan);
    expect(drawn.get('seating.tab')?.on).toBe('seat');
    expect(drawn.get('seating.addTable')?.disabled).toBe(false);

    await call('seating.addRow', 'onPress');
    expect(seen.addRow).toHaveBeenCalledOnce();
    expect(drawn.get('seating.tab')?.on).toBe('arrange');
  });

  it('says nobody is coming yet, with no search to clear, when everyone is on No reply', async () => {
    await onSeat(withGuests(guest('g1', 'noReply'), guest('g2', 'noReply')));
    expect(shown('seating.tray')?.textContent).toContain('seating.nobodyComing');
    expect(shown('seating.clearSearch')).toBeNull();
    expect(drawn.get('seating.unsure')?.on).toBe(false);
  });

  it('says everyone coming has a seat once they do, and keeps the switch for the undecided', async () => {
    await onSeat(
      withGuests(guest('g1', 'coming', { kind: 'table', id: 't1', seat: 1 }), guest('g2', 'maybe')),
    );
    expect(shown('seating.tray')?.textContent).toContain('seating.everyoneSeated');
    expect(shown('seating.clearSearch')).toBeNull();

    await call('seating.unsure', 'onChange', true);
    expect(shown('seating.party.g2')).not.toBeNull();
  });

  it('blames the search only when a search hides everyone', async () => {
    await onSeat(withGuests(guest('g1', 'coming')));
    await call('seating.search', 'onChangeText', 'zz');
    expect(shown('seating.clearSearch')).not.toBeNull();
  });

  it('heads the list Without a seat, with the count alone at the right', async () => {
    await onSeat(withGuests(guest('g1', 'coming'), guest('g2', 'coming')));
    expect(shown('seating.trayHead')?.textContent).toBe('seating.withoutSeat2');
  });

  it('shows the seated lead’s unnamed companions together and counts the rows with either switch setting', async () => {
    const lead = guest('g1', 'coming', { kind: 'table', id: 't1', seat: 1 });
    const companions = ['g2', 'g3'].map((id, index) => ({
      ...guest(id, 'coming'),
      fullName: null,
      leadId: lead.id,
      position: index + 1,
    }));
    await open('tabletLandscape', {
      ...plan,
      guests: [lead, ...companions, guest('g4', 'maybe')] as SeatingPlan['guests'],
    });
    await call('seating.tab', 'onPick', 'seat');

    expect(shown('seating.trayHead')?.textContent).toBe('seating.withoutSeat2');
    expect(shown('seating.party.g2')?.textContent).toContain('seating.partyTitle');
    expect(shown('seating.party.g3')).toBeNull();
    expect(shown('seating.party.g4')).toBeNull();

    await call('seating.unsure', 'onChange', true);
    expect(shown('seating.trayHead')?.textContent).toBe('seating.withoutSeat3');
    expect(shown('seating.party.g4')).not.toBeNull();
  });
});

describe('what guests wrote in Access, Other (sc-202198)', () => {
  const guest = (id: string, more: Partial<SeatingPlan['guests'][number]> = {}) => ({
    id,
    fullName: id as string | null,
    leadId: null as string | null,
    position: 0,
    reply: 'coming' as const,
    groupId: null,
    groupName: null,
    seat: null,
    ...more,
  });
  const withGuests = (...guests: SeatingPlan['guests']): SeatingPlan => ({ ...plan, guests });
  const picked = guest('Kwame', { accessRequest: 'Room for my guide dog.' });
  const seated = guest('Amaka', {
    accessRequest: 'A seat facing the speeches.',
    seat: { kind: 'table', id: 't2', seat: 1 },
  });
  const asked = () =>
    [...box.querySelectorAll('[data-testid="seating.asked"]')].map((one) => one.textContent);
  const openPicking = async (kind: 'phone' | 'tabletLandscape', one: SeatingPlan) => {
    opens = { guestId: one.guests[0]!.id, seated: false };
    await open(kind, one);
  };

  beforeEach(() => {
    event.permissions = ['seating.manage', 'guests.manage'];
  });
  afterEach(() => {
    event.permissions = ['seating.manage'];
  });

  it('stays in the iPad’s tray and List as the connection drops', async () => {
    seen.view = 'list';
    await openPicking('tabletLandscape', withGuests(picked, seated));
    await call('seating.row.t2', 'onPress');
    const both = [
      expect.stringContaining('Room for my guide dog.'),
      expect.stringContaining('A seat facing the speeches.'),
    ];
    expect(asked()).toHaveLength(2);
    expect(asked()).toEqual(expect.arrayContaining(both));

    await drop();
    expect(asked()).toHaveLength(2);
    expect(asked()).toEqual(expect.arrayContaining(both));
  });

  it('stays in the phone’s bar and on the Seats sheet’s chair as the connection drops', async () => {
    await openPicking('phone', withGuests(picked, seated));
    await drop();
    expect(shown('seating.bar')?.textContent).toContain('Room for my guide dog.');

    await call('seating.act.t2.seats', 'onPress');
    expect(shown('seating.sheet')?.textContent).toContain('A seat facing the speeches.');
    expect(shown('seating.sheet')?.textContent).not.toContain('Room for my guide dog.');
  });

  it('leaves the iPad’s tray and List once the member may no longer manage guests', async () => {
    seen.view = 'list';
    await openPicking('tabletLandscape', withGuests(picked, seated));
    await call('seating.row.t2', 'onPress');
    expect(asked()).toHaveLength(2);

    event.permissions = ['seating.manage'];
    await render();
    expect(shown('seating.party.Kwame')).not.toBeNull();
    expect(asked()).toEqual([]);
  });

  it('names an unnamed companion on their chair, and not again under their own row', async () => {
    const companion = guest('g2', {
      fullName: null,
      leadId: 'Kwame',
      accessRequest: 'Near the door.',
    });
    const lead = guest('Kwame', { seat: { kind: 'table', id: 't1', seat: 1 } });
    await openPicking('tabletLandscape', withGuests(companion, lead));
    expect(asked()).toEqual(['seating.needsOfNear the door.']);

    seen.view = 'list';
    act(() => root.unmount());
    root = createRoot(box);
    await openPicking(
      'tabletLandscape',
      withGuests({ ...companion, seat: { kind: 'table', id: 't2', seat: 1 } }, lead),
    );
    await call('seating.row.t2', 'onPress');
    expect(asked()).toContain('seating.needsOfguestList.guestOfNear the door.');
  });

  const heard = async (...guests: SeatingPlan['guests']) => {
    await act(async () =>
      seen.live?.heard({ kind: 'seating', seating: seatingOf(withGuests(...guests)) }),
    );
  };
  const silent = ({ accessRequest: _, ...one }: SeatingPlan['guests'][number]) => one;

  it.each(['phone', 'tabletLandscape'] as const)(
    'a %s reads the plan again when a colleague’s plan brings a guest, and only then',
    async (kind) => {
      await openPicking(kind, withGuests(picked));
      const reads = seen.read.mock.calls.length;
      await heard(silent(picked));
      expect(seen.read).toHaveBeenCalledTimes(reads);
      expect(asked()[0]).toContain('Room for my guide dog.');

      await heard(silent(picked), silent(seated));
      expect(seen.read).toHaveBeenCalledTimes(reads + 1);
    },
  );

  it('reads a first plan heard live again, and shows what its guests wrote', async () => {
    seen.view = 'list';
    await open('tabletLandscape', null);
    seen.seating = seatingOf(withGuests(seated));
    await heard(silent(seated));
    await call('seating.row.t2', 'onPress');
    expect(asked()).toEqual([expect.stringContaining('A seat facing the speeches.')]);
  });

  it('does not read again for a member who may not see requests', async () => {
    event.permissions = ['seating.manage'];
    await open('tabletLandscape', withGuests(silent(picked)));
    const reads = seen.read.mock.calls.length;
    await heard(silent(picked), silent(seated));
    expect(seen.read).toHaveBeenCalledTimes(reads);
  });
});

describe('Start from a layout on a tablet (sc-158852)', () => {
  const layout = (id: string, name: string, tables: number, seats: number) => ({
    id,
    name,
    tables,
    seats,
    room: {
      roomName: 'Garden room',
      widthCm: 1800,
      lengthCm: 2400,
      sections: [],
      tables: [],
      rows: [],
      singleSeats: [],
      features: [],
    },
  });
  const garden = layout('lay-garden', 'Garden room, Hotel Lumière', 12, 104);
  const lawn = layout('lay-lawn', 'Ceremony lawn, Ashby Manor', 0, 96);
  const listed = (...layouts: unknown[]) => seen.layouts.mockResolvedValue({ layouts, limit: 50 });
  const openList = async (kind: 'tabletLandscape' | 'tabletPortrait' = 'tabletLandscape') => {
    await open(kind, null);
    await call('seating.startFromLayout', 'onPress');
  };
  const refusal = (status: number, code: string) =>
    new ApiError({ type: code, title: code, status } as never);

  it.each(['tabletLandscape', 'tabletPortrait'] as const)(
    'a %s offers both starts on the card, and neither offline',
    async (kind) => {
      await open(kind, null);
      expect(shown('seating.startPlan')).not.toBeNull();
      expect(shown('seating.startFromLayout')).not.toBeNull();

      await drop();
      expect(shown('seating.startFromLayout')).toBeNull();
      expect(shown('seating.noPlan')?.textContent).toContain(NEEDS);
    },
  );

  it('a phone offers neither', async () => {
    await open('phone', null);
    expect(shown('seating.startFromLayout')).toBeNull();
    expect(shown('seating.noPlan')?.textContent).toContain('seating.noPlanPhone');
  });

  it('lists the layouts by name, each read as its name, size and both counts', async () => {
    listed(garden, lawn);
    await openList();
    const cards = [
      ...(shown('seating.layouts.cards')?.querySelectorAll('[data-testid^="seating.layout."]') ??
        []),
    ];
    expect(cards.map((one) => one.getAttribute('data-testid'))).toEqual([
      'seating.layout.lay-lawn',
      'seating.layout.lay-garden',
    ]);
    expect(drawn.get('seating.layout.lay-lawn')?.accessibilityRole).toBe('radio');
    expect(drawn.get('seating.layout.lay-lawn')?.accessibilityLabel).toBe(
      'seating.layouts.label Ceremony lawn, Ashby Manor',
    );
  });

  it('Use this layout with nothing chosen sends nothing and says Choose a layout.', async () => {
    listed(garden);
    await openList();
    await call('seating.layouts.use', 'onPress');
    expect(seen.fromLayout).not.toHaveBeenCalled();
    expect(shown('seating.layouts')?.textContent).toContain('seating.layouts.choose');
  });

  it('a chosen layout starts the plan and says it was copied', async () => {
    listed(garden);
    seen.fromLayout.mockResolvedValue(seatingOf(plan));
    await openList();
    await call('seating.layout.lay-garden', 'onPress');
    expect(drawn.get('seating.layout.lay-garden')?.accessibilityState).toEqual({ checked: true });
    expect(shown('seating.layouts.preview.name')?.textContent).toBe('Garden room, Hotel Lumière');
    await call('seating.layouts.use', 'onPress');
    expect(seen.fromLayout).toHaveBeenCalledWith('e1', 'lay-garden');
    expect(shown('seating.layouts')).toBeNull();
    expect(shown('seating.bar')?.textContent).toBe(
      'seating.layouts.used Garden room, Hotel Lumière',
    );
    expect(fillOf('seating.bar')).toBe(tokens.colorAccentTint);
  });

  it('a plan started meanwhile shows that plan with sc-4718’s words', async () => {
    listed(garden);
    seen.fromLayout.mockRejectedValue(refusal(409, 'seating_plan_exists'));
    await openList();
    await call('seating.layout.lay-garden', 'onPress');
    seen.seating = seatingOf(plan);
    await call('seating.layouts.use', 'onPress');
    expect(shown('seating.layouts')).toBeNull();
    expect(shown('seating.bar')?.textContent).toBe('seating.layouts.conflict');
  });

  const arrivesLive = async () => {
    seen.seating = seatingOf(plan);
    await act(async () => seen.live?.heard({ kind: 'reread' }));
  };

  it.each([
    ['nothing chosen', false],
    ['a layout chosen', true],
  ])(
    'a plan heard live with the list open, %s, closes it with sc-4718’s words',
    async (_, chosen) => {
      listed(garden);
      await openList();
      if (chosen) await call('seating.layout.lay-garden', 'onPress');
      await arrivesLive();
      expect(shown('seating.layouts')).toBeNull();
      expect(drawn.has('room')).toBe(true);
      expect(shown('seating.bar')?.textContent).toBe('seating.layouts.conflict');

      seen.seating = seatingOf(null);
      await act(async () => seen.live?.heard({ kind: 'reread' }));
      expect(shown('seating.layouts')).toBeNull();
      expect(shown('seating.noPlan')).not.toBeNull();
    },
  );

  it('a plan heard live over the card alone shows with no words', async () => {
    await open('tabletLandscape', null);
    await arrivesLive();
    expect(drawn.has('room')).toBe(true);
    expect(shown('seating.bar')).toBeNull();
  });

  it('the person’s own Use this layout says only its copied words', async () => {
    listed(garden);
    seen.fromLayout.mockResolvedValue(seatingOf(plan));
    await openList();
    await call('seating.layout.lay-garden', 'onPress');
    await call('seating.layouts.use', 'onPress');
    await arrivesLive();
    expect(shown('seating.bar')?.textContent).toBe(
      'seating.layouts.used Garden room, Hotel Lumière',
    );
  });

  it('the plan heard live before its own Use this layout answers says only the copied words', async () => {
    listed(garden);
    let answer: (seating: unknown) => void = () => undefined;
    seen.fromLayout.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await openList();
    await call('seating.layout.lay-garden', 'onPress');
    await call('seating.layouts.use', 'onPress');
    await act(async () => seen.live?.heard({ kind: 'seating', seating: seatingOf(plan) }));
    expect(shown('seating.bar')).toBeNull();

    await act(async () => answer(seatingOf(plan)));
    expect(shown('seating.layouts')).toBeNull();
    expect(shown('seating.bar')?.textContent).toBe(
      'seating.layouts.used Garden room, Hotel Lumière',
    );
  });

  it('a layout deleted meanwhile is read again without it, and asks for another', async () => {
    listed(garden, lawn);
    seen.fromLayout.mockRejectedValue(refusal(404, 'not_found'));
    await openList();
    await call('seating.layout.lay-garden', 'onPress');
    listed(lawn);
    await call('seating.layouts.use', 'onPress');
    expect(seen.layouts).toHaveBeenCalledTimes(2);
    expect(shown('seating.layout.lay-garden')).toBeNull();
    expect(shown('seating.layouts')?.textContent).toContain('seating.layouts.deleted');
    expect(drawn.get('seating.layout.lay-lawn')?.accessibilityState).toEqual({ checked: false });
  });

  it('a deleted layout still says so when the list cannot be read again', async () => {
    listed(garden, lawn);
    seen.fromLayout.mockRejectedValue(refusal(404, 'not_found'));
    await openList();
    await call('seating.layout.lay-garden', 'onPress');
    seen.layouts.mockRejectedValue(new Error('down'));
    await call('seating.layouts.use', 'onPress');
    expect(shown('seating.layout.lay-garden')).toBeNull();
    expect(shown('seating.layout.lay-lawn')).not.toBeNull();
    expect(shown('seating.layouts')?.textContent).toContain('seating.layouts.deleted');
    expect(shown('seating.layouts')?.textContent).not.toContain('seating.layouts.failed');
  });

  it('any other failure keeps the choice and says to try again', async () => {
    listed(garden);
    seen.fromLayout.mockRejectedValue(new Error('down'));
    await openList();
    await call('seating.layout.lay-garden', 'onPress');
    await call('seating.layouts.use', 'onPress');
    expect(shown('seating.layouts')?.textContent).toContain('seating.layouts.notStarted');
    expect(drawn.get('seating.layout.lay-garden')?.accessibilityState).toEqual({ checked: true });
  });

  it('none saved says where one is saved', async () => {
    listed();
    await openList();
    expect(shown('seating.layouts')?.textContent).toContain('seating.layouts.none');
    expect(shown('seating.layouts')?.textContent).toContain('seating.layouts.noneLine');
    expect(shown('seating.layouts.use')).toBeNull();
  });

  it('a list that cannot load says so, with Try again', async () => {
    seen.layouts.mockRejectedValue(new Error('down'));
    await openList();
    expect(shown('seating.layouts')?.textContent).toContain('seating.layouts.failed');
    listed(garden);
    await call('seating.layouts.retry', 'onPress');
    expect(shown('seating.layout.lay-garden')).not.toBeNull();
  });

  it('the connection dropping keeps the list and the choice, with Use this layout off', async () => {
    listed(garden);
    await openList('tabletPortrait');
    await call('seating.layout.lay-garden', 'onPress');
    await drop();
    expect(drawn.get('seating.layout.lay-garden')?.accessibilityState).toEqual({ checked: true });
    expect(drawn.get('seating.layouts.use')?.kind).toBe('off');
    expect(shown('seating.bar')?.textContent).toBe(NEEDS);
  });
});
