// @vitest-environment jsdom
import {
  type OrganisationEvent,
  SECTION_COLOURS,
  type Seating,
  type SeatingPlan,
} from '@soirely/api-client';
import type { WaitingParty } from '@soirely/domain';
import { type ComponentType, type ReactNode, act, createElement, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { tokens } from '../../theme/tokens.ts';

type Props = Record<string, unknown> & { children?: ReactNode };

const drawn = new Map<string, Props>();
const seen = vi.hoisted(() => ({
  keysAway: vi.fn(),
  addTable: vi.fn(() => new Promise(() => undefined)),
  addSection: vi.fn(() => new Promise(() => undefined)),
  changeRoom: vi.fn(() => new Promise(() => undefined)),
  stale: null as { at: Date } | null,
  kind: 'phone',
  seating: null as unknown,
}));

/** A host that keeps the props it was last drawn with under its testID, and shows its words. */
function host(words: (props: Props) => unknown = () => null) {
  return function Host(props: Props) {
    const id = props.testID as string | undefined;
    if (id != null) drawn.set(id, props);

    return createElement(
      'div',
      { 'data-testid': id },
      words(props) as ReactNode,
      typeof props.children === 'function' ? null : props.children,
    );
  };
}
/** Reports a size once, as a real view does, so the floor plan has a room to draw. */
const LaidOut = (props: Props) => {
  const onLayout = props.onLayout as ((event: unknown) => void) | undefined;
  useEffect(() => {
    onLayout?.({ nativeEvent: { layout: { x: 0, y: 0, width: 800, height: 600 } } });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as the view is laid out
  }, []);

  return host()(props);
};
const nothing = () => null;
const labelled = host((props) => props.label);

vi.mock('react-native', () => ({
  Pressable: host(),
  ScrollView: host(),
  View: LaidOut,
  RefreshControl: () => null,
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} },
  useWindowDimensions: () => ({ fontScale: 1, width: 1180, height: 820 }),
}));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }));
vi.mock('react-i18next', () => {
  const t = (key: string, values?: Record<string, unknown>) =>
    values?.name == null ? key : `${key} ${String(values.name)}`;
  return { useTranslation: () => ({ t }) };
});
vi.mock('../../i18n/index.ts', () => ({ dateLocale: () => 'en' }));
vi.mock('../../api.ts', () => ({
  api: {
    seating: () => Promise.resolve(seen.seating),
    seatingNumbers: () => Promise.resolve(null),
    addSeatingTable: seen.addTable,
    addSeatingSection: seen.addSection,
    changeSeatingRoom: seen.changeRoom,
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
    useOffline: () => ({ ...still, stale: seen.stale }),
    usePullToRefresh: () => ({}),
  };
});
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
  keptView: () => Promise.resolve('plan'),
}));
vi.mock('../../signedIn.ts', () => ({ useSignedIn: () => ({ organisation: null }) }));
vi.mock('../../layout/useLayout.ts', () => ({
  useLayout: () => ({ kind: seen.kind }),
  useAccessibilitySizes: () => false,
}));
vi.mock('../../layout/textSize.ts', () => ({ atAccessibilitySizes: () => false }));
vi.mock('../../reducedMotion.ts', () => ({ useReducedMotion: () => true }));
vi.mock('../keyboardWatch.ts', () => ({
  putKeysAway: seen.keysAway,
  useKeyboardTop: () => null,
}));
vi.mock('../Text.tsx', () => ({ Text: host() }));
vi.mock('../Title.tsx', () => ({ BodyTitle: host() }));
vi.mock('../topTitle.ts', () => ({ PAGE_TITLE: 30, pageTitle: {} }));
vi.mock('../bodyEdges.ts', () => ({ bodyEdges: () => [] }));
vi.mock('../Events.tsx', () => ({ EventsFailed: nothing }));
vi.mock('../FrameOverlay.tsx', () => ({ OverTabs: host() }));
vi.mock('../Screen.tsx', () => ({ Screen: host(), SETTLED_MS: 0 }));
vi.mock('../screenReaderFocus.ts', () => ({ moveScreenReaderFocus: () => undefined }));
vi.mock('../Skeleton.tsx', () => ({ Skeleton: nothing }));
vi.mock('../TodayCover.tsx', () => ({ phoneTabBarClearance: () => 0 }));
vi.mock('../BellButton.tsx', () => ({ PaneBell: nothing }));
vi.mock('../Glyph.tsx', () => ({ Glyph: nothing }));
vi.mock('../StatusMark.tsx', () => ({ ShapeMark: nothing }));
vi.mock('../AlertLine.tsx', () => ({ AlertLine: nothing }));
vi.mock('../OnOffSwitch.tsx', () => ({ OnOffSwitch: nothing }));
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
  TextAction: labelled,
  TurningMark: nothing,
}));
vi.mock('./SeatingMarks.tsx', () => ({
  CHAIR_SIDE: 24,
  TILE_SIDE: 40,
  SECTION_INK: {},
  ChairMark: nothing,
  CountBadge: nothing,
  GlyphTile: nothing,
  SeatIcon: nothing,
  ShapeTile: nothing,
}));
vi.mock('./SeatingMiniMap.tsx', () => ({ SeatingMiniMap: nothing }));
vi.mock('./SeatingPresence.tsx', () => ({
  ColleagueNote: nothing,
  SeatingPeopleList: nothing,
  SeatingPresence: nothing,
}));
vi.mock('./SeatingPrintSheet.tsx', () => ({ PrintButton: nothing, SeatingPrintSheet: nothing }));
vi.mock('./SeatingRoomCard.tsx', () => ({ SeatingRoomCard: nothing }));
vi.mock('./SeatingRoomSurface.tsx', () => ({
  SeatingRoomSurface: (props: Props) => {
    drawn.set('room', props);
    return null;
  },
}));
vi.mock('./SeatingSegments.tsx', () => ({ SeatingSegments: nothing }));
vi.mock('./SeatingTables.tsx', () => ({ SeatingTables: nothing, WhoPill: nothing }));
vi.mock('./usePlanPresence.ts', () => ({
  usePlanLive: () => undefined,
  usePlanPresence: () => ({ people: [], lost: false, rings: {}, tell: () => undefined }),
}));

const { EventSeating } = await import('./EventSeating.tsx');
const { ChoiceSheet, MoveSheet, PlaceSheet } = await import('./SeatingSheets.tsx');

const NEEDS = 'seating.changesNeedConnection';
const event = {
  id: 'e1',
  name: 'Wedding',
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

const render = async () => {
  drawn.clear();
  await act(async () => {
    root.render(
      createElement(EventSeating as ComponentType<Record<string, unknown>>, {
        event,
        titleRef: { current: null },
        opens: null,
        onOpened: () => undefined,
      }),
    );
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
const shown = (id: string) => box.querySelector(`[data-testid="${id}"]`);
const inkOf = (id: string) =>
  Object.assign({}, ...[drawn.get(id)?.style].flat(3).filter(Boolean)).color as string | undefined;
const ringOf = (id: string) =>
  Object.assign({}, ...[drawn.get(id)?.style].flat(3).filter(Boolean)).borderColor as
    string | undefined;
const expectFieldOff = (id: string) => {
  expect(drawn.get(id)?.editable).toBe(false);
  expect(inkOf(id)).toBe(tokens.colorInkTertiary);
};

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.clearAllMocks();
  seen.stale = null;
  box = document.createElement('div');
  root = createRoot(box);
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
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
    expect(drawn.get('seating.section.add')?.off).toBe(true);
    expect(shown('seating.bar')?.textContent).toBe(NEEDS);
    expect(shown('seating.back')).not.toBeNull();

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
    await call('seating.section.s1', 'onPress');
    await call('seating.section.delete', 'onPress');
    expect(shown('seating.ask.confirm')).not.toBeNull();
    expect(ringOf(`seating.colour.${SECTION_COLOURS[0]}`)).toBe(tokens.colorInk);

    await drop();
    expectFieldOff('seating.field.section');
    expect(drawn.get('seating.section.delete')?.off).toBe(true);
    expect(ringOf(`seating.colour.${SECTION_COLOURS[0]}`)).toBe(tokens.colorInkTertiary);
    expect(ringOf(`seating.colour.${SECTION_COLOURS[1]}`)).toBe('transparent');
    expect(shown('seating.ask')?.textContent).toContain(NEEDS);
    expect(shown('seating.ask.keep')).not.toBeNull();
    expect(shown('seating.ask.confirm')).toBeNull();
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

describe('a seating question open as the connection drops', () => {
  const draw = (element: ReactNode) => act(() => root.render(element));
  const ask = { title: 't1', line: 'line', go: 'Go', onGo: vi.fn(), onCancel: vi.fn() };

  it('Seat just… stays, off, beside a live Cancel', () => {
    draw(createElement(ChoiceSheet, { ...ask, offline: 'off' }));
    expect(drawn.get('seating.choice.go')?.kind).toBe('off');
    expect(drawn.get('seating.choice.cancel')?.kind).toBe('secondary');
  });

  it('Swap with… goes, with the reason in its place', () => {
    draw(createElement(ChoiceSheet, { ...ask, offline: 'gone' }));
    expect(shown('seating.choice.go')).toBeNull();
    expect(box.textContent).toContain(NEEDS);
    expect(shown('seating.choice.cancel')).not.toBeNull();
  });

  it('Move’s tables go off under the reason', async () => {
    const { listRows } = await import('../../kit/seatingList.ts');
    draw(
      createElement(MoveSheet, {
        plan,
        rows: listRows(plan),
        from: 't1',
        who: 'Kwame',
        offline: true,
        onMove: vi.fn(),
        onClose: vi.fn(),
      }),
    );
    expect(box.textContent).toContain(NEEDS);
    expect(drawn.get('seating.move.t2')).toMatchObject({ off: true, opens: false });
  });

  it('a table’s Seat here stays in place, off, while a guest is picked', async () => {
    const { listRows } = await import('../../kit/seatingList.ts');
    const lead = { id: 'g9', fullName: 'Kwame' } as unknown as WaitingParty['lead'];
    const sheet = (readOnly: boolean) =>
      createElement(PlaceSheet, {
        plan,
        row: listRows(plan)[0]!,
        rings: [],
        party: { lead, companions: [] },
        chair: null,
        refused: null,
        readOnly,
        onChair: vi.fn(),
        onAct: vi.fn(),
        onClose: vi.fn(),
      });
    draw(sheet(false));
    expect(drawn.get('seating.sheet.seatHere.1')?.kind).toBe('primary');
    draw(sheet(true));
    expect(drawn.get('seating.sheet.seatHere.1')?.kind).toBe('off');
  });
});
